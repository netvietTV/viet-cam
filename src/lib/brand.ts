// Nhận diện thương hiệu VIỆT CAM — dùng file logo CHÍNH THỨC do chủ thương hiệu cung cấp:
// mark kim cương vàng + lá xanh, wordmark "VIET CAM", tagline Agri · Real Estate · Global Trade.
//
// File public/images/logo.png (1024×1024, thu từ bản gốc 4044×4044) trên nền trắng. Ở kích thước nhỏ (header, thẻ shop) chỉ
// dùng phần MARK, cắt bằng CSS trong `.vc-mark` (styles/main.css) theo toạ độ đo trực tiếp từ
// file gốc; wordmark render bằng chữ nên luôn sắc nét ở mọi kích thước.
// Đổi logo: thay file public/images/logo.png (giữ bố cục vuông như bản gốc). Đổi vùng crop: sửa `.vc-mark` trong styles/main.css.
export const LOGO_URL =
  '/images/logo.png';

/** Kích thước file logo gốc — khai báo cho <img> để trang không nhảy layout khi ảnh tải. */
export const LOGO_RATIO = { width: 1024, height: 1024 } as const;

export const BRAND = {
  name: 'Việt Cam',
  wordmark: 'VIỆT CAM',
  /** Dòng nhận diện dưới wordmark — lấy đúng từ logo gốc. */
  tagline: 'Agri · Real Estate · Global Trade',
  slogan: 'Growing values together',
  // Thông tin doanh nghiệp chính thức do chủ thương hiệu cung cấp.
  hotline: '0333 992 369',
  email: 'vietcam.office@gmail.com',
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
  /** Mã số thuế doanh nghiệp (in trên footer, trang liên hệ, hoá đơn). */
  taxId: '0311243171',
  /** Nhãn địa chỉ trụ sở pháp lý của công ty. */
  companyLabel: 'Trụ sở công ty',
  /** Địa chỉ trụ sở công ty, một dòng (footer, trang liên hệ, hoá đơn). */
  companyAddress: 'Số 69 đường số 1 (KDC City Land), Phường Hạnh Thông, Thành phố Hồ Chí Minh',
  companyAddressLines: [
    'Số 69 đường số 1 (KDC City Land)',
    'Phường Hạnh Thông, Thành phố Hồ Chí Minh',
  ],
} as const;

/** Số hotline dạng bấm gọi được (tel:). */
export const HOTLINE_HREF = 'tel:' + BRAND.hotline.replace(/\s/g, '');
