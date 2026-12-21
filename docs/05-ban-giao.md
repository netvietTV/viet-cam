# 05 — Kiểm thử và bàn giao (GĐ11)

Tài liệu dành cho **chủ doanh nghiệp Việt Cam** và **lập trình viên tiếp quản**.
Ngày lập: 13/12/2026. Bản đang chạy: www.vietcam360.vn (Vercel + Supabase Postgres).

Tài liệu gồm:
1. Những gì hệ thống đã có, theo từng giai đoạn của bản đặc tả `master-prompt-tmdt-gao.md`.
2. Kết quả kiểm thử theo checklist GĐ11.
3. Cách vận hành, cấu hình, triển khai và chạy kiểm thử.
4. Việc còn để ngỏ, cần chủ doanh nghiệp quyết định.

> `04-admin-dashboard.md` là tài liệu cũ, viết khi Admin chỉ có 14 phân hệ. Những chỗ khác nhau, theo tài liệu này.

---

## 1. Chức năng đã bàn giao

| Giai đoạn | Nội dung chính | Trạng thái |
|---|---|---|
| GĐ1 – Đăng nhập & phân quyền | JWT: access token 15 phút; refresh token trong cookie HttpOnly (khách 30 ngày, quản trị 7 ngày), xoay vòng mỗi lần làm mới, phát hiện token bị dùng lại. Chống CSRF. Mật khẩu băm bcrypt. Sai 5 lần thì khoá 15 phút. Thu hồi phiên. Vai trò và quyền cấu hình được trong Admin, một người có thể giữ nhiều vai trò. | Xong |
| GĐ2 – Khách hàng & đại lý | Hồ sơ khách (cá nhân, doanh nghiệp, MST). Trang đại lý công khai, có tìm kiếm và lọc theo khu vực. Form đăng ký đại lý / khách sỉ / nhà phân phối. Admin duyệt rồi mới cấp quyền. | Xong |
| GĐ3 – Bán lẻ | Giỏ hàng, đặt hàng, COD, chuyển khoản VietQR. SePay tự xác nhận tiền về (xem mục 4). Trạng thái đơn, huỷ đơn thì trả lại tồn kho. | Xong |
| GĐ4 – Bán sỉ | Bảng giá sỉ theo bậc kg, theo nhóm khách, có thời gian áp dụng. Giá riêng cho từng khách. Yêu cầu báo giá (RFQ) → báo giá → khách đồng ý → thành đơn. | Xong, trừ *chiết khấu theo doanh số* (tạm hoãn theo yêu cầu) |
| GĐ5 – Đăng ký công nợ | Trang "Đăng ký mua hàng công nợ", đính kèm tài liệu lưu ở kho riêng tư, 6 trạng thái hồ sơ. Hạn mức đề nghị và hạn mức được duyệt lưu riêng. Ghi người duyệt và ngày duyệt. | Xong |
| GĐ6 – Thanh toán & công nợ | Ghi khoản phải thu khi Việt Cam xác nhận đơn công nợ. Chặn đặt khi vượt hạn mức hoặc khi có khoản quá hạn. Kế toán ghi khoản thu và huỷ khoản thu (kèm lý do). Có chốt đối chiếu. | Xong, trừ *đặt cọc / trả nhiều đợt* (tạm hoãn) |
| GĐ7 – Flash Sale | Chương trình có khung giờ, giá, số suất và giới hạn mỗi đơn. Tự bật và tự tắt theo giờ. Không bán quá số suất, kể cả khi nhiều khách mua cùng lúc. Chỉ áp cho giá lẻ. **Không dùng chung với mã giảm giá.** | Xong |
| GĐ8 – Admin Dashboard | 27 phân hệ. Trang Tổng quan có doanh thu bán lẻ / bán sỉ, đơn mới, khách mới, đại lý đang hoạt động, hồ sơ công nợ chờ duyệt, báo giá cần xử lý, chọn kỳ 7 / 30 / 90 ngày. Xuất Excel / CSV / PDF. | Xong |
| GĐ9 – Database & API | 67 migration chạy tự động khi khởi động, chỉ thêm, không xoá dữ liệu cũ. Khoá ngoại, ràng buộc CHECK, transaction cho các nghiệp vụ tiền và tồn kho. Lưu giá và nguồn giá trên từng dòng đơn tại thời điểm đặt. | Xong |
| GĐ10 – Giao diện | Giữ màu và nhận diện Việt Cam. CTA: Mua ngay, Đăng ký đại lý, Đăng ký mua sỉ, Yêu cầu báo giá, Đăng ký mua công nợ. Ô chọn ngày tiếng Việt dùng chung toàn web. | Xong |

Ngoài bản đặc tả, đã làm thêm: chương trình **bảo hiểm tặng kèm** (Bảo hiểm Chăm sóc sức khỏe của Bảo Minh, trang `/bao-hiem`, kích hoạt bằng QR trên bao bì, giấy chứng nhận xem/in PDF/tải Word), quản lý **tài khoản ngân hàng** và VietQR.

---

## 2. Kết quả kiểm thử GĐ11

Bộ kiểm thử tự động `scripts/smoke-test.mjs` có **636 bài**. Lần chạy ngày 13/12/2026 trên DB kiểm thử (Docker) **đạt 636/636**.

| Nhóm checklist | Hạng mục | Được kiểm bằng |
|---|---|---|
| **Authentication** | Đăng ký, đăng nhập, đăng xuất | đăng ký trả JWT; đăng nhập sai → 401; đăng xuất thu hồi refresh |
| | Refresh Token | xoay vòng; dùng lại token cũ → thu hồi cả phiên; thiếu header CSRF → 403 |
| | Phân quyền, truy cập trái phép | **quét 34 nhóm API quản trị**: chưa đăng nhập → 401, token khách → bị chặn; nhân viên kho vào mục không được phép → 403; token bị sửa chữ ký → 401 |
| | Quản lý phiên | khoá tài khoản → token cũ hết hiệu lực; sai 5 lần → tạm khoá (429) |
| **Bán lẻ** | Giỏ hàng, đặt hàng | báo giá giỏ do server tính; chống tạo đơn trùng (idempotency) |
| | Thanh toán | **bỏ qua giá, tổng tiền, trạng thái thanh toán do trình duyệt gửi lên** |
| | Webhook | SePay: sai hoặc thiếu khoá → 401; gửi lại cùng giao dịch → chỉ ghi 1 lần; sai số tiền / sai nội dung → "Cần xử lý" |
| | Trạng thái đơn | xác nhận, giao, huỷ; huỷ thì trả tồn kho và trả suất Flash Sale |
| **Bán sỉ** | Đăng ký, duyệt đại lý | hồ sơ chờ duyệt; duyệt hoặc từ chối (bắt buộc lý do); chưa duyệt thì chưa có giá sỉ |
| | Bảng giá, đặt hàng | bậc 10kg / 50kg; giá riêng ưu tiên; không dùng mã giảm giá kèm giá sỉ |
| | Yêu cầu báo giá | khách khác không xem được (404); báo giá hết hạn không đồng ý được (409) |
| **Công nợ** | Gửi hồ sơ, tiếp nhận, phê duyệt, từ chối | đủ 6 trạng thái; duyệt lại / từ chối hồ sơ đã duyệt → 409 |
| | Cấp hạn mức, quyền mua công nợ | lưu riêng hạn mức đề nghị và được duyệt; duyệt công nợ **không** tự cấp vai trò đại lý |
| | Kiểm tra quyền truy cập | khách khác tải tệp hồ sơ → 404; nhân viên kho → 403 |
| **Flash Sale** | Tạo, kích hoạt, kết thúc | trùng khung giờ bị từ chối; tạm dừng thì về giá thường; đã kết thúc thì không sửa được |
| | Số lượng, giá | vượt giới hạn mỗi đơn → 422; hết suất → 409; không kèm mã giảm giá → 422 |
| **Bảo mật** | Dữ liệu đầu vào | MST sai định dạng; link `javascript:` bị chặn; chuỗi tấn công SQL / XSS trong ô tìm kiếm không gây lỗi |
| | Upload file | sai định dạng → 400 / 415; quá 10MB → 400; tệp ghép nhiều phần đúng nội dung |
| | Giao dịch đồng thời | 3 khách mua túi cuối cùng một lúc → chỉ 1 đơn thành công |
| | Webhook, chống xử lý trùng | như mục Webhook ở trên |

**Giao diện (responsive):** kiểm tra tự động bằng trình duyệt ở 3 khổ màn hình: điện thoại 390px, máy tính bảng 768px, máy tính 1366px. Phạm vi là 19 trang khách hàng và 27 phân hệ Admin, tổng **138 lượt**. Không trang nào bị tràn ngang, không trang trống, không có lỗi JavaScript.

**Phần chưa kiểm được bằng tự động:**
- Chuyển khoản **thật** qua SePay trên www.vietcam360.vn. Cần chuyển một khoản nhỏ khi có điện thoại.
- Email / SMS: hệ thống chưa gửi, chỉ thông báo trên web.

---

## 3. Vận hành hằng ngày

| Việc | Ở đâu trong Admin |
|---|---|
| Xem tình hình kinh doanh | **Tổng quan**. Bấm vào thẻ để sang mục cần xử lý. |
| Xác nhận đơn, cập nhật giao hàng | **Đơn hàng**, **Vận chuyển** |
| Tiền chuyển khoản không tự khớp | **Cài đặt → Thanh toán → Giao dịch chuyển khoản → "Cần xử lý"**, bấm "Gắn đơn" |
| Duyệt đại lý / khách sỉ | **Hồ sơ đối tác** |
| Duyệt công nợ, ghi khoản thu | **Công nợ** (tab hồ sơ và tab Công nợ phải thu) |
| Lập báo giá | **Yêu cầu báo giá** |
| Giá sỉ, giá riêng | **Bảng giá sỉ** |
| Flash Sale, mã giảm giá | **Flash Sale**, **Marketing** |
| Chương trình bảo hiểm, phí trả Bảo Minh | **Chương trình bảo hiểm**, **QR & suất bảo hiểm**, **Phí bảo hiểm** |
| Nhân viên, vai trò | **Nhân viên**, **Vai trò & phân quyền** |
| Ai đã làm gì | **Nhật ký thao tác** (không sửa, không xoá được) |

**Quy tắc giá đang áp dụng** (đã chốt với chủ doanh nghiệp):
- Thứ tự ưu tiên: giá riêng → bảng giá sỉ → giá Flash Sale → giá lẻ.
- Mã giảm giá chỉ dùng cho đơn giá lẻ không có hàng Flash Sale.

---

## 4. Cấu hình

Đặt các biến môi trường trong **Vercel → Settings → Environment Variables**. Tài liệu này **không ghi giá trị**. Giá trị nằm trong Vercel và trong tệp `.env.local` trên máy của chủ dự án; tuyệt đối không đưa tệp này lên GitHub.

| Biến | Dùng để | Bắt buộc |
|---|---|---|
| `DATABASE_URL` | Kết nối Supabase Postgres | Có |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Lưu ảnh và tài liệu | Có |
| `SUPABASE_STORAGE_BUCKET`, `SUPABASE_PRIVATE_BUCKET` | Tên kho ảnh công khai / kho tài liệu riêng tư (hồ sơ công nợ) | Không (mặc định `media` / `vietcam-private`) |
| `APP_SESSION_SECRET` | Ký token đăng nhập (tối thiểu 16 ký tự) | Có |
| `SITE_URL` | Tên miền chính cho link, QR, sitemap (thiếu thì lấy theo địa chỉ đang truy cập) | Nên đặt |
| `SEPAY_WEBHOOK_API_KEY` | Khoá xác thực webhook SePay. Chưa đặt thì webhook trả 503. | Có, để tự xác nhận chuyển khoản |
| `AUTH_ACCESS_TTL_SECONDS`, `AUTH_REFRESH_TTL_DAYS`, `AUTH_ADMIN_REFRESH_TTL_DAYS`, `AUTH_MAX_FAILED_LOGINS`, `AUTH_LOCK_MINUTES` | Đổi thời hạn phiên và ngưỡng khoá (mặc định 15 phút / 30 ngày / 7 ngày / 5 lần / 15 phút) | Không |

**SePay:**
- Webhook gửi tới `https://www.vietcam360.vn/api/webhooks/sepay`, sự kiện "Có tiền vào", định dạng JSON, chứng thực API Key (dùng cùng khoá với `SEPAY_WEBHOOK_API_KEY`).
- Thêm tài khoản ngân hàng trong Admin **không** có nghĩa là đã liên kết với SePay. Phải liên kết trên SePay trước, rồi Quản trị cấp cao bấm "Xác nhận đã liên kết".

---

## 5. Triển khai và kiểm thử (lập trình viên)

**Triển khai:**
- Push lên `main` → Vercel tự build và deploy. Nhánh `vercel-supabase` giữ đồng bộ với `main`.
- Migration chạy tự động lúc khởi động, khai báo trong `EXTRA_MIGRATIONS` ở `server/lib/db.js`. Migration mới chỉ được **thêm**, không sửa hay xoá migration cũ.
- Hướng dẫn tạo Supabase và Vercel từ đầu: xem `README.md`.

**Chạy kiểm thử trên máy** (cần Docker):

```bash
npm run db:up                 # bật Postgres kiểm thử (cổng 54329)
PORT=3334 npm run dev:test    # server dùng .env.test.local
BASE_URL=http://localhost:3334 npm run test:smoke:local
```

- Bộ kiểm thử **tạo rồi xoá dữ liệu**. Vì vậy script tự **dừng** nếu `DATABASE_URL` hoặc `BASE_URL` không phải máy cục bộ.
- Chỉ khi chạy có chủ đích trên DB staging riêng mới đặt `SMOKE_ALLOW_REMOTE=1`. Không bao giờ dùng biến này cho DB thật của Việt Cam.

**Cấu trúc mã:**
- `server/routes/*`: API khách.
- `server/routes/admin/*`: API quản trị, luôn đi qua `adminGuard` và kiểm quyền theo phân hệ.
- `server/lib/*`: nghiệp vụ dùng chung (giá, Flash Sale, công nợ, bảo hiểm, thanh toán).
- `src/app/*`: trang khách. `src/features/admin/*`: phân hệ Admin.
- `scripts/build.mjs`: build bằng esbuild ra `dist/`.

---

## 6. Việc còn để ngỏ

| Việc | Ai quyết định / làm | Ghi chú |
|---|---|---|
| Chiết khấu theo doanh số | Chủ doanh nghiệp | Tạm hoãn. Cần quy tắc: mốc doanh số, kỳ tính, mức chiết khấu. |
| Đặt cọc / trả nhiều đợt | Chủ doanh nghiệp | Tạm hoãn. Cần tỷ lệ cọc, số đợt, loại đơn áp dụng. |
| Ngân sách chương trình bảo hiểm | Chủ doanh nghiệp | Đang là 1,5 tỷ, chỉ đủ khoảng 15.000 suất với phí 100.000đ/suất (hạn mức là 100.000 suất). Hết ngân sách thì web tự ngừng cấp suất. |
| Chuyển khoản thật qua SePay | Chủ doanh nghiệp | Chuyển thử một đơn nhỏ vào tài khoản MB đã liên kết. |
| Liên kết VietinBank với SePay | Chủ doanh nghiệp | SePay báo số tài khoản không hợp lệ. Cần kiểm tra số gốc hoặc hỏi SePay. |
| Email / SMS thông báo | Chủ doanh nghiệp | Hiện chỉ thông báo trên web. Muốn gửi email / SMS cần chọn nhà cung cấp. |
| Logo gốc Bảo Minh | Chủ doanh nghiệp | Logo đang dùng: Bảo Minh vẽ lại. Có file gốc thì thay ở Admin → Chương trình bảo hiểm → Tải logo. |
