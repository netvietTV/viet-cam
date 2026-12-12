# 03 — Nội dung cần chủ dự án xác nhận

Các mục dưới đây **chưa được tự quyết**. Chỗ nào buộc phải chạy tiếp, code dùng placeholder có ghi chú
`TODO(xac-nhan)` và hiển thị trung tính, không tuyên bố sai sự thật.

## A. Nhận diện (chặn Giai đoạn 1 ở mức hoàn thiện)

1. **File logo VIỆT CAM gốc**: hiện dùng `assets/vietcam-logo.svg` — **placeholder tự dựng** (wordmark
   "VIỆT CAM" xanh lá + vàng kim, đúng tỷ lệ 309×80). Cần file chính thức (SVG/PNG nền trong) để thay.
2. **Mã màu chính thức** (hex) nếu có brand guideline. Hiện suy ra từ mô tả: xanh lá `#1B7F4B`,
   vàng kim `#C79A2B`. Đổi 2 dòng trong `:root` là đổi toàn site.
3. **Hotline / email / địa chỉ / GPKD**: hiện đang là placeholder (`1900 0000`, `hotro@vietcam.vn`).
4. Có giữ dòng phụ "AGRI • REAL ESTATE • GLOBAL TRADE" trên logo không? (hiện **không** dùng)

## B. Sản phẩm & giá (đang dùng giá tham khảo thị trường)

5. Danh mục gạo chính thức (hiện 7: gạo đặc sản, hàng ngày, lứt, mầm, nếp, combo, quà tặng/phụ kiện).
6. Danh sách SKU + **giá bán thật**, giá niêm yết, tồn kho, quy cách đóng gói.
7. Quy cách chuẩn: 1/2/5/10/25kg — có thêm loại nào khác?
8. Chứng nhận/nguồn gốc có được phép công bố không (VietGAP, OCOP, chỉ dẫn địa lý…)? Chưa có tài liệu → chưa hiển thị.
9. Voucher: mã mới (`VC10`, `VC50K`, `FREESHIP`, `VC100K`) có đúng ngân sách không?

## C. Chương trình "mua gạo → tặng bảo hiểm" (chặn Giai đoạn 3)

Đã có: >5kg được tặng bảo hiểm tai nạn, 100.000 suất, 1 túi hợp lệ = 1 người được bảo hiểm, 30 ngày,
quyền lợi tử vong do tai nạn 30.000.000đ, Việt Cam trả phí.

Cần chốt:
10. "Trên 5kg" = tổng trọng lượng giỏ **hay** từng SKU > 5kg?
11. "Mỗi túi hợp lệ" xác định theo SKU / quy cách đóng gói / số lượng sản phẩm?
12. Một đơn nhiều túi → bao nhiêu suất? Có trần mỗi đơn/khách không?
13. Đơn COD giữ hạn mức tại thời điểm nào (đặt hàng / xác nhận / giao thành công)?
14. Huỷ/hoàn một phần → giải phóng hay thu hồi suất đã cấp? Thời điểm?
15. Khách có được đăng ký cho người thân? Giới hạn bao nhiêu người/QR?
16. Làm tròn, phân bổ khi gần hết hạn mức, và xử lý khi quota = 0 giữa lúc checkout?
17. Thời gian **giữ chỗ** (reservation TTL) trước khi tự giải phóng?

## D. Tích hợp (chưa cấu hình gì — chưa thể "hoàn thành")

18. Nhà cung cấp OTP/SMS (brandname, endpoint, key).
19. Cổng thanh toán (VNPAY/OnePay/2C2P…): merchant, terminal, secret, tài liệu webhook.
20. VietQR: ngân hàng, số tài khoản, tên chủ tài khoản, template.
21. Đơn vị vận chuyển + API tạo vận đơn/tracking.
22. Doanh nghiệp bảo hiểm: API cấp chứng nhận, danh mục trường bắt buộc, format mã chứng nhận.
23. Email/notification: dùng `noreply@nexrall.com` hay domain riêng (Resend/SendGrid)?
24. GA4 / Meta Pixel / TikTok Pixel ID, và yêu cầu consent (banner cookie?).
25. Kho lưu PDF chứng nhận: dùng storage nội bộ hay S3 riêng?

## E. Vận hành & phân quyền

26. Danh sách vai trò thực tế & ai giữ vai trò nào (Super Admin, quản lý sản phẩm, xử lý đơn, CSKH, bảo hiểm, đại lý).
27. Có cần module Đại lý ngay giai đoạn đầu không, hay sau khi online ổn định?
28. Quy trình duyệt chi trả/hướng dẫn yêu cầu chi trả (nội dung hiển thị cho khách).
29. Chính sách đổi trả/thời hạn khi đã đăng ký bảo hiểm (quyền lợi có bị thu hồi?).
30. Backup/restore: tần suất mong muốn.

---

### Placeholder đang chạy trên site (đã ghi `TODO(xac-nhan)` trong code)

- Logo SVG tự dựng, hotline `1900 0000`, email `hotro@vietcam.vn`, địa chỉ "đang cập nhật".
- Giá toàn bộ SKU gạo là **giá tham khảo**, chưa phải giá công bố.
- Số liệu "đã bán / đánh giá" của sản phẩm là dữ liệu demo của catalogue seed.
- Trang "Chương trình bảo hiểm" mô tả thể lệ ở mức thông tin, **chưa** có engine tính suất.
