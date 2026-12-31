// Các dịch vụ thay cho hạ tầng Cloudflare/Nexrall khi chạy trên Vercel + Supabase:
//   PgKv          ← Cloudflare KV   (cache ngắn hạn, lưu trong bảng _kv)
//   PgRateLimiter ← /__nexrall/ratelimit (cửa sổ cố định, bảng _rate_limits)
//   SupabaseBucket← R2 SHARED_STORAGE (Supabase Storage qua REST API)
//   FsBucket      ← R2 khi chạy local không có Supabase (lưu file trong thư mục)

import fs from 'node:fs/promises';
import path from 'node:path';

const PLATFORM_DDL = `
  CREATE TABLE IF NOT EXISTS _kv (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    expires_at BIGINT
  );
  CREATE TABLE IF NOT EXISTS _rate_limits (
    key TEXT PRIMARY KEY,
    window_start BIGINT NOT NULL,
    count INTEGER NOT NULL
  );
  ALTER TABLE _kv ENABLE ROW LEVEL SECURITY;
  ALTER TABLE _rate_limits ENABLE ROW LEVEL SECURITY;
`;

let platformReady = null;

/** Tạo bảng hạ tầng một lần cho mỗi instance. */
export function ensurePlatformTables(sql) {
  if (!platformReady) {
    platformReady = sql.unsafe(PLATFORM_DDL).catch((error) => {
      platformReady = null;
      throw error;
    });
  }
  return platformReady;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

export class PgKv {
  constructor(sql) {
    this.sql = sql;
  }

  async get(key, type) {
    await ensurePlatformTables(this.sql);
    const rows = await this.sql.unsafe(
      'SELECT value FROM _kv WHERE key = $1 AND (expires_at IS NULL OR expires_at > $2)',
      [key, nowSeconds()],
    );
    if (!rows.length) return null;
    const value = rows[0].value;
    if (type === 'json') return JSON.parse(value);
    return value;
  }

  async put(key, value, options = {}) {
    await ensurePlatformTables(this.sql);
    const ttl = Number(options.expirationTtl) || 0;
    const expiresAt = ttl > 0 ? nowSeconds() + ttl : null;
    await this.sql.unsafe(
      `INSERT INTO _kv (key, value, expires_at) VALUES ($1, $2, $3)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at`,
      [key, typeof value === 'string' ? value : JSON.stringify(value), expiresAt],
    );
  }

  async delete(key) {
    await ensurePlatformTables(this.sql);
    await this.sql.unsafe('DELETE FROM _kv WHERE key = $1', [key]);
  }
}

export class PgRateLimiter {
  constructor(sql) {
    this.sql = sql;
  }

  /** true = cho phép. Cửa sổ cố định `windowSeconds`, tối đa `limit` lần. */
  async check(key, limit, windowSeconds) {
    await ensurePlatformTables(this.sql);
    const windowStart = Math.floor(nowSeconds() / windowSeconds) * windowSeconds;
    const rows = await this.sql.unsafe(
      `INSERT INTO _rate_limits (key, window_start, count) VALUES ($1, $2, 1)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN _rate_limits.window_start = EXCLUDED.window_start THEN _rate_limits.count + 1 ELSE 1 END,
         window_start = EXCLUDED.window_start
       RETURNING count`,
      [key, windowStart],
    );
    // Dọn bản ghi cũ thỉnh thoảng (~1% request) để bảng không phình.
    if (Math.random() < 0.01) {
      this.sql.unsafe('DELETE FROM _rate_limits WHERE window_start < $1', [nowSeconds() - 86400]).catch(() => {});
    }
    return Number(rows[0].count) <= limit;
  }
}

export class SupabaseBucket {
  constructor({ url, serviceKey, bucket, ensurePrivate = false }) {
    this.root = url.replace(/\/+$/, '') + '/storage/v1/';
    this.bucket = bucket;
    this.base = this.root + 'object/' + encodeURIComponent(bucket) + '/';
    this.headers = { Authorization: 'Bearer ' + serviceKey, apikey: serviceKey };
    this.ensurePrivate = ensurePrivate;
    this.checked = false;
  }

  /** Bucket riêng tư: tạo nếu chưa có (public: false); có rồi mà đang công khai thì từ chối ghi. */
  async ensureBucket() {
    if (!this.ensurePrivate || this.checked) return;
    const res = await fetch(this.root + 'bucket/' + encodeURIComponent(this.bucket), { headers: this.headers });
    if (res.ok) {
      const info = await res.json().catch(() => ({}));
      if (info && info.public) throw new Error('Bucket ' + this.bucket + ' đang để công khai — không lưu tài liệu riêng tư vào đây');
    } else {
      const created = await fetch(this.root + 'bucket', {
        method: 'POST',
        headers: { ...this.headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: this.bucket, name: this.bucket, public: false }),
      });
      if (!created.ok && created.status !== 409) {
        throw new Error('Không tạo được bucket riêng tư: ' + created.status + ' ' + (await created.text()).slice(0, 200));
      }
    }
    this.checked = true;
  }

  async remove(key) {
    const res = await fetch(this.objectUrl(key), { method: 'DELETE', headers: this.headers });
    return res.ok;
  }

  objectUrl(key) {
    return this.base + key.split('/').map(encodeURIComponent).join('/');
  }

  async put(key, bytes, options = {}) {
    await this.ensureBucket();
    const contentType = (options.httpMetadata && options.httpMetadata.contentType) || 'application/octet-stream';
    const res = await fetch(this.objectUrl(key), {
      method: 'POST',
      headers: { ...this.headers, 'Content-Type': contentType, 'x-upsert': 'true', 'cache-control': 'max-age=31536000' },
      body: bytes,
    });
    if (!res.ok) throw new Error('Supabase Storage upload failed: ' + res.status + ' ' + (await res.text()).slice(0, 200));
    return { key };
  }

  async get(key) {
    const res = await fetch(this.objectUrl(key), { headers: this.headers });
    if (res.status === 400 || res.status === 404) return null;
    if (!res.ok) throw new Error('Supabase Storage download failed: ' + res.status);
    return { body: res.body, httpMetadata: { contentType: res.headers.get('content-type') || undefined } };
  }

  /** Đoạn [start, end) của tệp, hoặc null nếu không có. */
  async getRange(key, start, end) {
    const res = await fetch(this.objectUrl(key), { headers: { ...this.headers, Range: 'bytes=' + start + '-' + (end - 1) } });
    if (res.status === 400 || res.status === 404) return null;
    if (!res.ok) throw new Error('Supabase Storage download failed: ' + res.status);
    const bytes = Buffer.from(await res.arrayBuffer());
    return res.status === 206 ? bytes : bytes.subarray(start, end); // kho bỏ qua Range → tự cắt
  }
}

export class FsBucket {
  constructor(dir) {
    this.dir = dir;
  }

  filePath(key) {
    const target = path.resolve(this.dir, key);
    if (!target.startsWith(path.resolve(this.dir) + path.sep)) throw new Error('invalid key');
    return target;
  }

  async put(key, bytes, options = {}) {
    const file = this.filePath(key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, Buffer.from(bytes));
    const contentType = (options.httpMetadata && options.httpMetadata.contentType) || 'application/octet-stream';
    await fs.writeFile(file + '.meta.json', JSON.stringify({ contentType }));
    return { key };
  }

  async remove(key) {
    const file = this.filePath(key);
    await fs.rm(file, { force: true });
    await fs.rm(file + '.meta.json', { force: true });
    return true;
  }

  async get(key) {
    const file = this.filePath(key);
    try {
      const body = await fs.readFile(file);
      let contentType;
      try { contentType = JSON.parse(await fs.readFile(file + '.meta.json', 'utf8')).contentType; } catch (_) {}
      return { body, httpMetadata: { contentType } };
    } catch (_) {
      return null;
    }
  }

  async getRange(key, start, end) {
    try { return (await fs.readFile(this.filePath(key))).subarray(start, end); } catch (_) { return null; }
  }
}
