// Nội dung các trang thông tin (URL gọn ở INFO_PATHS) — MỘT nguồn dùng chung cho:
//   - giao diện (src/app/info/page.tsx — mỗi trang một bố cục riêng)
//   - máy chủ (server/seo.js — tiêu đề, mô tả, H1, nội dung dựng sẵn, dữ liệu có cấu trúc cho Google)
// File JS thuần (không TypeScript) để server đọc trực tiếp. Thông tin doanh nghiệp lấy từ brand-data.js.
//
// Chỉ ghi các cam kết đã có trong chính sách hiện hành. Thêm cam kết mới (thời gian phản hồi, hạn mức…)
// cần chủ doanh nghiệp xác nhận trước.

import { MIC_ENABLED } from '../lib/insurance-rule.js';
import { BRAND_DATA as BRAND } from '../lib/brand-data.js';
import { POLICY_PAGES, PRIVACY_DETAILS } from './policy-content.js';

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
  'thanh-toan': '/chinh-sach-thanh-toan',
  've-gia': '/chinh-sach-ve-gia',
  'khieu-nai': '/giai-quyet-khieu-nai',
  'dieu-kien-cung-cap': '/dieu-kien-cung-cap-hang-hoa',
  'quyen-nghia-vu': '/quyen-va-nghia-vu-cac-ben',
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

export const INFO_PAGE_ORDER = ['ve-chung-toi', 'chung-nhan', 'chuong-trinh-bao-hiem', 'tro-giup', 'van-chuyen', 'doi-tra', 'bao-mat', 'thanh-toan', 've-gia', 'khieu-nai', 'dieu-kien-cung-cap', 'quyen-nghia-vu', 'dieu-khoan', 'lien-he'];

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
    seoTitle: 'Giới thiệu Việt Cam — Hệ sinh thái gạo chất lượng và an tâm',
    description: 'Việt Cam phát triển hệ sinh thái gạo chất lượng cao: vùng nguyên liệu, nhà máy sản xuất, kiểm soát chất lượng, phân phối và 5 lớp bảo vệ bằng bảo hiểm — từ vùng trồng đến người tiêu dùng.',
    kicker: 'Việt Cam · Gạo ngon mỗi nhà',
    lead: 'Chất lượng trong từng hạt gạo – An tâm trong mỗi bữa cơm. Việt Cam kết nối vùng trồng, nhà máy, đối tác bảo hiểm và người tiêu dùng trong một chuỗi giá trị minh bạch.',
    image: '/images/hero-1.jpg',
    imageAlt: 'Cánh đồng lúa chín vàng',
    legalName: 'Công ty Cổ phần Xuất nhập khẩu Đầu tư Thương mại Dịch vụ Việt Cam',
    storyTitle: 'Xây dựng hệ sinh thái gạo chất lượng và an tâm',
    story: [
      'Việt Cam định hướng phát triển hệ sinh thái sản xuất, kinh doanh và phân phối gạo chất lượng cao, kết nối vùng nguyên liệu, nhà máy sản xuất, đối tác bảo hiểm và người tiêu dùng.',
      'Chúng tôi không chỉ chú trọng chất lượng hạt gạo mà còn hướng đến xây dựng chuỗi giá trị minh bạch, truy xuất nguồn gốc và các chương trình bảo hiểm nhằm gia tăng quyền lợi cho khách hàng.',
    ],
    ecosystem: {
      title: 'Hệ sinh thái Việt Cam',
      intro: 'Việt Cam phát triển mô hình liên kết gồm:',
      steps: [
        { icon: 'sprout', title: 'Vùng trồng', text: 'Vùng trồng và nguồn nguyên liệu.' },
        { icon: 'sack', title: 'Nhà máy', text: 'Nhà máy sản xuất, chế biến và đóng gói.' },
        { icon: 'ear', title: 'Kiểm soát chất lượng', text: 'Hệ thống kiểm soát chất lượng hàng hóa.' },
        { icon: 'truck', title: 'Thương mại & phân phối', text: 'Hệ thống thương mại và phân phối.' },
        { icon: 'shield', title: 'Bảo hiểm', text: 'Các chương trình bảo hiểm dành cho doanh nghiệp, đối tác và người tiêu dùng.' },
      ],
      goal: 'Mục tiêu là xây dựng chuỗi cung ứng gạo có trách nhiệm, minh bạch và phát triển bền vững.',
    },
    layers: {
      title: '5 lớp bảo vệ — từ vùng trồng đến người tiêu dùng',
      items: [
        { icon: 'sprout', title: 'Bảo hiểm vùng trồng', text: 'Hướng đến bảo vệ hoạt động sản xuất nông nghiệp, vùng nguyên liệu và người tham gia chuỗi liên kết theo phạm vi bảo hiểm được cấp.' },
        { icon: 'sack', title: 'Bảo hiểm nhà máy sản xuất', text: 'Hướng đến bảo vệ nhà xưởng, máy móc, thiết bị và tài sản phục vụ hoạt động sản xuất theo hợp đồng bảo hiểm.' },
        { icon: 'ear', title: 'Bảo hiểm chất lượng hàng hóa', text: 'Việt Cam hướng đến các giải pháp bảo hiểm hàng hóa và trách nhiệm liên quan đến sản phẩm, nhằm tăng cường bảo vệ quyền lợi trong chuỗi cung ứng theo điều kiện bảo hiểm.' },
        { icon: 'shield', title: 'Bảo hiểm An tâm', text: 'Phát triển các chương trình bảo hiểm dành cho khách hàng và đối tác, góp phần gia tăng giá trị khi lựa chọn sản phẩm Việt Cam.', href: '/bao-hiem' },
        { icon: 'home', title: 'Bảo hiểm sức khỏe người tiêu dùng', text: 'Kết hợp các chương trình bảo hiểm sức khỏe dành cho khách hàng tham gia chương trình mua gạo Việt Cam.', href: '/bao-hiem' },
      ],
      note: 'Thông tin quyền lợi, thời hạn và điều kiện tham gia được công bố theo từng chương trình bảo hiểm cụ thể.',
    },
    partner: {
      title: 'Đối tác sản xuất Công Thành Út Hạnh',
      badge: 'Việt Cam × Công Thành Út Hạnh',
      intro: 'Việt Cam hợp tác cùng Công ty TNHH MTV Công Thành Út Hạnh xây dựng chuỗi sản xuất – kinh doanh lúa gạo: vùng nguyên liệu, hợp tác xã → thu mua lúa → sấy, xay xát, chế biến → đóng gói → tiêu thụ trong nước và xuất khẩu. Công Thành Út Hạnh là đơn vị đóng gói được ghi trên bao bì gạo Việt Cam.',
      facts: [
        { label: 'Đơn vị đóng gói trên bao bì', value: 'Công ty TNHH MTV Công Thành Út Hạnh' },
        { label: 'Mã số doanh nghiệp', value: '1100629925' },
        { label: 'Nhà máy', value: 'Số 919 Quốc lộ 1, khu phố Thủ Tửu 2, phường Khánh Hậu, tỉnh Tây Ninh (trước sắp xếp địa giới: phường Tân Khánh, TP. Tân An, tỉnh Long An)' },
        { label: 'An toàn thực phẩm', value: 'Giấy chứng nhận cơ sở đủ điều kiện an toàn thực phẩm số 76/2025/NNPTNT-LAN cho hoạt động xay xát và sản xuất lúa gạo, hiệu lực đến 19/05/2028', href: '/chung-nhan#nha-may-san-xuat', cta: 'Xem giấy chứng nhận' },
        { label: 'Hoạt động từ', value: 'Năm 2004 (theo giới thiệu của Công Thành Út Hạnh)', href: 'https://congthanhuthanh.com/', cta: 'congthanhuthanh.com' },
      ],
      sides: [
        { name: 'Vai trò của Việt Cam', items: ['Tổ chức vùng nguyên liệu lúa qua hợp tác xã, tổ hợp tác và hộ nông dân liên kết.', 'Thu mua lúa theo kế hoạch, tiêu chuẩn đã thống nhất và cung cấp hồ sơ nguồn gốc nguyên liệu.', 'Phát triển thương hiệu gạo Việt Cam, thị trường và hệ thống phân phối.', 'Kinh doanh, chăm sóc khách hàng và phát triển các chương trình bảo hiểm, quyền lợi người tiêu dùng.'] },
        { name: 'Vai trò của Công Thành Út Hạnh', items: ['Tiếp nhận, sấy, làm sạch, xay xát, chế biến, đánh bóng và phân loại gạo tại nhà máy.', 'Đóng gói, bảo quản và giao hàng theo kế hoạch, đơn hàng đã thống nhất.', 'Phối hợp kiểm soát chất lượng, lấy mẫu kiểm nghiệm khi cần.', 'Tiêu thụ trong nước và xuất khẩu.'] },
      ],
      closing: 'Cùng hợp tác phát triển giá trị hạt gạo Việt Nam.',
    },
    productLines: {
      intro: 'Việt Cam phát triển các dòng gạo phục vụ gia đình, nhà hàng, đại lý, siêu thị và khách hàng doanh nghiệp.',
      lines: ['Gạo ST25', 'Gạo trắng', 'Gạo tím', 'Gạo Đài Thơm', 'Gạo Japonica', 'Gạo thơm KDM', 'Gạo nếp', 'Các dòng gạo theo nhu cầu thị trường'],
      packs: 'Quy cách bán lẻ: túi 5kg (riêng gạo tím than túi 2kg); bao 50kg và các quy cách thương mại khác cho đại lý, doanh nghiệp.',
      note: 'Mỗi sản phẩm được giới thiệu kèm hình ảnh, thông tin nguồn gốc, quy cách đóng gói và tiêu chuẩn chất lượng tương ứng.',
      factory: {
        title: 'Các dòng gạo sản xuất tại nhà máy Công Thành Út Hạnh',
        intro: 'Thông số tiêu chuẩn theo công bố trên website của Công Thành Út Hạnh. Gạo Việt Cam đang bán lẻ trên website xem tại mục sản phẩm phía trên.',
        source: 'https://congthanhuthanh.com/products/',
        rows: [
          ['Gạo ST25', '5%', '≤ 14,0%', '≥ 7,0 mm'],
          ['Gạo ST24', '5%', '≤ 14,0%', '≥ 7,0 mm'],
          ['Gạo thơm hạt dài DT8 (Đài Thơm 8)', '5%', '≤ 14,0%', '—'],
          ['Gạo thơm KDM (Kow Dak Mali)', '5%', '≤ 14,0%', '—'],
          ['Gạo trắng hạt dài 5451', '5%', '≤ 14,0%', '—'],
          ['Gạo Japonica', '5%', '≤ 14,0%', '4,5 mm'],
          ['Gạo lứt Jasmine', '5%', '≤ 14,5%', '≥ 6,8 mm'],
          ['Gạo nếp', '5%', '≤ 13,5%', '≥ 6,2 mm'],
          ['Gạo nếp', '10%', '≤ 14,0%', '5,8 mm'],
          ['Gạo nếp KK10 (giống Thái)', '5%', '≤ 13,5%', '—'],
          ['Tấm thơm', '100% tấm', '≤ 14,0%', '—'],
        ],
      },
    },
    trace: {
      title: 'Truy xuất nguồn gốc',
      status: 'Đang triển khai',
      intro: 'Việt Cam hướng đến ứng dụng công nghệ QR trong quản lý và truy xuất nguồn gốc sản phẩm. Khách hàng có thể tra cứu các thông tin được công bố:',
      fields: ['Tên sản phẩm', 'Giống lúa', 'Vùng nguyên liệu', 'Đơn vị sản xuất hoặc gia công', 'Ngày sản xuất', 'Hạn sử dụng', 'Thông tin lô hàng', 'Tiêu chuẩn chất lượng áp dụng'],
    },
    program: {
      title: 'Mua gạo Việt Cam – thêm quyền lợi an tâm',
      intro: 'Việt Cam triển khai các chương trình kết hợp sản phẩm gạo với quyền lợi bảo hiểm dành cho người tiêu dùng. Khách hàng được cung cấp thông tin rõ ràng về:',
      points: ['Điều kiện tham gia', 'Quyền lợi bảo hiểm', 'Thời hạn bảo hiểm', 'Cách đăng ký', 'Cách nhận giấy chứng nhận bảo hiểm', 'Đơn vị bảo hiểm và thông tin hỗ trợ'],
    },
    vision: 'Trở thành thương hiệu gạo Việt Nam phát triển theo mô hình hệ sinh thái liên kết sản xuất, thương mại, công nghệ và bảo hiểm.',
    mission: 'Mang đến những sản phẩm gạo chất lượng, nguồn gốc minh bạch và các giá trị thiết thực cho người tiêu dùng.',
    coreValues: ['Chất lượng', 'Minh bạch', 'Uy tín', 'Liên kết', 'Phát triển bền vững'],
    message: {
      title: 'Việt Cam – Gạo ngon mỗi nhà',
      lines: ['Chất lượng trong từng hạt gạo – An tâm trong mỗi bữa cơm.', 'Việt Cam – Kết nối chuỗi giá trị gạo Việt Nam.'],
    },
    values: [
      { icon: 'ear', title: 'Một người bán', text: 'Một hoá đơn, một chính sách đổi trả, một đầu mối hỗ trợ cho toàn bộ đơn hàng.' },
      { icon: 'truck', title: 'Giao toàn quốc', text: 'Giao tận nơi trên toàn quốc; phí và mức miễn phí xem tại Chính sách vận chuyển.' },
      { icon: 'home', title: 'Kiểm tra khi nhận', text: 'Xem túi gạo trước khi thanh toán; không đúng mô tả là đổi.' },
      { icon: 'shield', title: 'Kèm quyền lợi bảo hiểm', text: 'Mua từ 10kg (gạo tím than: từ 1 túi 2kg) được tặng bảo hiểm 01 tháng.' },
    ],
    koc: 'Việt Cam mở chương trình affiliate cho KOC, reviewer và cộng tác viên: hoa hồng 8% cho CTV và 12% cho KOC, kèm bảng theo dõi click, đơn hàng và thu nhập.',
  },

  'chung-nhan': {
    title: 'Giấy chứng nhận & đối tác',
    nav: 'Chứng nhận & đối tác',
    seoTitle: 'Giấy chứng nhận đối tác & kết quả kiểm nghiệm gạo | Việt Cam',
    description:
      'Giấy chứng nhận đủ điều kiện buôn bán phân bón, giấy đăng ký văn phòng đại diện Cần Thơ của Việt Cam, giấy chứng nhận đối tác chiến lược với Bảo Minh Bến Nghé, Bảo hiểm MIC Đông Sài Gòn, Mitsubishi Ô tô Trường Chinh, phiếu kết quả kiểm nghiệm gạo tại CASE-SMQ và giấy chứng nhận an toàn thực phẩm của nhà máy đóng gói Công Thành Út Hạnh.',
    kicker: 'Minh bạch',
    lead: 'Giấy tờ được đăng nguyên bản để bạn tự kiểm tra: giấy phép của Việt Cam, đối tác bảo hiểm, đối tác chiến lược, phiếu kết quả kiểm nghiệm gạo và nhà máy đóng gói.',
    image: '/images/hero-3.jpg',
    imageAlt: 'Bông lúa chín trĩu hạt',
    company: 'Công ty Cổ phần Xuất nhập khẩu Đầu tư Thương mại Dịch vụ Việt Cam',
    groups: [
      {
        id: 'giay-phep',
        title: 'Giấy phép của Việt Cam',
        intro: 'Giấy phép do cơ quan nhà nước cấp cho Công ty Cổ phần Xuất nhập khẩu Đầu tư Thương mại Dịch vụ Việt Cam.',
        docs: [
          {
            id: 'viet-cam-buon-ban-phan-bon',
            kind: 'Giấy chứng nhận đủ điều kiện buôn bán phân bón',
            title: 'Công ty CP XNK Đầu tư TM DV Việt Cam',
            issuer: 'Sở Nông nghiệp và Phát triển nông thôn TP. Hồ Chí Minh (Chi cục Trồng trọt và Bảo vệ thực vật) · Số 88-24/GCN-BBP',
            date: '2024-05-03',
            summary: 'Chứng nhận Việt Cam đủ điều kiện buôn bán phân bón. Mã số doanh nghiệp 0311243171. Thông tin cá nhân của người đại diện đã được che.',
            pages: ['vietcam-phanbon-1'],
          },
          {
            id: 'van-phong-dai-dien-can-tho',
            kind: 'Giấy chứng nhận đăng ký hoạt động văn phòng đại diện',
            title: 'Văn phòng đại diện Việt Cam tại Cần Thơ',
            issuer: 'Phòng Đăng ký kinh doanh, Sở Tài chính thành phố Cần Thơ · Mã số ' + BRAND.canThoCode,
            date: '2026-12-28',
            summary: 'Đăng ký lần đầu ngày 28/12/2026. Địa chỉ: ' + BRAND.canThoAddress + '. Thông tin cá nhân của người đứng đầu đã được che.',
            pages: ['vietcam-vpdd-cantho-1'],
          },
        ],
      },
      {
        id: 'doi-tac',
        title: 'Đối tác chiến lược',
        intro: 'Việt Cam được các đơn vị dưới đây xác nhận là đối tác chiến lược. Bảo Minh Bến Nghé là đơn vị bảo hiểm của chương trình mua gạo nhận quyền lợi bảo hiểm.',
        docs: [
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
            id: 'mic-dong-sai-gon',
            kind: 'Giấy chứng nhận',
            title: 'Đối tác chiến lược — Bảo hiểm MIC Đông Sài Gòn',
            issuer: 'Công ty Bảo hiểm MIC Đông Sài Gòn (Tổng Công ty Cổ phần Bảo hiểm Quân đội)',
            date: '2026-11-01',
            summary: 'Xác nhận Việt Cam là đối tác chiến lược, hợp tác triển khai các sản phẩm bảo hiểm của MIC Đông Sài Gòn: tài sản và cháy nổ bắt buộc, trách nhiệm sản phẩm, tai nạn và sức khỏe, du lịch, vận chuyển hàng hóa, nhà tư nhân, ung thư…',
            pages: ['mic-1'],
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
        id: 'kiem-nghiem-ut-hanh',
        title: 'Kết quả kiểm nghiệm gạo ST25 (Eurofins)',
        intro: 'Phiếu kết quả thử nghiệm sơ bộ do Công ty TNHH Eurofins Sắc Ký Hải Đăng (phòng thí nghiệm được công nhận ISO/IEC 17025:2017, VILAS 238) cấp cho Công ty TNHH MTV Công Thành Út Hạnh. Mẫu nhận ngày 02/01/2026, thử nghiệm từ 06/01/2026 đến 15/01/2026; 27 chỉ tiêu gồm dinh dưỡng, kim loại nặng, độc tố nấm mốc, côn trùng, dư lượng thuốc bảo vệ thực vật và cảm quan.',
        docs: [
          {
            id: 'kiem-nghiem-ut-hanh-st25-lua-tom',
            kind: 'Kết quả thử nghiệm sơ bộ',
            title: 'Gạo ST25 Lúa Tôm',
            issuer: 'Eurofins Sắc Ký Hải Đăng · Mã mẫu 743-2026-00000353 · AR-26-VD-011462-01-VI',
            date: '2026-01-15',
            summary: 'Không phát hiện cadimi, chì, aflatoxin, ochratoxin A, côn trùng; không phát hiện thuốc BVTV họ clo hữu cơ, lân hữu cơ, cúc, carbamate; azoxystrobin và imidacloprid ở mức vết (<0,01 mg/kg). Arsen 0,06 mg/kg. Gạo hạt dài, nguyên hạt, màu trắng, mùi vị đặc trưng.',
            pages: ['kiemnghiem-uthanh-luatom-1', 'kiemnghiem-uthanh-luatom-2', 'kiemnghiem-uthanh-luatom-3'],
          },
          {
            id: 'kiem-nghiem-ut-hanh-st25-dak-lak',
            kind: 'Kết quả thử nghiệm sơ bộ',
            title: 'Gạo ST25 Dak Lak',
            issuer: 'Eurofins Sắc Ký Hải Đăng · Mã mẫu 743-2026-00000354 · AR-26-VD-011463-01-VI',
            date: '2026-01-15',
            summary: 'Không phát hiện cadimi, chì, aflatoxin, ochratoxin A, natri, côn trùng; không phát hiện thuốc BVTV họ clo hữu cơ, cúc, carbamate; pirimiphos-methyl, isoprothiolane và tricyclazole ở mức vết (<0,01 mg/kg). Arsen 0,14 mg/kg. Gạo hạt dài, nguyên hạt, màu trắng, mùi vị đặc trưng.',
            pages: ['kiemnghiem-uthanh-daklak-1', 'kiemnghiem-uthanh-daklak-2', 'kiemnghiem-uthanh-daklak-3'],
          },
        ],
      },
      {
        id: 'nha-may-san-xuat',
        title: 'Nhà máy sản xuất, đóng gói',
        intro: 'Gạo Việt Cam được xay xát, chế biến và đóng gói tại nhà máy của Công ty TNHH MTV Công Thành Út Hạnh — đơn vị đóng gói ghi trên bao bì. Nhà máy được cấp giấy chứng nhận cơ sở đủ điều kiện an toàn thực phẩm cho hoạt động xay xát và sản xuất lúa gạo.',
        docs: [
          {
            id: 'ut-hanh-attp',
            kind: 'Giấy chứng nhận cơ sở đủ điều kiện an toàn thực phẩm',
            title: 'Công ty TNHH MTV Công Thành Út Hạnh',
            issuer: 'Chi cục Nông nghiệp và Phát triển nông thôn tỉnh Long An · Số 76/2025/NNPTNT-LAN',
            date: '2025-05-20',
            summary: 'Cơ sở đủ điều kiện an toàn thực phẩm để sản xuất, kinh doanh sản phẩm: xay xát và sản xuất lúa gạo. Mã số doanh nghiệp 1100629925. Hiệu lực đến ngày 19/05/2028.',
            pages: ['uthanh-attp-1'],
          },
        ],
      },
    ],
  },

  'chuong-trinh-bao-hiem': {
    title: 'Chương trình quyền lợi bảo hiểm',
    nav: 'Quyền lợi bảo hiểm',
    seoTitle: 'Mua gạo nhận quyền lợi bảo hiểm 01 tháng — Thể lệ | Việt Cam',
    description: 'Mua từ 10kg gạo Việt Cam (gạo tím than: từ 1 túi 2kg) nhận 01 suất bảo hiểm 01 tháng' + (MIC_ENABLED ? ', chọn Bảo Minh hoặc MIC An Tâm' : ' Bảo Minh') + '. Xem quyền lợi, điều kiện.',
    kicker: 'Mua gạo – nhận quyền lợi',
    lead: 'Mua gạo chất lượng — nhận thêm quyền lợi bảo vệ bản thân và gia đình. Chương trình của Việt Cam dành cho khách mua gạo đủ điều kiện.',
    image: '/images/hero-3.jpg',
    imageAlt: 'Bông lúa chín trĩu hạt',
    plans: [
      { name: 'Bảo hiểm Bảo Minh', amount: '80 triệu đồng', note: 'Số tiền bảo hiểm' },
      ...(MIC_ENABLED ? [{ name: 'Bảo hiểm MIC An Tâm', amount: '30 triệu đồng', note: 'Số tiền bảo hiểm' }] : []),
    ],
    planNote: 'Gạo tím than: mỗi túi 2kg = 01 suất. Các loại gạo khác: cứ đủ 10kg (2 túi 5kg) = 01 suất. ' + (MIC_ENABLED ? 'Mỗi suất chọn 01 trong 02 bảo hiểm, thời hạn 01 tháng.' : 'Mỗi suất có thời hạn 01 tháng.'),
    steps: [
      { title: 'Mua gạo đủ điều kiện', text: 'Từ 10kg (2 túi 5kg, trộn loại được); riêng gạo tím than mỗi túi 2kg là một suất.' },
      { title: 'Đơn hàng được xác nhận', text: 'Hệ thống ghi nhận số suất tương ứng cho đơn hàng.' },
      { title: 'Đăng ký người được bảo hiểm', text: 'Thời hạn 01 tháng tính từ khi đăng ký xong và đơn đã được xác nhận. Hồ sơ có hiệu lực sau khi được đơn vị bảo hiểm chấp thuận.' },
    ],
    sections: [
      { h: 'Hạn mức chương trình', p: 'Tổng hạn mức dự kiến 100.000 suất. Mỗi suất dành cho một người được bảo hiểm. Chương trình kết thúc khi hết hạn mức hoặc hết thời gian công bố.' },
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
          ['Tôi muốn xuất hoá đơn VAT?', 'Ở trang thanh toán, tích "Tôi cần xuất hoá đơn" rồi điền tên, mã số thuế, địa chỉ và email. Đã đặt đơn rồi thì mở đơn trong "Đơn hàng của tôi" và bấm "Yêu cầu xuất hoá đơn" trước khi đơn giao xong. Giá trên web đã gồm thuế GTGT nên bạn không phải trả thêm.'],
          ['Cách huỷ đơn hàng?', 'Mở đơn trong "Đơn hàng của tôi" và bấm "Huỷ đơn" khi đơn còn "Chờ xác nhận" và chưa thanh toán; huỷ xong bạn có thể bấm "Đặt lại". Đơn đã thanh toán nhưng chưa giao, bấm "Yêu cầu huỷ và hoàn tiền" và nhập tài khoản nhận tiền; Việt Cam duyệt xong sẽ chuyển tiền trong 3–5 ngày làm việc. Đơn trả tiền khi nhận hàng đã được xác nhận, hoặc đơn đang giao, vui lòng gọi hotline. Đơn đã hoàn thành không huỷ được; nếu gạo bị lỗi hoặc giao sai, xem trang Đổi trả & hoàn tiền.'],
        ],
      },
      {
        name: 'Giao hàng & nhận hàng',
        items: [
          ['Thời gian giao hàng bao lâu?', 'Giao tiêu chuẩn toàn quốc: 2–4 ngày. Giao nhanh nội thành Hà Nội và TP. Hồ Chí Minh: trong vòng 24 giờ khi đơn hàng đáp ứng điều kiện giao nhanh. Thời gian thực tế phụ thuộc vào địa chỉ nhận, thời điểm xác nhận và hoạt động của đơn vị vận chuyển.'],
          ['Tôi có được kiểm tra hàng trước khi thanh toán?', 'Có. Với đơn COD, bạn được kiểm tra tình trạng túi và khối lượng trước khi trả tiền. Nếu không đúng mô tả, bạn có quyền từ chối nhận hàng.'],
        ],
      },
      {
        name: 'Sản phẩm & quyền lợi',
        items: [
          ['Gạo mua về bảo quản thế nào?', 'Để túi gạo nơi khô ráo, thoáng mát, tránh ánh nắng trực tiếp và đậy kín sau khi mở túi. Với gia đình dùng ít, nên chọn túi 2kg hoặc 5kg thay vì bao lớn.'],
          ['Mua gạo có được nhận quyền lợi bảo hiểm không?', 'Có. Cứ mua đủ 10kg gạo Việt Cam (2 túi 5kg, trộn loại được) bạn được tặng 01 suất bảo hiểm trong 01 tháng; riêng gạo tím than, mỗi túi 2kg là 01 suất. ' + (MIC_ENABLED ? 'Khi đăng ký, bạn chọn Bảo Minh (quyền lợi đến 80 triệu đồng) hoặc MIC An Tâm (đến 30 triệu đồng).' : 'Bảo hiểm do Bảo Minh cung cấp, quyền lợi đến 80 triệu đồng.')],
        ],
      },
    ],
  },

  'van-chuyen': {
    title: 'Chính sách vận chuyển',
    nav: 'Vận chuyển',
    seoTitle: 'Chính sách vận chuyển — Giao gạo toàn quốc | Việt Cam',
    description: 'Việt Cam giao gạo toàn quốc: giao tiêu chuẩn và giao nhanh nội thành, có mức miễn phí vận chuyển. Theo dõi đơn theo từng bước, hỗ trợ khi thất lạc hư hỏng.',
    kicker: 'Giao hàng',
    lead: 'Việt Cam giao hàng toàn quốc thông qua đối tác vận chuyển, có theo dõi hành trình và chịu trách nhiệm khi hàng thất lạc, hư hỏng.',
    image: '/images/hero-2.jpg',
    imageAlt: 'Cánh đồng lúa chín',
    // Bảng phí lấy từ cấu hình Admin → Vận chuyển → Phí giao hàng (API /api/shipping), không ghi cứng ở đây.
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
    details: PRIVACY_DETAILS,
  },

  ...POLICY_PAGES,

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
    description: 'Liên hệ Việt Cam: hotline ' + BRAND.hotline + ' (' + BRAND.workHours + '), email ' + BRAND.email + '. Văn phòng đại diện tại 34 Bạch Đằng 2, Tân Sơn Hòa, TP.HCM và tại Cần Thơ — bản đồ chỉ đường.',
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
      { label: BRAND.canThoLabel, address: BRAND.canThoAddress, mapQuery: 'Đường Lê Hồng Phong, Thới An Đông, Cần Thơ', extra: 'Mã số văn phòng: ' + BRAND.canThoCode + '. Bản đồ chỉ tới đường Lê Hồng Phong, vui lòng gọi hotline trước khi đến.' },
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
