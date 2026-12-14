// Nhận diện thương hiệu VIỆT CAM — dùng file logo CHÍNH THỨC do chủ thương hiệu cung cấp:
// mark kim cương vàng + lá xanh, wordmark "VIET CAM", tagline Agri · Real Estate · Global Trade.
//
// File public/images/logo.png (1024×1024, thu từ bản gốc 4044×4044) trên nền trắng. Ở kích thước nhỏ (header, thẻ shop) chỉ
// dùng phần MARK, cắt bằng CSS trong `.vc-mark` (styles/main.css) theo toạ độ đo trực tiếp từ
// file gốc; wordmark render bằng chữ nên luôn sắc nét ở mọi kích thước.
// Đổi logo: thay file public/images/logo.png (giữ bố cục vuông như bản gốc). Đổi vùng crop: sửa `.vc-mark` trong styles/main.css.
import { BRAND_DATA } from './brand-data.js';

export const LOGO_URL =
  '/images/logo.png';

/** Kích thước file logo gốc — khai báo cho <img> để trang không nhảy layout khi ảnh tải. */
export const LOGO_RATIO = { width: 1024, height: 1024 } as const;

export const BRAND = BRAND_DATA as {
  readonly name: string; readonly wordmark: string; readonly tagline: string; readonly slogan: string;
  readonly hotline: string; readonly email: string; readonly zalo: string; readonly officeLabel: string; readonly address: string;
  readonly addressLines: readonly string[]; readonly workHours: string; readonly taxId: string;
  readonly companyLabel: string; readonly companyAddress: string; readonly companyAddressLines: readonly string[];
};

/** Số hotline dạng bấm gọi được (tel:). */
export const HOTLINE_HREF = 'tel:' + BRAND.hotline.replace(/\s/g, '');

/** Link mở chat Zalo (rỗng nếu chưa cấu hình số Zalo). */
export const ZALO_HREF = BRAND.zalo ? 'https://zalo.me/' + BRAND.zalo.replace(/\D/g, '') : '';
