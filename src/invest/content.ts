// Nội dung cố định của website đầu tư. Chỉ ghi điều đã có giấy tờ hoặc đã công khai trên web gạo (constants/info-content.js).
const IMG = '/images/dau-tu/';

/** Menu chính: [đường dẫn, tên, biểu tượng, nhóm bên phải]. */
export const MENU: [string, string, string, boolean?][] = [
  ['/', 'Trang chủ', ''], ['/du-an', 'Dự án', 'building-2'], ['/linh-vuc', 'Lĩnh vực', 'layout-grid'], ['/hop-tac', 'Hợp tác đầu tư', 'handshake'],
  ['/doi-tac', 'Đối tác', 'users'], ['/giay-to', 'Giấy tờ pháp lý', 'file-check'], ['/tin-tuc', 'Tin tức', 'newspaper', true], ['/gioi-thieu', 'Giới thiệu', 'info', true],
];

export const PHOTOS = {
  hero: IMG + 'tphcm.jpg', lua: IMG + 'lua.jpg', gao: IMG + 'hat-gao.jpg', cang: IMG + 'cang.jpg', tau: IMG + 'tau-hang.jpg',
  congTruong: IMG + 'cong-truong.jpg', thiCong: IMG + 'thi-cong.jpg', banVe: IMG + 'ban-ve.jpg', kho: IMG + 'kho.jpg', dong: '/images/hero-1.jpg', bong: '/images/hero-3.jpg',
};

export interface Field { slug: string; title: string; short: string; photo: string; categories: string[] }
export const FIELDS: Field[] = [
  { slug: 'nong-nghiep', title: 'Nông nghiệp', short: 'Vùng nguyên liệu, chế biến và thương hiệu gạo Việt Cam.', photo: PHOTOS.lua, categories: ['agri'] },
  { slug: 'cong-nghiep', title: 'Bất động sản, công nghiệp', short: 'Phát triển khu công nghiệp và nhà máy.', photo: PHOTOS.congTruong, categories: ['industrial', 'factory', 'realestate'] },
  { slug: 'thuong-mai', title: 'Thương mại, xuất nhập khẩu', short: 'Phân phối trong nước và xuất khẩu nông sản.', photo: PHOTOS.cang, categories: ['trade'] },
];

export const SLIDES: { photo: string; eyebrow: string; title: string; text: string; cta: [string, string][] }[] = [
  { photo: PHOTOS.lua, eyebrow: 'Nông nghiệp', title: 'Chuỗi lúa gạo từ ruộng đến thị trường', text: 'Vùng nguyên liệu, nhà máy Công Thành Út Hạnh và thương hiệu gạo Việt Cam đang vận hành.', cta: [['/linh-vuc/nong-nghiep', 'Xem chuỗi lúa gạo'], ['/giay-to', 'Kết quả kiểm nghiệm']] },
  { photo: PHOTOS.congTruong, eyebrow: 'Bất động sản, công nghiệp', title: 'Hạ tầng cho sản xuất và chế biến', text: 'Khu công nghiệp và nhà máy gắn với nhu cầu chế biến, lưu kho và xuất hàng.', cta: [['/linh-vuc/cong-nghiep', 'Tìm hiểu lĩnh vực'], ['/lien-he', 'Nhận thông tin dự án']] },
];

export const FACTS: [string, string, string][] = [
  ['building-2', 'Thành lập 2011', 'Mã số thuế 0311243171'],
  ['factory', 'Nhà máy từ 2004', 'Đối tác Công Thành Út Hạnh'],
  ['layout-grid', '3 lĩnh vực', 'Nông nghiệp, công nghiệp, thương mại'],
];

export const STORY = [
  'Việt Cam phát triển hệ sinh thái sản xuất, kinh doanh và phân phối gạo chất lượng cao, kết nối vùng nguyên liệu, nhà máy, đối tác bảo hiểm và người tiêu dùng.',
  'Từ nền tảng đó, Việt Cam mở rộng sang bất động sản công nghiệp và thương mại xuất nhập khẩu, cùng các đối tác và nhà đầu tư dài hạn.',
];
export const VISION = 'Trở thành thương hiệu gạo Việt Nam phát triển theo mô hình hệ sinh thái liên kết sản xuất, thương mại, công nghệ và bảo hiểm.';
export const MISSION = 'Mang đến những sản phẩm gạo chất lượng, nguồn gốc minh bạch và các giá trị thiết thực cho người tiêu dùng.';
export const VALUES = ['Chất lượng', 'Minh bạch', 'Uy tín', 'Liên kết', 'Phát triển bền vững'];

export const TIMELINE: [string, string][] = [
  ['2011', 'Công ty Cổ phần Xuất nhập khẩu Đầu tư Thương mại Dịch vụ Việt Cam đăng ký lần đầu ngày 14/10/2011.'],
  ['2024', 'Được cấp giấy chứng nhận đủ điều kiện buôn bán phân bón số 88-24/GCN-BBP.'],
  ['2025', 'Nhà máy đối tác Công Thành Út Hạnh được cấp giấy chứng nhận đủ điều kiện an toàn thực phẩm, hiệu lực đến 19/05/2028.'],
  ['2026', 'Được Bảo Minh Bến Nghé (30/11) và Mitsubishi Ô tô Trường Chinh (04/12) xác nhận là đối tác chiến lược.'],
];

export const REASONS: [string, string, string, string, string][] = [
  ['badge-check', 'Pháp nhân kiểm tra được', 'Mã số thuế, người đại diện, nơi cấp và trụ sở đều ghi rõ để bạn tự tra cứu.', '/gioi-thieu', 'Thông tin pháp nhân'],
  ['file-check', 'Giấy tờ đăng nguyên bản scan', 'Giấy phép, xác nhận của đối tác và kết quả kiểm nghiệm đều xem được trên website.', '/giay-to', 'Xem giấy tờ'],
  ['wheat', 'Đã có chuỗi đang chạy', 'Chuỗi lúa gạo Việt Cam đang vận hành cùng nhà máy Công Thành Út Hạnh.', '/linh-vuc/nong-nghiep', 'Xem chuỗi lúa gạo'],
  ['file-signature', 'Thoả thuận bằng hợp đồng', 'Số vốn, quyền và nghĩa vụ chỉ xác lập trong hợp đồng ký trực tiếp với Việt Cam.', '/hop-tac', 'Quy trình hợp tác'],
];

export const CHAIN: [string, string][] = [
  ['Vùng nguyên liệu', 'Liên kết với tổ hợp tác và hộ nông dân trồng lúa.'],
  ['Thu mua', 'Mua lúa theo kế hoạch và tiêu chuẩn đã thống nhất.'],
  ['Sấy, xay xát', 'Làm sạch, xay xát, đánh bóng và phân loại tại nhà máy.'],
  ['Đóng gói', 'Đóng túi, bảo quản, lấy mẫu kiểm nghiệm khi cần.'],
  ['Tiêu thụ', 'Bán trong nước và xuất khẩu.'],
];
export const ROLES: [string, string[]][] = [
  ['Việt Cam', ['Tổ chức vùng nguyên liệu lúa qua tổ hợp tác và hộ nông dân liên kết.', 'Thu mua lúa theo kế hoạch, cung cấp hồ sơ nguồn gốc nguyên liệu.', 'Phát triển thương hiệu, thị trường và hệ thống phân phối.', 'Chăm sóc khách hàng và phát triển các chương trình bảo hiểm.']],
  ['Công Thành Út Hạnh', ['Tiếp nhận, sấy, làm sạch, xay xát, đánh bóng và phân loại gạo.', 'Đóng gói, bảo quản và giao hàng theo kế hoạch.', 'Phối hợp kiểm soát chất lượng, lấy mẫu kiểm nghiệm.', 'Tiêu thụ trong nước và xuất khẩu.']],
];
/** Tên, tỉ lệ tấm, độ ẩm, chiều dài hạt: theo công bố của Công Thành Út Hạnh. */
export const RICE: string[][] = [
  ['Gạo ST25', '5%', '≤ 14,0%', '≥ 7,0 mm'], ['Gạo ST24', '5%', '≤ 14,0%', '≥ 7,0 mm'], ['Gạo Đài Thơm 8', '5%', '≤ 14,0%', '—'], ['Gạo thơm KDM', '5%', '≤ 14,0%', '—'],
  ['Gạo trắng 5451', '5%', '≤ 14,0%', '—'], ['Gạo Japonica', '5%', '≤ 14,0%', '4,5 mm'], ['Gạo lứt Jasmine', '5%', '≤ 14,5%', '≥ 6,8 mm'], ['Gạo nếp', '5%', '≤ 13,5%', '≥ 6,2 mm'],
  ['Gạo nếp KK10', '5%', '≤ 13,5%', '—'], ['Tấm thơm', '100% tấm', '≤ 14,0%', '—'],
];

export const PHASE_TEXT: [string, string][] = [
  ['Đang chuẩn bị', 'Hoàn thiện pháp lý, khảo sát và phương án trước khi triển khai.'],
  ['Đang triển khai', 'Đã bắt đầu thực hiện. Trang dự án có tiến độ và các mốc.'],
  ['Đang vận hành', 'Đã đi vào hoạt động.'],
  ['Đã hoàn thành', 'Đã kết thúc, giữ lại trên website để tham khảo.'],
];

export const STEPS: [string, string][] = [
  ['Để lại thông tin', 'Cho chúng tôi biết bạn là ai và quan tâm dự án nào.'],
  ['Trao đổi với Việt Cam', 'Người phụ trách gọi lại, giải thích dự án và trả lời câu hỏi của bạn.'],
  ['Xem hồ sơ, khảo sát', 'Bạn xem tài liệu dự án theo thoả thuận và đi thực tế nếu cần.'],
  ['Thống nhất hợp đồng', 'Hình thức, số vốn, quyền và nghĩa vụ chỉ xác lập bằng hợp đồng ký với Việt Cam.'],
];
export const FAQ: [string, string][] = [
  ['Tôi có thể chuyển tiền đầu tư qua website không?', 'Không. Website chỉ giới thiệu dự án và nhận thông tin liên hệ. Nếu có ai yêu cầu bạn chuyển tiền qua website này, hãy gọi ngay cho Việt Cam để kiểm tra.'],
  ['Việt Cam có cam kết lợi nhuận không?', 'Website không đưa ra cam kết lợi nhuận. Phương án tài chính của từng dự án được trao đổi trực tiếp và ghi trong hợp đồng.'],
  ['Cá nhân có hợp tác được không?', 'Cá nhân, doanh nghiệp, quỹ đầu tư và ngân hàng đều có thể để lại thông tin. Điều kiện tham gia tuỳ từng dự án.'],
  ['Tôi xem hồ sơ chi tiết của dự án bằng cách nào?', 'Phần được phép công bố đã có trên trang dự án. Các tài liệu khác được cung cấp theo thoả thuận sau khi hai bên trao đổi.'],
  ['Tôi kiểm tra thông tin công ty ở đâu?', 'Mã số thuế và thông tin đăng ký có ở trang Giới thiệu. Bạn có thể đối chiếu trên Cổng thông tin quốc gia về đăng ký doanh nghiệp.'],
];
