// Thông tin doanh nghiệp Việt Cam — MỘT nguồn duy nhất, dùng chung cho giao diện (src/lib/brand.ts)
// và máy chủ (server/seo.js: dữ liệu có cấu trúc, trang dựng sẵn cho Google). File JS thuần để server
// đọc được trực tiếp. Đổi hotline/địa chỉ/MST: chỉ sửa ở đây.

export const BRAND_DATA = {
  name: 'Việt Cam',
  wordmark: 'VIỆT CAM',
  /** Dòng nhận diện dưới wordmark — lấy đúng từ logo gốc. */
  tagline: 'Agri · Real Estate · Global Trade',
  slogan: 'Growing values together',
  // Thông tin doanh nghiệp chính thức do chủ thương hiệu cung cấp.
  hotline: '0333 992 369',
  email: 'vietcam.office@gmail.com',
  /** Số Zalo nhận chat (chủ doanh nghiệp xác nhận: dùng chính số hotline). Để trống = ẩn nút Zalo. */
  zalo: '0333992369',
  /** Nhãn loại địa điểm — dùng chung cho footer, trang liên hệ, hoá đơn. */
  officeLabel: 'Văn phòng đại diện',
  /** Địa chỉ đầy đủ, một dòng (dùng cho footer, hoá đơn, structured data). */
  address: 'Lầu 6 Financinat Building, Số 34 Bạch Đằng 2, phường Tân Sơn Hòa, Thành phố Hồ Chí Minh',
  /** Cùng địa chỉ văn phòng đại diện, tách 2 dòng để hiển thị gọn ở footer. */
  addressLines: [
    'Lầu 6 Financinat Building, Số 34 Bạch Đằng 2',
    'Phường Tân Sơn Hòa, Thành phố Hồ Chí Minh',
  ],
  workHours: '8h30–17h30, thứ 2 đến thứ 6',
  /** Tên pháp lý đầy đủ của công ty (footer). */
  companyName: 'CÔNG TY CỔ PHẦN XUẤT NHẬP KHẨU ĐẦU TƯ THƯƠNG MẠI DỊCH VỤ VIỆT CAM',
  /** Mã số thuế doanh nghiệp (in trên footer, trang liên hệ, hoá đơn). */
  taxId: '0311243171',
  // Ba mục dưới chép đúng theo Giấy chứng nhận đăng ký doanh nghiệp. Để trống = footer tự ẩn mục đó.
  /** Họ tên người đại diện pháp luật. */
  legalRepresentative: '',
  /** Ngày cấp MST, dạng dd/mm/yyyy. */
  taxIdIssuedDate: '',
  /** Cơ quan cấp MST. */
  taxIdIssuedBy: '',
  /** Nhãn địa chỉ trụ sở pháp lý của công ty. */
  companyLabel: 'Trụ sở công ty',
  /** Địa chỉ trụ sở công ty, một dòng (footer, trang liên hệ, hoá đơn). */
  companyAddress: 'Số 69 đường số 1 (KDC City Land), Phường Hạnh Thông, Thành phố Hồ Chí Minh',
  companyAddressLines: [
    'Số 69 đường số 1 (KDC City Land)',
    'Phường Hạnh Thông, Thành phố Hồ Chí Minh',
  ],
};
