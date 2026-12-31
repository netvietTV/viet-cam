# Việt Cam — cửa hàng gạo trực tuyến

Chạy trên **Vercel** (giao diện tĩnh + một Vercel Function cho `/api/*`) với **Supabase** (PostgreSQL + Storage).

| Phần | Công nghệ |
|---|---|
| Giao diện | React 18 + TypeScript (`src/`), build từng file bằng esbuild ra `dist/`. URL sạch (History API), không dùng `#` |
| Trang quản trị | Ứng dụng riêng tại `/admin` (`admin.html` + `src/admin/`), trang đăng nhập riêng `/admin/login`, phiên đăng nhập riêng |
| Website đầu tư | Site riêng (`invest.html` + `src/invest/`), chạy ở **www.vietcam360.vn** (web bán gạo ở www.vtvvietcam.vn; link gạo cũ trên vietcam360.vn tự chuyển sang), localhost xem tại `/dau-tu`. Nội dung nhập tại `/admin/dau-tu`, tách hẳn hồ sơ tài sản nội bộ. Bật tên miền: Vercel → Settings → Domains thêm `dautu.vietcam360.vn`, rồi tạo bản ghi DNS Vercel yêu cầu |
| API | `server.js` + `server/routes/*`, chạy trong Vercel Function `api/index.js` |
| Database | Supabase PostgreSQL. Route vẫn viết theo API kiểu D1 (`env.DB.prepare(...)`), lớp `server/platform/pg-d1.js` dịch sang Postgres |
| Ảnh sản phẩm | Supabase Storage (bucket `media`), phục vụ qua `/api/media/<key>` |
| Cache, chống spam | Bảng `_kv`, `_rate_limits` trong Postgres (`server/platform/services.js`) |
| Schema | Migration tự chạy ở request `/api` đầu tiên (`server/lib/db.js`) |

## Chạy trên máy

Cần Node.js ≥ 20 và Docker Desktop.

```bash
npm install
npm run db:up                 # Postgres local trong Docker (cổng 54329)
cp .env.example .env.local    # rồi sửa APP_SESSION_SECRET
npm run dev                   # http://localhost:3333 — tự khởi động lại khi sửa server/
npm run watch                 # (terminal khác) build lại giao diện khi sửa src/, styles/
```

Tạo tài khoản quản trị: đăng ký trên site, rồi chạy lệnh dưới. Sau đó đăng nhập tại `/admin`.

```bash
npm run admin -- email@cua-ban.vn
npm run reset-password -- email@cua-ban.vn   # quên mật khẩu: tạo mật khẩu mới
```

Các lệnh khác:

| Lệnh | Việc |
|---|---|
| `npm run test:smoke` | Kiểm thử toàn bộ API (tạo dữ liệu `smoke-*` rồi tự xoá). Cần `OTP_DEV_MODE=1` và `SEPAY_WEBHOOK_API_KEY` trong file env, đặt trước khi chạy server. **Không** chạy trên DB production |
| `npm run db:pull` | Kéo dữ liệu từ site Nexrall cũ (`PROD_URL`) vào `DATABASE_URL` |
| `npm run build` | Build giao diện ra `dist/` (`NODE_ENV=production` để nén) |

## Deploy lên Vercel + Supabase

### 1. Supabase
1. Tạo project tại supabase.com và chọn region Singapore cho gần Việt Nam.
2. **Project Settings → Database → Connection string → Transaction pooler** (cổng `6543`). Đây là `DATABASE_URL`.
3. **Storage → New bucket** tên `media` (Private là đủ, ảnh đi qua `/api/media`).
4. **Project Settings → API**: lấy `Project URL` (`SUPABASE_URL`) và khoá `service_role` (`SUPABASE_SERVICE_ROLE_KEY`).
   Khoá này có toàn quyền: chỉ đặt ở biến môi trường server, không bao giờ đưa vào code giao diện.

### 2. Vercel
1. **Add New → Project**, chọn repo GitHub này, chọn nhánh cần deploy.
2. Vercel đọc `vercel.json`: build `npm run build`, phục vụ `dist/`, rewrite `/api/*` vào `api/index.js`.
3. **Settings → Environment Variables**:

   | Biến | Giá trị |
   |---|---|
   | `DATABASE_URL` | chuỗi Transaction pooler của Supabase |
   | `APP_SESSION_SECRET` | chuỗi ngẫu nhiên dài (vd. `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`) |
   | `SUPABASE_URL` | `https://<project>.supabase.co` |
   | `SUPABASE_SERVICE_ROLE_KEY` | khoá service_role |
   | `SUPABASE_STORAGE_BUCKET` | `media` |
   | `NODE_ENV` | `production` (để nén code khi build) |

4. Deploy. Lần gọi `/api` đầu tiên sẽ tự tạo bảng.
5. Đăng ký tài khoản quản trị trên site, rồi chạy trên máy (với `DATABASE_URL` của Supabase):
   `DATABASE_URL="postgres://..." node scripts/make-admin.mjs email@cua-ban.vn`

### 3. Chuyển dữ liệu từ Nexrall
Đặt `PROD_URL`, `PROD_ADMIN_EMAIL`, `PROD_ADMIN_PASSWORD` trong `.env.local`, đổi `DATABASE_URL` sang Supabase rồi chạy
`npm run db:pull`. Export không chứa mật khẩu, nên mọi tài khoản được đặt mật khẩu `LOCAL_USER_PASSWORD`.
Hãy báo khách đổi mật khẩu, hoặc chỉ chuyển dữ liệu khi chưa có khách thật.

## Đường dẫn
- Trang bán hàng: `/`, `/danh-muc/<slug>`, `/san-pham/<id>`, `/gio-hang`, `/kich-hoat?code=`…
- Link cũ dạng `/#/...` (đã chia sẻ, **mã QR đã in trên túi gạo**) tự chuyển sang đường dẫn mới.
- `/quan-tri` cũ tự chuyển sang `/admin`.

## Phân quyền & nhật ký
- Tài khoản nhân viên tạo ở **/admin/nhan-vien** (chỉ Quản trị hệ thống). 7 chức vụ: Quản trị hệ thống, Ban quản lý,
  Bán hàng, Kho vận, Kế toán, Bảo hiểm, Marketing. Bảng quyền khai báo ở `server/lib/roles.js` và hiển thị ngay trên trang.
- Server kiểm tra quyền cho mọi API `/api/admin/*` (`server/routes/admin.js`); UI chỉ ẩn menu/nút cho gọn.
- Mọi thao tác thay đổi dữ liệu, thao tác bị từ chối, đăng nhập (đúng/sai) của nhân viên và mỗi lần tải sao lưu được ghi vào
  `audit_logs` — xem ở **/admin/nhat-ky**. Trigger Postgres chặn UPDATE/DELETE bảng này.
- Tài khoản quản trị đầu tiên: `npm run admin -- <email>`.

## Khác biệt so với bản Nexrall
- Không còn "chủ app" của Nexrall: quyền vào `/admin` theo `app_users.role` (xem mục Phân quyền).
- `/api/__cron` vẫn trả về rỗng (chưa có việc định kỳ). Khi cần thì dùng Vercel Cron.
- Ảnh cũ nằm trên kho của Nexrall (`pub-…r2.dev`) vẫn hiển thị vì là link công khai. Ảnh mới upload vào Supabase Storage.
