# 01 — Audit hiện trạng source (Giai đoạn 0)

> Ghi nhận **thực tế đọc được từ code**, không phỏng đoán. Ngày audit: build hiện tại.

## 1. Stack thực tế (quan trọng)

| Hạng mục | Hiện trạng thực tế |
|---|---|
| Runtime | **Cloudflare Worker** — 1 entrypoint `server.js` export `handle(request, env)` |
| Frontend | React 18 (UMD global), viết bằng `.tsx`, esbuild biên dịch **từng file** khi deploy |
| Routing | **Hash routing** (`#/danh-muc/...`), điều phối ở `src/app/routes.tsx`, không có HTTP router của Next |
| "Next.js" | Chỉ là **quy ước thư mục** (`src/app/<route>/page.tsx`, `layout.tsx`) — **KHÔNG** phải Next.js thật |
| package.json | **Không tồn tại** → không có `next build`, không có Node server, không có SSR/RSC/middleware |
| DB | `env.DB` — SQLite trên Cloudflare Durable Object (D1-compatible API: prepare/bind/all/first/batch) |
| Cache | `env.KV` (cache 45s cho `/api/home`, 600s cho categories) |
| Auth | Tự viết: PBKDF2 (100k vòng) + session token HMAC, lưu client, gửi qua header |
| CSS | 2 file thuần: `styles/main.css` (design system, 359 dòng) + `styles/pages.css` (296 dòng). **Không Tailwind** |
| State | Tự viết store nhỏ (`src/features/*/store.ts`) + `useStore` hook (subscribe/getSnapshot) |
| UI lib | Không dùng UI framework; `lucide` cho icon + component `Icon` tự viết |

**Hệ quả cần chốt với chủ dự án:** môi trường triển khai này chỉ chạy Worker, nên không thể `next build`/`next dev`.
Kiến trúc "App Router - dạng Next" hiện tại là cách tổ chức code, **không** phải Next.js runtime.
Mọi yêu cầu dùng tính năng chỉ-Next (server actions, route handlers, middleware, `next/image`, RSC) sẽ cần
hạ tầng Node thật. Trong phạm vi nền tảng hiện tại, dự án giữ App-Router-like và giữ nguyên hành vi.

## 2. Cấu trúc file (58 file)

```
index.html                 # shell duy nhất, nạp CSS + React UMD + /src/main.tsx
server.js                  # router /api/*
server/lib/{db,http,auth,seed}.js
server/routes/{auth,catalog,orders,affiliate,admin}.js
src/main.tsx
src/app/{layout,routes,page,not-found}.tsx
src/app/{catalog,product,cart,checkout,orders,account,affiliate,admin,info}/page.tsx
src/components/{header,footer,toasts,icon,product-card,empty-state,loading-row,page-error,status-chip,copy-button}.tsx
src/features/{auth,cart,toast,affiliate}/…
src/hooks/{use-load,use-store,use-hash-route}.ts
src/services/{auth,catalog,orders,affiliate,admin}.ts
src/lib/{api,money,format,brand}.ts
src/constants/{index,home-content,info-pages}.ts
src/types/index.ts
styles/{main,pages}.css
```

## 3. Mô hình nghiệp vụ hiện có

- **Một người bán** (VTVshop tự nhập & bán) — đúng hướng "sàn TMĐT riêng", không phải đa shop.
- Catalogue: 9 danh mục, 31 sản phẩm, seed bằng `server/lib/seed.js` qua `seedIfEmpty()` (chỉ chạy khi `products` rỗng).
- Bán hàng: giỏ hàng (client) → checkout → `POST /api/orders` (server **tính lại giá**, kiểm tồn kho, idempotency key) → `order_items` lưu snapshot tên/giá/thumb.
- Voucher: 4 mã seed (`VTV10`, `VTV50K`, `FREESHIP`, `VTVSHOP100`).
- Affiliate/KOC: `ref_code` trên user, cookie/UTM link `?ref=`, bảng hoa hồng 8% (CTV) / 12% (KOC), `affclick:` trong KV, đối soát trong `/api/affiliate/*` + admin.
- Admin: CRUD sản phẩm (modal `ap-*`), danh sách đơn, đổi trạng thái đơn.
- Auth: đăng ký/đăng nhập email + mật khẩu (chưa có OTP).

## 4. Bảng dữ liệu (8 bảng + bookkeeping)

`app_users`, `categories`, `products`, `reviews`, `orders`, `order_items`, `vouchers`, `_nx_migrations`.
Cột chi tiết: xem APP MAP. **Chưa có**: SKU/biến thể, trọng lượng, QR, chương trình khuyến mãi cấu hình được,
hồ sơ bảo hiểm, đại lý, tracking event, audit log.

## 5. Mức độ tái sử dụng cho Việt Cam

| Thành phần | Tái sử dụng | Ghi chú |
|---|---|---|
| Hạ tầng API/DB/auth/HTTP helper | **100%** | Không đổi endpoint, không đổi cấu trúc response |
| Layout, header, footer, giỏ hàng, checkout, đơn hàng, tài khoản, admin, affiliate | **90%** | Giữ nguyên component & luồng; chỉ đổi nhận diện + nội dung |
| Design system CSS | **80%** | Đổi design tokens (màu) + vài gradient hardcode; **không** đổi layout/khoảng cách/font |
| Catalogue seed | **0%** | Thay toàn bộ bằng danh mục gạo (ngành hàng khác) |
| Nội dung tĩnh (home, info pages) | **0%** | Viết lại theo ngữ cảnh gạo |
| Promotion/QR/Insurance/Đại lý | **chưa có** | Phải xây mới (Giai đoạn 3–6) |

## 6. Rủi ro kỹ thuật đã xác định

1. **Seed một lần**: đổi `seed.js` không tự cập nhật DB đã có dữ liệu → cần migration xoá catalogue cũ (đã xử lý bằng v7).
2. **Cache KV 45s**: đổi catalogue phải xoá `cache:home` / `cache:categories`, nếu không UI còn dữ liệu cũ tới 45s.
3. **Không có cột trọng lượng/SKU**: chương trình "mua trên 5kg" chưa thể tính đúng → cần migration ở Giai đoạn 3.
4. **Không có Next.js thật**: xem mục 1.
5. **Không có OTP/SMS, cổng thanh toán, API bảo hiểm**: phải dựng adapter + trạng thái "chưa cấu hình" (503), không giả lập.
