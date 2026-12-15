// Nội dung marketing tĩnh cho trang chủ — ngữ cảnh gạo Việt Cam.
//
// TODO(xac-nhan): hình ảnh là ảnh minh hoạ (stock) chọn theo chủ đề gạo/vùng trồng,
// không phải ảnh chụp sản phẩm thật của thương hiệu.

export interface HeroCta {
  label: string;
  href: string;
  cls: string;
}

export interface HeroSlide {
  image: string;
  eyebrow: string;
  title: string;
  sub: string;
  cta: HeroCta[];
}

export const HERO_SLIDES: HeroSlide[] = [
  {
    image: '/images/hero-1.jpg',
    eyebrow: 'Gạo Việt cho bữa cơm Việt',
    title: 'Gửi trọn an tâm trong từng túi gạo',
    sub: 'Gạo ST25, gạo thơm, gạo lứt, gạo nếp chọn lọc từ vùng trồng Việt Nam. Đóng túi kín, ghi rõ quy cách, giao 1–3 ngày toàn quốc.',
    cta: [
      { label: 'Xem gạo đặc sản', href: '/danh-muc/gao-dac-san', cls: 'btn' },
      { label: 'Chương trình quyền lợi', href: '/the-le-bao-hiem', cls: 'btn btn-ghost' },
    ],
  },
  {
    image: '/images/hero-2.jpg',
    eyebrow: 'Từ vùng trồng đến bữa cơm',
    title: 'Gạo mới theo lứa, quy cách rõ ràng',
    sub: 'Túi 1kg, 2kg, 5kg, 10kg, 25kg — chọn đúng lượng dùng cho gia đình. Mỗi túi có mã lô để đối chiếu khi cần hỗ trợ.',
    cta: [
      { label: 'Gạo dùng hàng ngày', href: '/danh-muc/gao-hang-ngay', cls: 'btn' },
      { label: 'Combo tiết kiệm', href: '/danh-muc/combo-tiet-kiem', cls: 'btn btn-ghost' },
    ],
  },
  {
    image: '/images/hero-3.jpg',
    eyebrow: 'Mua gạo, thêm an tâm',
    title: 'Mua túi gạo 2kg, 5kg — tặng bảo hiểm 1 tháng',
    sub: 'Mỗi túi gạo Việt Cam 2kg hoặc 5kg được hưởng quyền lợi bảo hiểm 01 tháng: MIC 30 triệu và Bảo Minh 80 triệu đồng.',
    cta: [
      { label: 'Xem quyền lợi', href: '/bao-hiem', cls: 'btn' },
      { label: 'Trở thành KOC', href: '/affiliate', cls: 'btn btn-ghost' },
    ],
  },
];

export interface TrustItem {
  icon: string;
  title: string;
  sub: string;
  cls: string;
}

export const TRUST_ITEMS: TrustItem[] = [
  { icon: 'ear', title: 'Gạo chọn từng lứa', sub: 'Việt Cam tự chọn lô và đóng túi', cls: '' },
  // Tiêu đề / mô tả dòng giao hàng do trang chủ điền theo cấu hình phí giao hàng (Admin → Vận chuyển).
  { icon: 'truck', title: 'Giao hàng toàn quốc', sub: 'shipping', cls: 'b' },
  { icon: 'home', title: 'Đổi trả tận nhà', sub: 'Không đúng mô tả là đổi', cls: 'g' },
  { icon: 'shield', title: 'Quyền lợi bảo vệ', sub: 'Túi 2kg, 5kg tặng bảo hiểm 1 tháng', cls: 'b' },
];

export const HERO_INTERVAL_MS = 6000;
export const FLASH_TICK_MS = 1000;
