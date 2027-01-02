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
  /** Văn phòng đại diện tại Cần Thơ — chép đúng Giấy chứng nhận đăng ký hoạt động, cấp lần đầu 28/12/2026. */
  canThoLabel: 'Văn phòng đại diện Cần Thơ',
  canThoCode: '0311243171-007',
  canThoAddress: 'Thửa đất số 109, Tờ bản đồ số 10, đường Lê Hồng Phong, Phường Thới An Đông, Thành phố Cần Thơ',
  workHours: '8h30–17h30, thứ 2 đến thứ 6',
  /** Tên pháp lý đầy đủ của công ty (footer). */
  companyName: 'CÔNG TY CỔ PHẦN XUẤT NHẬP KHẨU ĐẦU TƯ THƯƠNG MẠI DỊCH VỤ VIỆT CAM',
  /** Mã số thuế doanh nghiệp (in trên footer, trang liên hệ, hoá đơn). */
  taxId: '0311243171',
  // Ba mục dưới chép đúng theo Giấy chứng nhận đăng ký doanh nghiệp. Để trống = footer tự ẩn mục đó.
  /** Người đại diện pháp luật hiện ở footer: họ tên + chức danh (công ty chọn người hiển thị). */
  legalRepresentatives: [
    { name: 'Bùi Ngọc Trúc Giang', title: 'Giám đốc' },
  ],
  /** Ngày cấp MST (đăng ký lần đầu và lần thay đổi gần nhất). */
  taxIdIssuedDate: '14/10/2011 (thay đổi lần thứ 22: 06/04/2026)',
  /** Cơ quan cấp MST. */
  taxIdIssuedBy: 'Phòng Đăng ký kinh doanh, Sở Tài chính Thành phố Hồ Chí Minh',
  /** Nhãn địa chỉ trụ sở pháp lý của công ty. */
  companyLabel: 'Trụ sở công ty',
  /** Địa chỉ trụ sở công ty, một dòng (footer, trang liên hệ, hoá đơn). */
  companyAddress: 'Số 69 đường số 1 (KDC City Land), Phường Hạnh Thông, Thành phố Hồ Chí Minh',
  companyAddressLines: [
    'Số 69 đường số 1 (KDC City Land)',
    'Phường Hạnh Thông, Thành phố Hồ Chí Minh',
  ],
};
