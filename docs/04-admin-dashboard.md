# 04 — Admin dashboard (khu quản trị riêng)

Tài liệu này mô tả dashboard quản trị của Việt Cam: 14 phân hệ, dữ liệu phía sau, cách cấp suất
bảo hiểm và cách xuất báo cáo. Đây là phần bổ sung cho website bán hàng đã có, **không** thay đổi
luồng mua hàng của khách.

## Truy cập

- URL: `#/quan-tri` (deep-link từng phân hệ: `#/quan-tri?m=<key>`).
- Quyền: chủ app (`env.USER_ID === env.OWNER_ID`) hoặc tài khoản trong `app_users` có `role = 'admin'`.
  Mọi route `/api/admin/*` đều đi qua `server/lib/admin.js → adminGuard()`.
- Khu quản trị render **không** kèm header/footer của trang bán hàng (`src/app/layout.tsx` bỏ qua
  hai component đó khi `path === '/quan-tri'`).

## Phân hệ ↔ key ↔ dữ liệu

| Key | Phân hệ | Bảng chính | API |
| --- | --- | --- | --- |
| `dashboard` | Tổng quan | orders, order_items, insurance_policies, orders | `GET /api/admin/overview` |
| `san-pham` | Sản phẩm | products, categories | `GET/POST/PATCH/DELETE /api/admin/products` |
| `ton-kho` | Tồn kho | products, inventory_movements | `GET/POST /api/admin/inventory`, `GET /api/admin/inventory/movements` |
| `don-hang` | Đơn hàng | orders, insurance_policies | `GET /api/admin/orders`, `PATCH /api/admin/orders/:code` |
| `khach-hang` | Khách hàng | app_users ⨝ orders | `GET /api/admin/customers` |
| `van-chuyen` | Vận chuyển | shipments ⨝ orders | `GET/POST /api/admin/shipments`, `GET /api/admin/shipments/pending`, `PATCH /api/admin/shipments/:id` |
| `marketing` | Marketing | marketing_campaigns, vouchers | `GET/POST/PATCH /api/admin/campaigns`, `GET /api/admin/vouchers`, `PATCH /api/admin/vouchers/:code` |
| `noi-dung` | Nội dung | content_entries | `GET /api/admin/content`, `PATCH /api/admin/content/:id` |
| `dai-ly` | Đại lý & KOC | agents ⨝ insurance_policies | `GET/POST/PATCH /api/admin/agents` |
| `chuong-trinh` | Chương trình bảo hiểm | insurance_programs ⨝ insurance_policies | `GET/POST/PATCH /api/admin/programs`, `POST /api/admin/programs/:id/issue` |
| `qr` | QR & suất bảo hiểm | insurance_policies | `GET /api/admin/policies`, `GET/PATCH /api/admin/policies/:code`, `POST /api/admin/policies/:code/qr` |
| `phi-bao-hiem` | Phí bảo hiểm | insurance_policies | `GET /api/admin/premiums`, `POST /api/admin/premiums/pay` |
| `doi-soat` | Đối soát | reconciliations, orders, insurance_policies | `GET/POST /api/admin/reconciliations`, `PATCH /api/admin/reconciliations/:id` |
| `bao-cao` | Báo cáo | orders, order_items, insurance_policies, agents | `GET /api/admin/reports?from&to` |

## Cấp suất bảo hiểm (nguồn của "số túi bán" và "tỷ lệ kích hoạt")

- Quy ước: **1 túi gạo hợp lệ = 1 suất = 1 người được bảo hiểm** (`min_bags` của chương trình).
- Hàm duy nhất: `server/lib/insurance.js → issueForProgram(env, programId)`.
- Idempotent nhờ unique index `(order_code, seq)`: bấm "Cấp suất còn thiếu" nhiều lần chỉ bù đúng số
  suất còn thiếu, không bao giờ sinh trùng.
- Hạn mức (`quota_total`) và ngân sách (`budget_total`) được kiểm tra **trước khi ghi** và luôn suy
  ra từ chính bảng `insurance_policies` — không có cột đếm nào có thể lệch khỏi dữ liệu thật.
- Tự động cấp khi đơn chuyển sang `confirmed`/`completed` (`server/routes/admin/sales.js`), hoặc
  bấm tay ở Tổng quan / Chương trình bảo hiểm.

## QR & kích hoạt

- Mỗi suất có `qr_token` (32 ký tự) và `code` (mã in trên túi). QR trỏ tới
  `#/kich-hoat?code=<token>` — trang công khai `src/app/activate/page.tsx`, không cần đăng nhập.
- API công khai (`server/routes/insurance.js`): `GET /api/insurance/lookup?code=…` và
  `POST /api/insurance/activate` — nhận **cả mã suất và token** trong cùng một câu SQL.
  Kích hoạt lặp lại là no-op (`alreadyActivated`), có rate-limit theo IP.
- "Tạo lại QR" sinh token mới; QR đã in sẽ hết hiệu lực (có hộp thoại xác nhận).

## Xuất Excel / PDF

- `src/lib/export.ts`:
  - **Excel**: SpreadsheetML 2003 (`.xls`) — mở được bằng Excel/Numbers/Sheets, giữ dấu tiếng Việt,
    ô số là kiểu Number thật.
  - **PDF**: dựng bản in trong iframe ẩn rồi gọi hộp thoại in của trình duyệt ("Lưu thành PDF").
    Chọn cách này vì font PDF mặc định không có dấu tiếng Việt.
- Có ở mọi phân hệ danh sách (nút `Excel` / `PDF` ở đầu trang).

## Ghi chú vận hành

- Truy vấn danh sách đều phân trang (`LIMIT/OFFSET`) và có index cho cột lọc/sắp xếp
  (`idx_orders_created`, `idx_policies_*`, `idx_campaigns_status`, …) — xem migration trong
  `server/lib/db.js` (v13 → v23).
- Không có write nào xảy ra khi chỉ xem trang: dashboard chỉ đọc, ghi chỉ khi bấm hành động.
- Thư viện QR (`qrcode-generator`) nạp theo nhu cầu từ jsDelivr; nếu không có mạng, panel QR hiển
  thị mã suất + link để dùng tay thay vì vỡ giao diện.
