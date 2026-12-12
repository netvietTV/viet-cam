// Lớp tương thích D1 trên PostgreSQL (Supabase).
//
// Toàn bộ route viết theo API của Cloudflare D1:
//   env.DB.prepare(sql).bind(...args).all() | .first(col?) | .run()
//   env.DB.batch([stmt, ...])   env.DB.exec(sql)
// Lớp này giữ nguyên API đó để route không phải viết lại, và xử lý khác biệt SQLite → Postgres:
//   - placeholder `?` → `$1, $2, …` (bỏ qua chuỗi trong nháy)
//   - `LIKE` → `ILIKE` (SQLite LIKE không phân biệt hoa/thường với chữ ASCII)
//   - COUNT/SUM trả về bigint/numeric → chuyển lại thành number của JS
//   - boolean → 1/0, undefined → NULL (giống D1)
//   - DDL trong migration: INTEGER → BIGINT, REAL → DOUBLE PRECISION

import postgres from 'postgres';

const toNumber = (value) => (value === null ? null : Number(value));

/**
 * Giới hạn số truy vấn chạy cùng lúc = số kết nối của pool.
 *
 * Khi mọi kết nối đều bận, thư viện `postgres` xếp thêm truy vấn nối đuôi trên cùng một kết nối
 * (pipelining). Supabase pooler ở chế độ transaction (cổng 6543 — chế độ nên dùng cho Vercel) không
 * chịu được kiểu này: kết nối bị treo vĩnh viễn (đã tái hiện: 7 truy vấn song song, pool 5 → lượt 2 treo).
 * Bộ đếm dưới đây bắt truy vấn thứ max+1 chờ đến khi có kết nối rảnh → không bao giờ pipelining.
 */
function createLimiter(limit) {
  let active = 0;
  const waiting = [];
  const release = () => {
    active -= 1;
    const next = waiting.shift();
    if (next) next();
  };
  return async (task) => {
    if (active >= limit) await new Promise((resolve) => waiting.push(resolve));
    active += 1;
    try {
      return await task();
    } finally {
      release();
    }
  };
}

export function createPgClient(databaseUrl, options = {}) {
  const max = options.max || 5;
  const sql = postgres(databaseUrl, {
    // Supabase pooler (Supavisor, chế độ transaction, cổng 6543) không hỗ trợ prepared statement có tên.
    prepare: false,
    max,
    idle_timeout: 20,
    connect_timeout: 15,
    onnotice: () => {},
    types: {
      bigint: { to: 20, from: [20], parse: toNumber, serialize: (x) => String(x) },
      numeric: { to: 1700, from: [1700], parse: toNumber, serialize: (x) => String(x) },
    },
  });
  const limit = createLimiter(max);
  // Chỉ unsafe/begin được dùng trong server (pg-d1 + services). Truy vấn bên trong transaction chạy
  // trên `tx` (kết nối đã giữ sẵn) nên không đi qua bộ đếm → không tự khoá chính mình.
  return {
    unsafe: (query, params, opts) => limit(() => sql.unsafe(query, params, opts)),
    begin: (...args) => limit(() => sql.begin(...args)),
    end: (...args) => sql.end(...args),
    raw: sql,
  };
}

// ---------- dịch SQL ----------

const translated = new Map();

/** Chạy `fn` trên các đoạn KHÔNG nằm trong chuỗi '...' hoặc định danh "...". */
function mapOutsideQuotes(sql, fn) {
  let out = '';
  let chunk = '';
  let quote = null;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (quote) {
      out += ch;
      if (ch === quote) {
        if (sql[i + 1] === quote) { out += sql[++i]; continue; } // '' hoặc "" thoát
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      out += fn(chunk);
      chunk = '';
      quote = ch;
      out += ch;
      continue;
    }
    chunk += ch;
  }
  return out + fn(chunk);
}

export function translateQuery(sql) {
  let cached = translated.get(sql);
  if (cached) return cached;
  let n = 0;
  cached = mapOutsideQuotes(sql, (part) =>
    part.replace(/\?/g, () => '$' + ++n).replace(/\bLIKE\b/gi, 'ILIKE'),
  );
  if (translated.size > 2000) translated.clear();
  translated.set(sql, cached);
  return cached;
}

export function translateDdl(sql) {
  return mapOutsideQuotes(sql, (part) =>
    part.replace(/\bINTEGER\b/gi, 'BIGINT').replace(/\bREAL\b/gi, 'DOUBLE PRECISION'),
  );
}

function normalizeParam(value) {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  return value;
}

// ---------- statement ----------

class Statement {
  constructor(db, sql, params = []) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }

  bind(...params) {
    return new Statement(this.db, this.sql, params.map(normalizeParam));
  }

  async _query(client) {
    const started = Date.now();
    const rows = await (client || this.db.sql).unsafe(translateQuery(this.sql), this.params);
    return { rows: Array.from(rows), count: rows.count || 0, duration: Date.now() - started };
  }

  _result({ rows, count, duration }) {
    return {
      success: true,
      results: rows,
      meta: { changes: count, rows_read: rows.length, rows_written: count, duration },
    };
  }

  async all(client) {
    return this._result(await this._query(client));
  }

  async run(client) {
    return this._result(await this._query(client));
  }

  async first(column) {
    const { rows } = await this._query();
    const row = rows[0];
    if (!row) return null;
    return column ? (row[column] === undefined ? null : row[column]) : row;
  }

  async raw() {
    const { rows } = await this._query();
    return rows.map((row) => Object.values(row));
  }
}

// ---------- database ----------

export class PgD1 {
  constructor(sql) {
    this.sql = sql;
  }

  prepare(query) {
    return new Statement(this, query);
  }

  /** D1 batch chạy trong một transaction: lỗi một câu là huỷ cả lô. */
  async batch(statements) {
    return this.sql.begin(async (tx) => {
      const results = [];
      for (const stmt of statements) results.push(await stmt.all(tx));
      return results;
    });
  }

  /** Dùng cho migration (DDL, có thể nhiều câu): chạy simple query, đổi kiểu cột sang Postgres. */
  async exec(query) {
    await this.sql.unsafe(translateDdl(query));
    return { count: 1, duration: 0 };
  }
}
