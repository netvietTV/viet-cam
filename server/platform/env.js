// Dựng đối tượng `env` (giống binding của Cloudflare Worker) từ biến môi trường Node.
// Dùng chung cho Vercel Function (api/index.js) và server local (dev/server.mjs).
//
// Biến môi trường:
//   DATABASE_URL               chuỗi kết nối Postgres (Supabase: dùng pooler, cổng 6543)   [bắt buộc]
//   APP_SESSION_SECRET         khoá ký phiên đăng nhập, chuỗi ngẫu nhiên dài               [bắt buộc]
//   SUPABASE_URL               https://<project>.supabase.co                               [ảnh sản phẩm]
//   SUPABASE_SERVICE_ROLE_KEY  khoá service role (CHỈ đặt ở server, không đưa ra trình duyệt)
//   SUPABASE_STORAGE_BUCKET    tên bucket ảnh, mặc định "media"
//   LOCAL_STORAGE_DIR          chạy local không có Supabase: lưu ảnh vào thư mục này
//   SITE_URL                   tên miền chính, vd https://www.vietcam360.vn (canonical, sitemap).
//                              Không đặt → dùng tên miền của request.

import path from 'node:path';
import { createPgClient, PgD1 } from './pg-d1.js';
import { PgKv, PgRateLimiter, SupabaseBucket, FsBucket } from './services.js';
import { setRateLimiter } from '../lib/http.js';

let cached = null;

export function getEnv(source = process.env) {
  if (cached) return cached;

  if (!source.DATABASE_URL) throw new Error('Thiếu biến môi trường DATABASE_URL');
  if (!source.APP_SESSION_SECRET) throw new Error('Thiếu biến môi trường APP_SESSION_SECRET');

  const sql = createPgClient(source.DATABASE_URL, { max: Number(source.PG_POOL_MAX) || 5 });

  let storage = null;
  if (source.SUPABASE_URL && source.SUPABASE_SERVICE_ROLE_KEY) {
    storage = new SupabaseBucket({
      url: source.SUPABASE_URL,
      serviceKey: source.SUPABASE_SERVICE_ROLE_KEY,
      bucket: source.SUPABASE_STORAGE_BUCKET || 'media',
    });
  } else if (source.LOCAL_STORAGE_DIR) {
    storage = new FsBucket(path.resolve(source.LOCAL_STORAGE_DIR));
  }

  const limiter = new PgRateLimiter(sql);
  setRateLimiter((key, limit, windowSeconds) => limiter.check(key, limit, windowSeconds));

  cached = {
    DB: new PgD1(sql),
    KV: new PgKv(sql),
    SHARED_STORAGE: storage,
    APP_ID: source.APP_ID || 'vietcam',
    APP_SESSION_SECRET: source.APP_SESSION_SECRET,
    SITE_URL: String(source.SITE_URL || '').replace(/\/+$/, ''),
    // Không còn danh tính "chủ app" của Nexrall: quản trị viên là app_users.role = 'admin'.
    OWNER_ID: '',
    USER_ID: '',
    _sql: sql,
  };
  return cached;
}
