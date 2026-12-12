# 02 — Kế hoạch triển khai Việt Cam

Nguyên tắc: mở rộng trên source hiện tại (modular monolith trong Worker), **không** dựng lại từ đầu,
**không** đổi endpoint/ cấu trúc dữ liệu đang chạy.

## Giai đoạn 1 — Nhận diện & nội dung (đã thực hiện trong build này)

| Việc | File |
|---|---|
| Design tokens xanh lá / vàng kim từ logo | `styles/main.css` (`:root`), `styles/pages.css` |
| Logo + thông tin thương hiệu | `assets/vietcam-logo.svg`, `src/lib/brand.ts`, `index.html` (title/meta/favicon/theme-color) |
| Copy trang chủ (hero, trust, section) | `src/constants/home-content.ts`, `src/app/page.tsx` |
| Trang nội dung: giới thiệu, trợ giúp, vận chuyển, đổi trả, bảo mật, điều khoản, liên hệ, chương trình bảo hiểm | `src/constants/info-pages.ts` |
| Header/Footer/nav | `src/components/header.tsx`, `src/components/footer.tsx` |
| Catalogue gạo (7 danh mục, 28 SKU) | `server/lib/seed.js` |
| Migration xoá catalogue VTV cũ + nạp catalogue gạo | `server/lib/db.js` (v7 → v9) |
| Nhãn thanh toán/vận chuyển, storage key | `src/constants/index.ts` |

Cách đổi màu **không** phá layout: toàn bộ màu đi qua CSS variables, nên đổi `:root` là đổi cả site
(`--brand`, `--gold`, `--sale`, `--danger`, `--navy`…). Chỉ 4 chỗ hardcode được sửa tay (gradient header,
gradient flash-sale, gradient band affiliate, rgba focus ring).

## Giai đoạn 2 — E-Commerce hoàn chỉnh (tiếp theo)

1. **Schema**: thêm `product_variants`/`weight_grams`, `sku`, `unit` trên `products`; `order_items.sku`,
   `weight_grams` (snapshot).
2. Trang chi tiết: chọn quy cách (1/2/5/10/25kg) thay vì chỉ số lượng.
3. VietQR: sinh QR từ `bank_code + account + amount + memo` (server trả chuỗi VietQR, không cần key).
4. Cổng thanh toán: adapter `server/lib/payments/*` + route `/api/payments/webhook` (xác thực HMAC, idempotency
   theo `event.id`) — **chỉ bật khi có key**.
5. OTP: adapter `server/lib/otp.js` (provider chưa có → trả 503 `missingSecret`, không hardcode OTP).
6. Địa chỉ nhiều địa chỉ/khách hàng, tra cứu đơn theo mã + SĐT.

## Giai đoạn 3 — Promotion Engine + Smart Cart

- Bảng: `promotions` (điều kiện: min_weight_grams, min_qty, sku/category, thời gian, ngân sách, quota,
  max_per_customer, audience), `promotion_allocations` (hold/confirm/release, trạng thái, hết hạn),
  `promotion_events` (audit mọi lần giữ/giải phóng).
- Toàn bộ tính toán ở server; `POST /api/cart/evaluate` trả về quyền lợi dự kiến + cách tính.
- Giữ hạn mức: `UPDATE promotions SET held = held + ? WHERE held + confirmed + ? <= quota` (atomic) —
  không đọc-rồi-ghi ở JS.
- Giải phóng theo TTL qua `/api/__cron` (enqueue job), thu hồi khi huỷ/hoàn đơn.

## Giai đoạn 4 — QR Management

- Bảng `qr_batches`, `qr_codes` (token ngẫu nhiên ≥128 bit, **lưu hash**, không lưu token thô),
  `qr_scans`. Sinh lô 100k mã bằng batch insert theo chunk + xuất CSV tem in.
- Quét tại kho: gắn mã ↔ đơn, chống quét trùng bằng `UNIQUE(hash)` + `status`.

## Giai đoạn 5 — Insurance Management

- Bảng `insurance_policies` (trạng thái 9 bước như spec), `insurance_consents` (version điều khoản,
  timestamp, IP/UA, bằng chứng), `insurance_submissions` (retry, lỗi).
- Chưa có API doanh nghiệp bảo hiểm → luồng **import/export Excel** có kiểm tra từng dòng, mã đối chiếu;
  **không** tự đánh dấu "đã cấp" khi chưa có xác nhận.
- PDF chứng nhận lưu `env.STORAGE`, chỉ chủ hồ sơ tải được.

## Giai đoạn 6 — Customer Portal & Đại lý

- Portal: quyền lợi chờ đăng ký, hồ sơ, chứng nhận, hạn dùng (mở rộng `/api/account/*`).
- Đại lý: `dealers`, `dealer_transactions`, RBAC `role='dealer'`, mọi query lọc theo `dealer_id`.

## Giai đoạn 7 — Tracking, Dashboard, Đối soát

- `tracking_events` (server-side, tách khỏi audit log), pixel/GA4 chỉ nhận sự kiện tổng hợp — **không**
  gửi PII. Consent gate trước khi bật.
- Dashboard admin: doanh thu, túi gạo, suất giữ/phân bổ, hồ sơ, hạn mức còn lại; export CSV/PDF.

## Thứ tự ưu tiên đề xuất

1 → (2 schema + VietQR) → 3 (rule engine) → 4 (QR) → 5 (bảo hiểm) → 6 → 7.
Mỗi giai đoạn: deploy + test API/UI + cập nhật `docs/`.
