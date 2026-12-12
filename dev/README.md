# Chạy Việt Cam trên máy local

Dự án gốc chạy trên Nexrall (Cloudflare Worker). Thư mục `dev/` + `package.json` + `wrangler.toml`
chỉ dựng môi trường giả lập để phát triển local, **không** sửa code ứng dụng.

```bash
npm install          # cài wrangler, esbuild, react 18, lucide
npm run dev          # build frontend + chạy http://localhost:8787
npm run watch        # (terminal khác) tự build lại khi sửa src/, styles/, index.html
npm run db:reset     # xoá dữ liệu local (D1/KV/R2 trong .wrangler/state)
```

- `DB` → D1 local (SQLite), `KV` → KV local, `SHARED_STORAGE` → R2 local (ảnh tải lên).
- Migration trong `server/lib/db.js` tự chạy ở request `/api` đầu tiên.
- `DEV_AS_OWNER = "1"` trong `wrangler.toml`: mọi khách local là chủ app → vào thẳng `#/admin`.
  Đặt `"0"` để thử như khách thường (đăng ký tài khoản rồi đổi `role='admin'` trong DB nếu cần).
- Bí mật thật nên đặt trong `.dev.vars` (đã gitignore), vd. `APP_SESSION_SECRET=...`.
