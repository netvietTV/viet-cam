// Nhận diện thương hiệu VIỆT CAM — dùng file logo CHÍNH THỨC do chủ thương hiệu cung cấp:
// mark kim cương vàng + lá xanh, wordmark "VIET CAM", tagline Agri · Real Estate · Global Trade.
//
// - public/images/logo.png: logo đầy đủ (mark + wordmark VIỆT CAM + tagline), vuông 1024×1024 nền trắng.
// - public/images/logo-mark.webp: chỉ phần MARK (kim cương vàng, toà nhà, ruộng lúa) cắt sẵn từ logo — dùng ở
//   kích thước nhỏ (header, footer, admin, màn hình tải). Wordmark cạnh mark render bằng chữ nên luôn sắc nét.
// - Favicon / icon app (public/favicon*, icon-*.png, apple-touch-icon.png) dựng từ phần MARK.
// Đổi logo: thay 2 file ảnh trên và cập nhật MARK_RATIO nếu tỉ lệ mark đổi.
import { BRAND_DATA } from './brand-data.js';

export const LOGO_URL =
  '/images/logo.png';

/** Kích thước file logo gốc — khai báo cho <img> để trang không nhảy layout khi ảnh tải. */
export const LOGO_RATIO = { width: 1024, height: 1024 } as const;

/** Phần mark của logo (không chữ) — dùng ở kích thước nhỏ. */
export const MARK_URL = '/images/logo-mark.webp';
export const MARK_RATIO = { width: 564, height: 444 } as const;

export const BRAND = BRAND_DATA as {
  readonly name: string; readonly wordmark: string; readonly tagline: string; readonly slogan: string;
  readonly hotline: string; readonly email: string; readonly zalo: string; readonly officeLabel: string; readonly address: string;
  readonly addressLines: readonly string[]; readonly workHours: string; readonly taxId: string;
  readonly companyName: string; readonly legalRepresentatives: readonly { readonly name: string; readonly title: string }[]; readonly taxIdIssuedDate: string; readonly taxIdIssuedBy: string;
  readonly canThoLabel: string; readonly canThoCode: string; readonly canThoAddress: string;
  readonly companyLabel: string; readonly companyAddress: string; readonly companyAddressLines: readonly string[];
};

/** Số hotline dạng bấm gọi được (tel:). */
export const HOTLINE_HREF = 'tel:' + BRAND.hotline.replace(/\s/g, '');

/** Link mở chat Zalo (rỗng nếu chưa cấu hình số Zalo). */
export const ZALO_HREF = BRAND.zalo ? 'https://zalo.me/' + BRAND.zalo.replace(/\D/g, '') : '';
