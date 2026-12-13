// Nội dung các trang thông tin (URL gọn ở INFO_PATHS) — MỘT nguồn dùng chung cho:
//   - giao diện (src/app/info/page.tsx — mỗi trang một bố cục riêng)
//   - máy chủ (server/seo.js — tiêu đề, mô tả, H1, nội dung dựng sẵn, dữ liệu có cấu trúc cho Google)
// File JS thuần (không TypeScript) để server đọc trực tiếp. Thông tin doanh nghiệp lấy từ brand-data.js.
//
// Chỉ ghi các cam kết đã có trong chính sách hiện hành. Thêm cam kết mới (thời gian phản hồi, hạn mức…)
// cần chủ doanh nghiệp xác nhận trước.

import { BRAND_DATA as BRAND } from '../lib/brand-data.js';

const tel = BRAND.hotline.replace(/\s/g, '');

/**
 * URL công khai của từng trang (khoá nội bộ → đường dẫn). Trước đây là /trang/<khoá>; mọi URL cũ được
 * chuyển hướng 301 sang URL mới (server/seo.js + vercel.json) — GIỮ VĨNH VIỄN vì link cũ có thể đã in trên
 * mã QR bao bì, banner, bài viết. Đổi một đường dẫn ở đây = phải thêm chuyển hướng cho đường dẫn cũ.
 */
export const INFO_PATHS = {
  've-chung-toi': '/gioi-thieu',
  'chung-nhan': '/chung-nhan',
  'chuong-trinh-bao-hiem': '/the-le-bao-hiem',
  'tro-giup': '/tro-giup',
  'van-chuyen': '/chinh-sach-van-chuyen',
  'doi-tra': '/chinh-sach-doi-tra',
  'bao-mat': '/chinh-sach-bao-mat',
  'dieu-khoan': '/dieu-khoan-su-dung',
  'lien-he': '/lien-he',
};

/** /trang/<tên cũ> → khoá trang (gồm cả tên từng được dùng trong nội dung: chinh-sach-doi-tra, chinh-sach-bao-mat). */
export const LEGACY_INFO_SLUGS = {
  ...Object.fromEntries(Object.keys(INFO_PATHS).map((k) => [k, k])),
  'chinh-sach-doi-tra': 'doi-tra',
  'chinh-sach-bao-mat': 'bao-mat',
};

export const infoPath = (slug) => INFO_PATHS[slug] || INFO_PATHS[LEGACY_INFO_SLUGS[slug]] || '/';

/** Đường dẫn → khoá trang (null nếu không phải trang thông tin). */
export function infoSlugOf(path) {
  const clean = String(path || '').replace(/\/+$/, '');
  for (const key of Object.keys(INFO_PATHS)) if (INFO_PATHS[key] === clean) return key;
  return null;
}

export const INFO_PAGE_ORDER = ['ve-chung-toi', 'chung-nhan', 'chuong-trinh-bao-hiem', 'tro-giup', 'van-chuyen', 'doi-tra', 'bao-mat', 'dieu-khoan', 'lien-he'];

/** Sản phẩm giới thiệu trên trang "Về Việt Cam" — trỏ tới trang sản phẩm thật. */
export const ABOUT_PRODUCTS = [
  { href: '/san-pham/gao-st25-lua-tom-5kg', name: 'Gạo ST25', spec: 'Túi 5kg', text: '100% gạo ST25 — giống lúa ba lần đạt danh hiệu Gạo ngon nhất thế giới. Cơm dẻo, thơm nhẹ.', image: '/api/media/products/ef376e06-b2ae-48ce-bde2-441d029064ba.jpg' },
  { href: '/san-pham/gao-nang-hoa-9-5kg', name: 'Gạo Nàng Hoa 9', spec: 'Túi 5kg', text: 'Gạo thơm hạt dài cho bữa cơm hằng ngày. Độ ẩm ≤ 14,5%, tạp chất ≤ 0,5%.', image: '/api/media/products/9e95b423-18d6-4b28-903f-08e037ccff2b.jpg' },
  { href: '/san-pham/gao-tim-than-2kg', name: 'Gạo Tím Than', spec: 'Túi 2kg', text: 'Màu tím đậm tự nhiên, vị đậm. Hạn sử dụng 12 tháng kể từ ngày sản xuất.', image: '/api/media/products/b113ada0-918c-46f3-8112-b84895ceaf4a.jpg' },
];

export const INFO_PAGES = {
  've-chung-toi': {
    title: 'Giới thiệu Việt Cam',
    nav: 'Về Việt Cam',
    seoTitle: 'Giới thiệu Việt Cam — Gạo Việt đóng túi, bán trực tiếp',
    description: 'Việt Cam tự chọn lô gạo, đóng túi dòng Hạt Ngọc Gia Đình Việt và bán trực tiếp: gạo ST25, Nàng Hoa 9, Tím Than. Một người bán, một chính sách, một đầu mối hỗ trợ.',
    kicker: 'Về chúng tôi',
    lead: 'Việt Cam tự chọn lô gạo, tự đóng túi và bán trực tiếp đến bữa cơm của bạn. Không qua shop trung gian — mọi đơn hàng đều do một bên chịu trách nhiệm.',
    image: '/images/hero-1.jpg',
    imageAlt: 'Cánh đồng lúa chín vàng',
    story: [
      'Dòng gạo “Hạt Ngọc Gia Đình Việt” (The Pearl of Vietnamese Families) ra đời với một mong muốn giản dị: mỗi gia đình Việt có được túi gạo ngon, rõ nguồn gốc, đúng như mô tả.',
      'Mỗi túi gạo ghi rõ thành phần, khối lượng tịnh, hướng dẫn nấu, cách bảo quản và giá trị dinh dưỡng — để bạn biết chính xác mình đang mua gì.',
    ],
    values: [
      { icon: 'ear', title: 'Một người bán', text: 'Một hoá đơn, một chính sách đổi trả, một đầu mối hỗ trợ cho toàn bộ đơn hàng.' },
      { icon: 'truck', title: 'Giao toàn quốc', text: 'Giao 1–3 ngày, miễn phí vận chuyển cho đơn từ 500.000₫.' },
      { icon: 'home', title: 'Kiểm tra khi nhận', text: 'Xem túi gạo trước khi thanh toán; không đúng mô tả là đổi.' },
      { icon: 'shield', title: 'Kèm quyền lợi bảo hiểm', text: 'Túi 2kg hoặc 5kg được hưởng quyền lợi bảo hiểm trong 01 tháng.' },
    ],
    koc: 'Việt Cam mở chương trình affiliate cho KOC, reviewer và cộng tác viên: hoa hồng 8% cho CTV và 12% cho KOC, kèm bảng theo dõi click, đơn hàng và thu nhập.',
  },

  'chung-nhan': {
    title: 'Giấy chứng nhận & đối tác',
    nav: 'Chứng nhận & đối tác',
    seoTitle: 'Giấy chứng nhận đối tác & kết quả kiểm nghiệm gạo | Việt Cam',
    description:
      'Giấy chứng nhận đối tác chiến lược của Việt Cam với Bảo hiểm MIC Đông Sài Gòn, Bảo Minh Bến Nghé, Mitsubishi Ô tô Trường Chinh và phiếu kết quả kiểm nghiệm gạo ST, Nàng Hoa 9, Tím Than tại CASE-SMQ.',
    kicker: 'Minh bạch',
    lead: 'Giấy tờ được đăng nguyên bản để bạn tự kiểm tra: đối tác bảo hiểm, đối tác chiến lược và phiếu kết quả kiểm nghiệm gạo.',
    image: '/images/hero-3.jpg',
    imageAlt: 'Bông lúa chín trĩu hạt',
    company: 'Công ty Cổ phần Xuất nhập khẩu Đầu tư Thương mại Dịch vụ Việt Cam',
    groups: [
      {
        id: 'doi-tac',
        title: 'Đối tác chiến lược',
        intro: 'Việt Cam được các đơn vị dưới đây xác nhận là đối tác chiến lược. Hai đối tác bảo hiểm là nền tảng của chương trình mua gạo nhận quyền lợi bảo hiểm.',
        docs: [
          {
            id: 'mic-dong-sai-gon',
            kind: 'Giấy chứng nhận',
            title: 'Đối tác chiến lược — Bảo hiểm MIC Đông Sài Gòn',
            issuer: 'Công ty Bảo hiểm MIC Đông Sài Gòn (Tổng Công ty Cổ phần Bảo hiểm Quân đội)',
            date: '2026-11-01',
            summary: 'Xác nhận Việt Cam là đối tác chiến lược, hợp tác triển khai các sản phẩm bảo hiểm MIC 360.',
            link: { href: '/bao-hiem', label: 'Xem chương trình bảo hiểm' },
            pages: ['mic-1'],
          },
          {
            id: 'bao-minh-ben-nghe',
            kind: 'Giấy chứng nhận',
            title: 'Đối tác chiến lược — Bảo Minh Bến Nghé',
            issuer: 'Công ty Bảo Minh Bến Nghé (Tổng Công ty Cổ phần Bảo Minh)',
            date: '2026-11-30',
            summary: 'Xác nhận Việt Cam là đối tác chiến lược, hợp tác triển khai các sản phẩm bảo hiểm của Bảo Minh Bến Nghé. Kèm Phụ lục 1: danh sách sản phẩm bảo hiểm hợp tác triển khai (Hợp đồng hợp tác số 03/2026/HĐHT/BMBNg-VietCam).',
            link: { href: '/bao-hiem', label: 'Xem chương trình bảo hiểm' },
            pages: ['baominh-1', 'baominh-2', 'baominh-3', 'baominh-4'],
          },
          {
            id: 'mitsubishi-truong-chinh',
            kind: 'Giấy xác nhận',
            title: 'Đối tác chiến lược — Mitsubishi Ô tô Trường Chinh',
            issuer: 'Công ty Cổ phần Ô tô Trường Chinh',
            date: '2026-12-04',
            summary: 'Xác nhận Việt Cam là đối tác chiến lược, hợp tác triển khai các sản phẩm ô tô cùng Mitsubishi Ô tô Trường Chinh.',
            pages: ['oto-1'],
          },
        ],
      },
      {
        id: 'kiem-nghiem',
        title: 'Kết quả kiểm nghiệm gạo',
        intro: 'Phiếu kết quả thử nghiệm do Trung tâm Dịch vụ Phân tích Thí nghiệm và Tiêu chuẩn Đo lường Chất lượng TP.HCM (CASE-SMQ), chi nhánh Cần Thơ cấp ngày 20/10/2026. Mỗi mẫu kiểm 29 chỉ tiêu: độc tố vi nấm (aflatoxin, ochratoxin A…), kim loại nặng (asen, chì, cadimi), dư lượng thuốc bảo vệ thực vật và vi sinh vật. Phiếu được đăng đầy đủ các trang, đúng như bản gốc.',
        docs: [
          {
            id: 'kiem-nghiem-st-lua-tom',
            kind: 'Phiếu kết quả thử nghiệm',
            title: 'Gạo ST lúa tôm',
            issuer: 'CASE-SMQ — Chi nhánh Cần Thơ · Mã mẫu MM22610.011807442',
            date: '2026-10-20',
            summary: 'Mẫu gạo ST lúa tôm đựng trong túi nhựa kín, ép chân không; 29 chỉ tiêu kiểm nghiệm.',
            link: { href: '/san-pham/gao-st25-lua-tom-5kg', label: 'Xem Gạo ST25' },
            pages: ['kiemnghiem-5', 'kiemnghiem-6', 'kiemnghiem-7'],
          },
          {
            id: 'kiem-nghiem-nang-hoa-9',
            kind: 'Phiếu kết quả thử nghiệm',
            title: 'Gạo Ngọc Đào (Gạo Nàng Hoa 9)',
            issuer: 'CASE-SMQ — Chi nhánh Cần Thơ · Mã mẫu MM22610.011807443',
            date: '2026-10-20',
            summary: 'Mẫu gạo Nàng Hoa 9 đựng trong túi nhựa kín, ép chân không; 29 chỉ tiêu kiểm nghiệm.',
            link: { href: '/san-pham/gao-nang-hoa-9-5kg', label: 'Xem Gạo Nàng Hoa 9' },
            pages: ['kiemnghiem-9', 'kiemnghiem-10', 'kiemnghiem-11'],
          },
          {
            id: 'kiem-nghiem-tim-than',
            kind: 'Phiếu kết quả thử nghiệm',
            title: 'Gạo tím than lứt đen',
            issuer: 'CASE-SMQ — Chi nhánh Cần Thơ · Mã mẫu MM22610.011807441',
            date: '2026-10-20',
            summary: 'Mẫu gạo tím than lứt đen đựng trong túi nhựa kín, ép chân không; 29 chỉ tiêu kiểm nghiệm.',
            link: { href: '/san-pham/gao-tim-than-2kg', label: 'Xem Gạo Tím Than' },
            pages: ['kiemnghiem-1', 'kiemnghiem-2', 'kiemnghiem-3'],
          },
        ],
      },
      {
        id: 'vung-nguyen-lieu',
        title: 'Hợp tác xã trồng lúa',
        intro: 'Các mẫu gạo trên do Hợp tác xã Nông nghiệp Xanh Việt Nam (phường Ngã Năm, thành phố Cần Thơ) gửi kiểm nghiệm. Ngành nghề kinh doanh chính của hợp tác xã là trồng lúa.',
        docs: [
          {
            id: 'htx-nong-nghiep-xanh',
            kind: 'Giấy chứng nhận đăng ký hợp tác xã',
            title: 'Hợp tác xã Nông nghiệp Xanh Việt Nam',
            issuer: 'Phòng Kinh tế, Hạ tầng và Đô thị phường Ngã Năm · Mã số HTX 2200827337',
            date: '2026-09-10',
            summary: 'Giấy chứng nhận đăng ký hợp tác xã (đăng ký lần đầu 24/12/2025, thay đổi lần 1 ngày 10/09/2026) và giấy xác nhận ngành nghề kinh doanh — ngành chính: trồng lúa. Thông tin cá nhân của người đại diện đã được che.',
            pages: ['htx-1', 'htx-2', 'htx-3', 'htx-4'],
          },
        ],
      },
    ],
  },

  'chuong-trinh-bao-hiem': {
    title: 'Chương trình quyền lợi bảo hiểm',
    nav: 'Quyền lợi bảo hiểm',
    seoTitle: 'Mua gạo nhận quyền lợi bảo hiểm 01 tháng — Thể lệ | Việt Cam',
    description: 'Mua 01 túi gạo Việt Cam 2kg hoặc 5kg, nhận quyền lợi bảo hiểm 01 tháng: Bảo hiểm MIC 50 triệu đồng hoặc Bảo Minh 80 triệu đồng. Xem quyền lợi, cách nhận và điều kiện.',
    kicker: 'Mua gạo – nhận quyền lợi',
    lead: 'Mua gạo chất lượng — nhận thêm quyền lợi bảo vệ bản thân và gia đình. Chương trình của Việt Cam dành cho khách mua gạo đủ điều kiện.',
    image: '/images/hero-3.jpg',
    imageAlt: 'Bông lúa chín trĩu hạt',
    plans: [
      { name: 'Bảo hiểm MIC', amount: '50 triệu đồng', note: 'Số tiền bảo hiểm' },
      { name: 'Bảo hiểm Bảo Minh', amount: '80 triệu đồng', note: 'Số tiền bảo hiểm' },
    ],
    planNote: 'Mỗi túi gạo Việt Cam 2kg hoặc 5kg được hưởng quyền lợi bảo hiểm trong thời hạn 01 tháng, chọn một trong hai gói.',
    steps: [
      { title: 'Mua túi gạo đủ điều kiện', text: 'Túi gạo Việt Cam 2kg hoặc 5kg — mỗi túi tương ứng một suất.' },
      { title: 'Đơn hàng được xác nhận', text: 'Hệ thống ghi nhận số suất tương ứng cho đơn hàng.' },
      { title: 'Khai báo người được bảo hiểm', text: 'Hồ sơ có hiệu lực sau khi được đơn vị bảo hiểm chấp thuận.' },
    ],
    sections: [
      { h: 'Hạn mức chương trình', p: 'Tổng hạn mức dự kiến 100.000 suất. Mỗi túi gạo hợp lệ tương ứng một người được bảo hiểm. Chương trình kết thúc khi hết hạn mức hoặc hết thời gian công bố.' },
      { h: 'Điều kiện đang được hoàn thiện', p: 'Thể lệ chi tiết (số suất tối đa mỗi đơn, thời điểm giữ hạn mức với đơn COD, xử lý khi huỷ/hoàn đơn) đang được chốt và sẽ công bố đầy đủ trước khi chương trình chạy chính thức.' },
    ],
    notes: [
      'Quyền lợi không thay thế bảo hiểm khác khách hàng đang có.',
      'Không dùng thông tin quét mã QR để quảng cáo.',
      'Hồ sơ được xử lý theo quy định bảo mật thông tin của Việt Cam.',
    ],
  },

  'tro-giup': {
    title: 'Trung tâm trợ giúp',
    nav: 'Câu hỏi thường gặp',
    seoTitle: 'Câu hỏi thường gặp khi mua gạo online — Trợ giúp | Việt Cam',
    description: 'Giải đáp câu hỏi thường gặp khi mua gạo tại Việt Cam: cách đặt hàng, thời gian giao, kiểm tra hàng, huỷ đơn, hoá đơn VAT, bảo quản gạo và quyền lợi bảo hiểm.',
    kicker: 'Hỗ trợ khách hàng',
    lead: 'Tổng hợp các câu hỏi thường gặp khi mua gạo tại Việt Cam. Không tìm thấy câu trả lời? Gọi hotline hoặc gửi email cho chúng tôi.',
    image: '/images/hero-2.jpg',
    imageAlt: 'Cánh đồng lúa',
    groups: [
      {
        name: 'Đặt hàng & thanh toán',
        items: [
          ['Làm sao để đặt hàng?', 'Chọn sản phẩm → Thêm vào giỏ (hoặc Mua ngay) → Đăng nhập → Điền địa chỉ nhận hàng → Chọn phương thức vận chuyển & thanh toán → Đặt hàng. Bạn sẽ nhận mã đơn để tra cứu trong mục "Đơn hàng của tôi".'],
          ['Tôi muốn xuất hoá đơn VAT?', 'Ghi yêu cầu vào ô "Ghi chú" khi đặt hàng, kèm tên công ty và mã số thuế. Hoá đơn điện tử được gửi qua email trong 24h sau khi đơn hoàn tất.'],
          ['Cách huỷ đơn hàng?', 'Đơn ở trạng thái "Chờ xác nhận" có thể huỷ bằng cách liên hệ Việt Cam qua hotline hoặc email. Sau khi đơn đã bàn giao cho đơn vị vận chuyển, bạn có thể từ chối nhận hàng khi shipper liên hệ.'],
        ],
      },
      {
        name: 'Giao hàng & nhận hàng',
        items: [
          ['Thời gian giao hàng bao lâu?', 'Nội thành Hà Nội và TP.HCM: 1–2 ngày. Các tỉnh thành khác: 2–4 ngày làm việc. Đơn đặt trong Flash Sale có thể chậm hơn 1 ngày do lượng đơn tăng.'],
          ['Tôi có được kiểm tra hàng trước khi thanh toán?', 'Có. Với đơn COD, bạn được kiểm tra tình trạng túi và khối lượng trước khi trả tiền. Nếu không đúng mô tả, bạn có quyền từ chối nhận hàng.'],
        ],
      },
      {
        name: 'Sản phẩm & quyền lợi',
        items: [
          ['Gạo mua về bảo quản thế nào?', 'Để túi gạo nơi khô ráo, thoáng mát, tránh ánh nắng trực tiếp và đậy kín sau khi mở túi. Với gia đình dùng ít, nên chọn túi 2kg hoặc 5kg thay vì bao lớn.'],
          ['Mua gạo có được nhận quyền lợi bảo hiểm không?', 'Có. Khi mua 01 túi gạo Việt Cam 2kg hoặc 5kg, khách hàng được hưởng quyền lợi bảo hiểm trong thời hạn 01 tháng: Bảo hiểm MIC 50 triệu đồng hoặc Bảo hiểm Bảo Minh 80 triệu đồng.'],
        ],
      },
    ],
  },

  'van-chuyen': {
    title: 'Chính sách vận chuyển',
    nav: 'Vận chuyển',
    seoTitle: 'Chính sách vận chuyển — Giao gạo toàn quốc | Việt Cam',
    description: 'Việt Cam giao gạo toàn quốc: phí 30.000₫, miễn phí cho đơn từ 500.000₫; giao nhanh nội thành 24h 45.000₫. Theo dõi đơn theo từng bước, hỗ trợ khi thất lạc hư hỏng.',
    kicker: 'Giao hàng',
    lead: 'Việt Cam giao hàng toàn quốc thông qua đối tác vận chuyển, có theo dõi hành trình và chịu trách nhiệm khi hàng thất lạc, hư hỏng.',
    image: '/images/hero-2.jpg',
    imageAlt: 'Cánh đồng lúa chín',
    rates: [
      { name: 'Giao tiêu chuẩn', price: '30.000₫', time: '2–4 ngày', note: 'Miễn phí cho đơn từ 500.000₫', highlight: true },
      { name: 'Giao nhanh nội thành', price: '45.000₫', time: 'Trong 24h', note: 'Hà Nội, TP.HCM — đơn đặt trước 12h trưa' },
    ],
    timeline: ['Chờ xác nhận', 'Đã xác nhận', 'Đang giao', 'Hoàn thành'],
    sections: [
      { h: 'Thời gian xử lý đơn', p: 'Đơn được xác nhận trong giờ hành chính và đóng gói trong ngày. Đơn đặt sau 17h sẽ được xử lý vào sáng hôm sau.' },
      { h: 'Theo dõi đơn hàng', p: 'Mỗi đơn có mã VC… để tra cứu tại mục "Đơn hàng của tôi". Trạng thái được cập nhật theo từng bước.' },
      { h: 'Trường hợp thất lạc / hư hỏng', p: 'Việt Cam chịu trách nhiệm với hàng hoá trong quá trình vận chuyển. Báo ngay trong 48h kể từ khi nhận hàng để được gửi lại hoặc hoàn tiền.' },
    ],
  },

  'doi-tra': {
    title: 'Đổi trả & hoàn tiền',
    nav: 'Đổi trả',
    seoTitle: 'Chính sách đổi trả & hoàn tiền | Việt Cam',
    description: 'Gạo sai loại, sai khối lượng, bao bì hư hỏng hoặc ẩm mốc khi nhận — Việt Cam đổi lại hoặc hoàn tiền. Thời hạn 48h / 7 ngày, lấy hàng tận nhà, hoàn tiền 3–5 ngày.',
    kicker: 'Cam kết',
    lead: 'Gạo không đúng mô tả, sai quy cách hoặc bao bì hư hỏng khi giao — Việt Cam đổi lại hoặc hoàn tiền cho bạn.',
    image: '/images/hero-1.jpg',
    imageAlt: 'Ruộng lúa xanh',
    stats: [
      { value: '48h', label: 'báo lỗi bao bì, khối lượng' },
      { value: '7 ngày', label: 'với gạo ẩm mốc, côn trùng trong túi chưa mở' },
      { value: '1–2 ngày', label: 'nhân viên đến lấy hàng tận nhà' },
      { value: '3–5 ngày', label: 'hoàn tiền sau khi nhận lại hàng' },
    ],
    conditions: [
      'Giao sai loại gạo hoặc sai quy cách',
      'Túi rách, hư hỏng trong vận chuyển',
      'Khối lượng không đúng niêm yết',
      'Gạo có dấu hiệu ẩm mốc khi nhận',
    ],
    conditionsNote: 'Vui lòng giữ nguyên túi và chụp ảnh để đối chiếu.',
    steps: [
      { title: 'Gửi yêu cầu', text: 'Liên hệ hotline hoặc email kèm mã đơn và ảnh sản phẩm.' },
      { title: 'Lấy hàng tận nhà', text: 'Với lỗi thuộc về người bán, Việt Cam bố trí nhân viên tới lấy hàng trong 1–2 ngày làm việc.' },
      { title: 'Đổi mới hoặc hoàn tiền', text: 'Hoàn qua chuyển khoản hoặc ví điện tử trong 3–5 ngày làm việc. Đơn COD được hoàn 100% giá trị hàng hoá và phí ship phát sinh do lỗi của Việt Cam.' },
    ],
  },

  'bao-mat': {
    title: 'Chính sách bảo mật thông tin',
    nav: 'Bảo mật',
    seoTitle: 'Chính sách bảo mật thông tin khách hàng | Việt Cam',
    description: 'Việt Cam chỉ thu thập thông tin tối thiểu để xử lý đơn hàng, không bán dữ liệu, mã hoá mật khẩu và bảo vệ hồ sơ quyền lợi bảo hiểm. Tìm hiểu quyền của bạn.',
    kicker: 'Quyền riêng tư',
    lead: 'Việt Cam chỉ thu thập thông tin tối thiểu cần thiết để xử lý đơn hàng và bảo vệ dữ liệu của bạn.',
    image: '/images/hero-3.jpg',
    imageAlt: 'Bông lúa',
    sections: [
      { icon: 'database', h: 'Dữ liệu chúng tôi lưu', p: 'Họ tên, số điện thoại, email và địa chỉ giao hàng; lịch sử đơn hàng của bạn. Mật khẩu được băm bằng PBKDF2 (100.000 vòng, muối ngẫu nhiên) và không bao giờ lưu ở dạng đọc được.' },
      { icon: 'ban', h: 'Chúng tôi không bán dữ liệu', p: 'Thông tin khách hàng không được chia sẻ cho bên thứ ba ngoài đơn vị vận chuyển (chỉ gồm tên, số điện thoại và địa chỉ giao hàng) và đơn vị bảo hiểm trong phạm vi hồ sơ quyền lợi bạn đăng ký.' },
      { icon: 'shield-check', h: 'Dữ liệu quyền lợi bảo hiểm', p: 'Thông tin khai báo để nhận quyền lợi bảo hiểm là dữ liệu nhạy cảm: chỉ nhân sự xử lý hồ sơ được truy cập, không dùng cho quảng cáo và không gửi sang nền tảng quảng cáo.' },
      { icon: 'user-cog', h: 'Quyền của bạn', p: 'Bạn có thể yêu cầu xem, chỉnh sửa hoặc xoá dữ liệu cá nhân bằng cách liên hệ Việt Cam. Yêu cầu được xử lý trong 7 ngày làm việc.' },
      { icon: 'bar-chart-3', h: 'Thống kê truy cập', p: 'Website dùng Google Analytics và Google Tag Manager (Google LLC) để thống kê lượt truy cập và hành vi mua hàng ẩn danh: trang đã xem, sản phẩm đã xem, thêm vào giỏ, đơn hàng hoàn tất (mã đơn, giá trị). Việt Cam không gửi họ tên, số điện thoại, email hay địa chỉ của bạn cho Google. Bạn có thể chặn bằng trình chặn quảng cáo hoặc tiện ích Google Analytics Opt-out mà không ảnh hưởng đến việc mua hàng.' },
      { icon: 'credit-card', h: 'Thanh toán', p: 'Việt Cam không lưu số thẻ. Mọi giao dịch qua cổng thanh toán được xử lý bởi đơn vị đạt chuẩn PCI DSS và xác thực 3D Secure khi cổng được kích hoạt.' },
    ],
  },

  'dieu-khoan': {
    title: 'Điều khoản sử dụng',
    nav: 'Điều khoản',
    seoTitle: 'Điều khoản sử dụng website | Việt Cam',
    description: 'Điều khoản sử dụng website Việt Cam: tài khoản, giá và thông tin sản phẩm, chương trình quyền lợi bảo hiểm, chương trình affiliate/KOC và nội dung đánh giá.',
    kicker: 'Pháp lý',
    lead: 'Khi sử dụng website Việt Cam, bạn đồng ý với các điều khoản dưới đây.',
    image: '/images/hero-1.jpg',
    imageAlt: 'Cánh đồng lúa',
    sections: [
      { h: 'Tài khoản', p: 'Bạn chịu trách nhiệm bảo mật thông tin đăng nhập. Mọi hoạt động phát sinh từ tài khoản của bạn được coi là do bạn thực hiện. Việt Cam có quyền tạm khoá tài khoản có dấu hiệu gian lận.' },
      { h: 'Giá và thông tin sản phẩm', p: 'Giá niêm yết bằng VND theo từng quy cách đóng gói, đã gồm VAT. Trong trường hợp sai giá nghiêm trọng do lỗi hệ thống, Việt Cam sẽ liên hệ trước khi xử lý và bạn có quyền huỷ đơn.' },
      { h: 'Chương trình quyền lợi bảo hiểm', p: 'Quyền lợi chỉ áp dụng cho đơn hàng đủ điều kiện theo thể lệ đang hiệu lực, trong hạn mức chương trình. Việt Cam có quyền từ chối các đơn có dấu hiệu trục lợi (đặt trùng, không nhận hàng, huỷ hàng loạt) và sẽ công bố thể lệ đầy đủ trước khi chương trình chạy chính thức.' },
      { h: 'Chương trình Affiliate / KOC', p: 'Không spam, không tự đặt đơn qua link của chính mình, không dùng thủ đoạn làm sai lệch lượt click. Hoa hồng không áp dụng cho đơn huỷ, hoàn tiền hoặc đơn có dấu hiệu gian lận. Việt Cam có quyền điều chỉnh tỷ lệ hoa hồng và sẽ thông báo trước 15 ngày.' },
      { h: 'Nội dung đánh giá', p: 'Đánh giá phải phản ánh trải nghiệm thật. Việt Cam có quyền xoá đánh giá chứa nội dung xúc phạm, quảng cáo hoặc sai sự thật.' },
    ],
  },

  'lien-he': {
    title: 'Liên hệ Việt Cam',
    nav: 'Liên hệ',
    seoTitle: 'Liên hệ Việt Cam — Hotline ' + BRAND.hotline + ', địa chỉ văn phòng',
    description: 'Liên hệ Việt Cam: hotline ' + BRAND.hotline + ' (' + BRAND.workHours + '), email ' + BRAND.email + '. Văn phòng đại diện tại 34 Bạch Đằng 2, Tân Sơn Hòa, TP.HCM — bản đồ chỉ đường.',
    kicker: 'Liên hệ',
    lead: 'Hỗ trợ về đơn hàng, đổi trả, chương trình quyền lợi và hợp tác — Việt Cam phản hồi trong giờ làm việc.',
    image: '/images/hero-2.jpg',
    imageAlt: 'Cánh đồng lúa',
    channels: [
      { icon: 'phone', label: 'Hotline', value: BRAND.hotline, href: 'tel:' + tel, note: BRAND.workHours },
      { icon: 'mail', label: 'Email', value: BRAND.email, href: 'mailto:' + BRAND.email, note: 'Đơn hàng, đổi trả, KOC/affiliate, hoá đơn VAT' },
    ],
    places: [
      { label: BRAND.officeLabel, address: BRAND.address, mapQuery: 'Số 34 Bạch Đằng 2, Tân Sơn Hòa, Thành phố Hồ Chí Minh' },
      { label: BRAND.companyLabel, address: BRAND.companyAddress, mapQuery: 'Số 69 đường số 1, KDC City Land, Hạnh Thông, Thành phố Hồ Chí Minh', extra: 'Mã số thuế: ' + BRAND.taxId },
    ],
  },
};

/** Đường dẫn ảnh một trang giấy tờ (đã xuất sẵn trong public/images/chung-nhan). */
export function certImage(page, thumb) {
  return '/images/chung-nhan/' + page + (thumb ? '-thumb' : '') + '.jpg';
}

/** Ngày ISO → dd/mm/yyyy. */
export function viDate(iso) {
  const [y, m, d] = String(iso).split('-');
  return d + '/' + m + '/' + y;
}

/** Câu hỏi thường gặp dạng phẳng — dùng cho dữ liệu có cấu trúc FAQPage. */
export function faqItems() {
  return INFO_PAGES['tro-giup'].groups.flatMap((g) => g.items);
}

export function mapEmbedUrl(query) {
  return 'https://www.google.com/maps?q=' + encodeURIComponent(query) + '&hl=vi&z=16&output=embed';
}
export function mapDirectionsUrl(query) {
  return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(query);
}
