// Dựng đối tượng `env` (giống binding của Cloudflare Worker) từ biến môi trường Node.
// Dùng chung cho Vercel Function (api/index.js) và server local (dev/server.mjs).
//
// Biến môi trường:
//   DATABASE_URL               chuỗi kết nối Postgres (Supabase: dùng pooler, cổng 6543)   [bắt buộc]
//   APP_SESSION_SECRET         khoá ký phiên đăng nhập, chuỗi ngẫu nhiên dài               [bắt buộc]
//   SUPABASE_URL               https://<project>.supabase.co                               [ảnh sản phẩm]
//   SUPABASE_SERVICE_ROLE_KEY  khoá service role (CHỈ đặt ở server, không đưa ra trình duyệt)
//   SUPABASE_STORAGE_BUCKET    tên bucket ảnh, mặc định "media"
//   SUPABASE_PRIVATE_BUCKET    bucket RIÊNG TƯ cho tài liệu hồ sơ công nợ, mặc định "vietcam-private"
//                              (tự tạo ở chế độ private nếu chưa có; không bao giờ phục vụ công khai)
//   LOCAL_STORAGE_DIR          chạy local không có Supabase: lưu ảnh vào thư mục này
//                              (tài liệu riêng tư lưu ở thư mục anh em <dir>-private)
//   SITE_URL                   tên miền chính, vd https://www.vietcam360.vn (canonical, sitemap).
//   SITE_HOSTS                 (tuỳ chọn) các tên miền chính chạy song song, cách nhau dấu phẩy — mỗi tên miền tự làm
//                              canonical/sitemap cho mình. Bỏ trống = danh sách mặc định trong server/seo.js.
//                              Không đặt → dùng tên miền của request.
//   NEXRALL_API_KEY            (tuỳ chọn) khoá Nexrall dự phòng khi chưa nhập trong Admin → Tích hợp API
//   ANTHROPIC_API_KEY          (tuỳ chọn) đọc ảnh CCCD/VNeID và số seri bao bì bằng Claude (server/lib/ai-ocr.js)
//                              — nên nhập khoá trong Admin → Tích hợp API (mã hoá trong DB); biến môi trường chỉ là dự phòng
//   ESMS_API_KEY, ESMS_SECRET_KEY, ESMS_BRANDNAME, ESMS_OTP_TEMPLATE, ESMS_SANDBOX
//                              gửi OTP xác nhận đăng ký bảo hiểm qua eSMS.vn (server/lib/sms.js)

import path from 'node:path';
import { createPgClient, PgD1 } from './pg-d1.js';
import { PgKv, PgRateLimiter, SupabaseBucket, FsBucket } from './services.js';
import { setRateLimiter } from '../lib/http.js';

let cached = null;

/**
 * Supabase pooler cổng 5432 (chế độ session) chỉ cho ~15 kết nối cùng lúc. Function Vercel bị đóng băng
 * vẫn giữ kết nối, nên hạn mức cạn dần → lỗi XX000 "max clients reached" và cả web báo 500.
 * Tự chuyển sang cổng 6543 (chế độ transaction — Supabase khuyên dùng cho serverless). Code đã tương
 * thích (prepare: false, transaction gói gọn trong batch). Đặt PG_KEEP_SESSION_PORT=1 để giữ nguyên.
 */
function poolerUrl(raw) {
  try {
    const url = new URL(raw);
    if (/\.pooler\.supabase\.com$/.test(url.hostname) && url.port === '5432' && !process.env.PG_KEEP_SESSION_PORT) {
      url.port = '6543';
      return url.toString();
    }
  } catch {
    /* chuỗi lạ: dùng nguyên */
  }
  return raw;
}

export function getEnv(source = process.env) {
  if (cached) return cached;

  if (!source.DATABASE_URL) throw new Error('Thiếu biến môi trường DATABASE_URL');
  if (!source.APP_SESSION_SECRET) throw new Error('Thiếu biến môi trường APP_SESSION_SECRET');

  // Trên Vercel mỗi bản function chạy một yêu cầu mỗi lúc và có thể bị đóng băng mà vẫn giữ kết nối:
  // mặc định 2 kết nối/bản để không làm cạn hạn mức của Supabase.
  const sql = createPgClient(poolerUrl(source.DATABASE_URL), { max: Number(source.PG_POOL_MAX) || (source.VERCEL ? 2 : 5) });

  let storage = null;
  let privateStorage = null;
  if (source.SUPABASE_URL && source.SUPABASE_SERVICE_ROLE_KEY) {
    storage = new SupabaseBucket({
      url: source.SUPABASE_URL,
      serviceKey: source.SUPABASE_SERVICE_ROLE_KEY,
      bucket: source.SUPABASE_STORAGE_BUCKET || 'media',
    });
    privateStorage = new SupabaseBucket({
      url: source.SUPABASE_URL,
      serviceKey: source.SUPABASE_SERVICE_ROLE_KEY,
      bucket: source.SUPABASE_PRIVATE_BUCKET || 'vietcam-private',
      ensurePrivate: true,
    });
  } else if (source.LOCAL_STORAGE_DIR) {
    storage = new FsBucket(path.resolve(source.LOCAL_STORAGE_DIR));
    privateStorage = new FsBucket(path.resolve(source.LOCAL_STORAGE_DIR) + '-private');
  }

  const limiter = new PgRateLimiter(sql);
  setRateLimiter((key, limit, windowSeconds) => limiter.check(key, limit, windowSeconds));

  cached = {
    DB: new PgD1(sql),
    KV: new PgKv(sql),
    SHARED_STORAGE: storage,
    // Tài liệu nhạy cảm (hồ sơ công nợ): chỉ đọc qua API có kiểm tra quyền.
    PRIVATE_STORAGE: privateStorage,
    APP_ID: source.APP_ID || 'vietcam',
    APP_SESSION_SECRET: source.APP_SESSION_SECRET,
    SITE_URL: String(source.SITE_URL || '').replace(/\/+$/, ''),
    SITE_HOSTS: String(source.SITE_HOSTS || ''),
    // Khoá xác thực webhook SePay (header "Authorization: Apikey <khoá>"). Chỉ đọc ở server, không trả về trình duyệt.
    SEPAY_WEBHOOK_API_KEY: source.SEPAY_WEBHOOK_API_KEY || '',
    // Đăng ký bảo hiểm: đọc ảnh bằng Claude + OTP qua eSMS. Chỉ đọc ở server.
    NEXRALL_API_KEY: source.NEXRALL_API_KEY || '',
    ANTHROPIC_API_KEY: source.ANTHROPIC_API_KEY || '',
    ANTHROPIC_OCR_MODEL: source.ANTHROPIC_OCR_MODEL || '',
    ESMS_API_KEY: source.ESMS_API_KEY || '',
    // Mã OTP qua email: Gmail + mật khẩu ứng dụng (dự phòng khi chưa lưu trong admin). SMTP_HOST/PORT: máy chủ khác Gmail.
    GMAIL_USER: source.GMAIL_USER || '',
    GMAIL_APP_PASSWORD: source.GMAIL_APP_PASSWORD || '',
    SMTP_HOST: source.SMTP_HOST || '',
    SMTP_PORT: source.SMTP_PORT || '',
    ESMS_SECRET_KEY: source.ESMS_SECRET_KEY || '',
    ESMS_BRANDNAME: source.ESMS_BRANDNAME || '',
    ESMS_OTP_TEMPLATE: source.ESMS_OTP_TEMPLATE || '',
    ESMS_SANDBOX: source.ESMS_SANDBOX === '1',
    // Mã OTP hiện trên trình duyệt thay vì gửi SMS — chỉ để chạy thử, luôn tắt trên Vercel production.
    OTP_DEV_MODE: source.OTP_DEV_MODE === '1' && source.VERCEL_ENV !== 'production',
    // Không còn danh tính "chủ app" của Nexrall: quản trị viên là app_users.role = 'admin'.
    OWNER_ID: '',
    USER_ID: '',
    _sql: sql,
  };
  return cached;
}
