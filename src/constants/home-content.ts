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
    image: 'https://pub-84c3902526ad4c82b488275b43b39e3a.r2.dev/agent-assets/116202097826890752/033001d4-bb50-474f-8b4e-f7b55db629f6.jpeg',
    eyebrow: 'Gạo Việt cho bữa cơm Việt',
    title: 'Gửi trọn an tâm trong từng túi gạo',
    sub: 'Gạo ST25, gạo thơm, gạo lứt, gạo nếp chọn lọc từ vùng trồng Việt Nam. Đóng túi kín, ghi rõ quy cách, giao 1–3 ngày toàn quốc.',
    cta: [
      { label: 'Xem gạo đặc sản', href: '#/danh-muc/gao-dac-san', cls: 'btn' },
      { label: 'Chương trình quyền lợi', href: '#/trang/chuong-trinh-bao-hiem', cls: 'btn btn-ghost' },
    ],
  },
  {
    image: 'https://pub-84c3902526ad4c82b488275b43b39e3a.r2.dev/agent-assets/116202097826890752/6344f145-edc8-4398-8e37-372b7faee7f8.jpeg',
    eyebrow: 'Từ vùng trồng đến bữa cơm',
    title: 'Gạo mới theo lứa, quy cách rõ ràng',
    sub: 'Túi 1kg, 2kg, 5kg, 10kg, 25kg — chọn đúng lượng dùng cho gia đình. Mỗi túi có mã lô để đối chiếu khi cần hỗ trợ.',
    cta: [
      { label: 'Gạo dùng hàng ngày', href: '#/danh-muc/gao-hang-ngay', cls: 'btn' },
      { label: 'Combo tiết kiệm', href: '#/danh-muc/combo-tiet-kiem', cls: 'btn btn-ghost' },
    ],
  },
  {
    image: 'https://pub-84c3902526ad4c82b488275b43b39e3a.r2.dev/agent-assets/116202097826890752/2532dd14-9068-4dae-886f-69fac351ff10.jpeg',
    eyebrow: 'Mua gạo, thêm an tâm',
    title: 'Mua gạo trên 5kg — nhận quyền lợi bảo vệ gia đình',
    sub: 'Chương trình tặng bảo hiểm tai nạn 30 ngày cho người được bảo hiểm theo thể lệ. Điều kiện và cách nhận quyền lợi có tại trang chương trình.',
    cta: [
      { label: 'Xem thể lệ chương trình', href: '#/trang/chuong-trinh-bao-hiem', cls: 'btn' },
      { label: 'Trở thành KOC', href: '#/affiliate', cls: 'btn btn-ghost' },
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
  { icon: 'sprout', title: 'Gạo chọn từng lứa', sub: 'Việt Cam tự chọn lô và đóng túi', cls: '' },
  { icon: 'truck', title: 'Freeship từ 500K', sub: 'Giao 1–3 ngày toàn quốc', cls: 'b' },
  { icon: 'rotate-ccw', title: 'Đổi trả tận nhà', sub: 'Không đúng mô tả là đổi', cls: 'g' },
  { icon: 'shield-check', title: 'Quyền lợi bảo vệ', sub: 'Mua trên 5kg có quyền lợi kèm theo', cls: 'b' },
];

export const HERO_INTERVAL_MS = 6000;
export const FLASH_TICK_MS = 1000;
