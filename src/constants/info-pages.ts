// Nội dung các trang thông tin — ngữ cảnh gạo Việt Cam.
//
// Thông tin doanh nghiệp (địa chỉ, hotline, email) luôn lấy từ BRAND trong src/lib/brand.ts —
// một nguồn duy nhất, để đổi thông tin chỉ cần sửa một chỗ.

import { BRAND } from '../lib/brand.ts';

export interface InfoSection {
  h: string;
  p: string;
}

export interface InfoPage {
  title: string;
  lead: string;
  sections: InfoSection[];
  bullets: string[];
}

export const INFO_PAGES: Record<string, InfoPage> = {
  've-chung-toi': {
    title: 'Giới thiệu Việt Cam',
    lead: 'Việt Cam là cửa hàng gạo trực tuyến do Việt Cam trực tiếp vận hành: tự chọn lô gạo, tự đóng túi và tự bán. Không có shop thứ ba — mọi đơn hàng đều do một bên chịu trách nhiệm.',
    sections: [
      { h: 'Chúng tôi bán gì?', p: 'Gạo đặc sản (ST25, Nàng Hương, Tài Nguyên), gạo thơm dùng hàng ngày, gạo lứt, gạo mầm, gạo nếp, combo tiết kiệm và các bộ quà tặng gạo. Mỗi sản phẩm ghi rõ quy cách đóng gói và giá theo từng túi.' },
      { h: 'Vì sao chọn mua tại Việt Cam?', p: 'Bạn mua trực tiếp từ người bán duy nhất: một hoá đơn, một chính sách đổi trả, một đầu mối hỗ trợ cho toàn bộ đơn hàng. Gạo được đóng túi kín, có mã lô để đối chiếu khi cần hỗ trợ.' },
      { h: 'Trải nghiệm mua sắm quen thuộc', p: 'Vẫn đầy đủ tiện ích như mua trên sàn thương mại điện tử lớn: Flash Sale, mã giảm giá, miễn phí vận chuyển theo ngưỡng đơn, đánh giá sản phẩm và theo dõi đơn hàng theo từng bước.' },
      { h: 'Chương trình quyền lợi kèm theo', p: 'Khi mua gạo trên 5kg, khách hàng thuộc diện áp dụng được nhận quyền lợi bảo hiểm tai nạn theo thể lệ chương trình. Chi tiết điều kiện, hạn mức và cách nhận quyền lợi có tại trang "Chương trình quyền lợi bảo hiểm".' },
      { h: 'Chương trình KOC & Cộng tác viên', p: 'Việt Cam mở chương trình affiliate cho KOC, reviewer và cộng tác viên: hoa hồng 8% cho CTV và 12% cho KOC, kèm dashboard theo dõi click, đơn hàng và thu nhập.' },
    ],
    bullets: [
      BRAND.companyLabel + ': ' + BRAND.companyAddress,
      'Mã số thuế: ' + BRAND.taxId,
      BRAND.officeLabel + ': ' + BRAND.address,
      'Hotline: ' + BRAND.hotline + ' (' + BRAND.workHours + ')',
      'Email: ' + BRAND.email,
    ],
  },
  'chuong-trinh-bao-hiem': {
    title: 'Chương trình quyền lợi bảo hiểm',
    lead: 'Mua gạo chất lượng — nhận thêm quyền lợi bảo vệ bản thân và gia đình. Đây là chương trình của Việt Cam dành cho khách mua gạo đủ điều kiện.',
    sections: [
      { h: 'Quyền lợi', p: 'Khách mua gạo trên 5kg thuộc diện áp dụng được nhận bảo hiểm tai nạn 30 ngày cho người được bảo hiểm, quyền lợi tử vong do tai nạn mức 30.000.000 đồng/người. Việt Cam thanh toán phí bảo hiểm.' },
      { h: 'Hạn mức chương trình', p: 'Tổng hạn mức dự kiến 100.000 suất. Mỗi túi gạo hợp lệ tương ứng một người được bảo hiểm. Chương trình kết thúc khi hết hạn mức hoặc hết thời gian công bố.' },
      { h: 'Cách nhận quyền lợi', p: 'Sau khi đơn hàng đủ điều kiện được xác nhận, hệ thống ghi nhận số suất tương ứng cho đơn. Khách hàng khai báo thông tin người được bảo hiểm để hoàn tất hồ sơ; hồ sơ chỉ có hiệu lực sau khi được đơn vị bảo hiểm chấp thuận.' },
      { h: 'Điều kiện đang được hoàn thiện', p: 'Thể lệ chi tiết (cách tính "trên 5kg" theo tổng trọng lượng đơn hay từng túi, số suất tối đa mỗi đơn, thời điểm giữ hạn mức với đơn COD, xử lý khi huỷ/hoàn đơn) đang được chốt và sẽ công bố đầy đủ trước khi chương trình chạy chính thức.' },
    ],
    bullets: [
      'Quyền lợi không thay thế bảo hiểm khác khách hàng đang có',
      'Không dùng thông tin quét mã QR để quảng cáo',
      'Hồ sơ được xử lý theo quy định bảo mật thông tin của Việt Cam',
    ],
  },
  'tro-giup': {
    title: 'Trung tâm trợ giúp',
    lead: 'Tổng hợp các câu hỏi thường gặp khi mua gạo tại Việt Cam. Không tìm thấy câu trả lời? Gửi yêu cầu tại trang Liên hệ.',
    sections: [
      { h: 'Làm sao để đặt hàng?', p: 'Chọn sản phẩm → Thêm vào giỏ (hoặc Mua ngay) → Đăng nhập → Điền địa chỉ nhận hàng → Chọn phương thức vận chuyển & thanh toán → Đặt hàng. Bạn sẽ nhận mã đơn để tra cứu trong mục "Đơn hàng của tôi".' },
      { h: 'Gạo mua về bảo quản thế nào?', p: 'Để túi gạo nơi khô ráo, thoáng mát, tránh ánh nắng trực tiếp và đậy kín sau khi mở túi. Với gia đình dùng ít, nên chọn túi 2kg hoặc 5kg thay vì bao lớn.' },
      { h: 'Tôi có được kiểm tra hàng trước khi thanh toán?', p: 'Có. Với đơn COD, bạn được kiểm tra tình trạng túi và khối lượng trước khi trả tiền. Nếu không đúng mô tả, bạn có quyền từ chối nhận hàng.' },
      { h: 'Thời gian giao hàng bao lâu?', p: 'Nội thành Hà Nội và TP.HCM: 1–2 ngày. Các tỉnh thành khác: 2–4 ngày làm việc. Đơn đặt trong Flash Sale có thể chậm hơn 1 ngày do lượng đơn tăng.' },
      { h: 'Cách huỷ đơn hàng?', p: 'Đơn ở trạng thái "Chờ xác nhận" có thể huỷ bằng cách gửi yêu cầu tại trang Liên hệ hoặc huỷ trong mục "Đơn hàng của tôi". Sau khi đơn đã bàn giao cho đơn vị vận chuyển, bạn có thể từ chối nhận hàng khi shipper liên hệ.' },
      { h: 'Tôi muốn xuất hoá đơn VAT?', p: 'Ghi yêu cầu vào ô "Ghi chú" khi đặt hàng, kèm tên công ty và mã số thuế. Hoá đơn điện tử được gửi qua email trong 24h sau khi đơn hoàn tất.' },
    ],
    bullets: [],
  },
  'van-chuyen': {
    title: 'Chính sách vận chuyển',
    lead: 'Việt Cam giao hàng toàn quốc thông qua đối tác vận chuyển, có theo dõi hành trình và bồi thường khi thất lạc.',
    sections: [
      { h: 'Bảng phí vận chuyển', p: 'Giao tiêu chuẩn: 30.000₫ — miễn phí cho đơn từ 500.000₫. Giao nhanh nội thành (Hà Nội, TP.HCM): 45.000₫, nhận trong 24h với đơn đặt trước 12h trưa.' },
      { h: 'Thời gian xử lý đơn', p: 'Đơn được xác nhận trong giờ hành chính và đóng gói trong ngày. Đơn đặt sau 17h sẽ được xử lý vào sáng hôm sau.' },
      { h: 'Theo dõi đơn hàng', p: 'Mỗi đơn có mã VC… để tra cứu tại mục "Đơn hàng của tôi". Trạng thái được cập nhật theo 4 bước: Chờ xác nhận → Đã xác nhận → Đang giao → Hoàn thành.' },
      { h: 'Trường hợp thất lạc / hư hỏng', p: 'Việt Cam chịu trách nhiệm với hàng hoá trong quá trình vận chuyển. Báo ngay trong 48h kể từ khi nhận hàng để được gửi lại hoặc hoàn tiền.' },
    ],
    bullets: [],
  },
  'doi-tra': {
    title: 'Đổi trả & hoàn tiền',
    lead: 'Gạo không đúng mô tả, sai quy cách hoặc bao bì hư hỏng khi giao — Việt Cam đổi lại hoặc hoàn tiền cho bạn.',
    sections: [
      { h: 'Điều kiện đổi trả', p: 'Giao sai loại gạo/quy cách, túi rách hoặc hư hỏng trong vận chuyển, khối lượng không đúng niêm yết, hoặc gạo có dấu hiệu ẩm mốc khi nhận. Vui lòng giữ nguyên túi và chụp ảnh để đối chiếu.' },
      { h: 'Thời hạn', p: 'Trong 48h kể từ khi nhận hàng với lỗi bao bì/khối lượng; trong 7 ngày với trường hợp gạo ẩm mốc, côn trùng phát sinh trong túi chưa mở.' },
      { h: 'Cách gửi yêu cầu', p: 'Gửi yêu cầu tại trang Liên hệ kèm mã đơn và ảnh sản phẩm. Việt Cam bố trí nhân viên tới lấy hàng tận nhà trong 1–2 ngày làm việc với lỗi thuộc về người bán.' },
      { h: 'Hoàn tiền', p: 'Hoàn qua chuyển khoản hoặc ví điện tử trong 3–5 ngày làm việc sau khi nhận lại hàng. Đơn COD được hoàn 100% giá trị hàng hoá và phí ship phát sinh do lỗi của Việt Cam.' },
    ],
    bullets: [],
  },
  'bao-mat': {
    title: 'Bảo mật thông tin',
    lead: 'Việt Cam chỉ thu thập thông tin tối thiểu cần thiết để xử lý đơn hàng và bảo vệ dữ liệu của bạn.',
    sections: [
      { h: 'Dữ liệu chúng tôi lưu', p: 'Họ tên, số điện thoại, email và địa chỉ giao hàng; lịch sử đơn hàng của bạn. Mật khẩu được băm bằng PBKDF2 (100.000 vòng, muối ngẫu nhiên) và không bao giờ lưu ở dạng đọc được.' },
      { h: 'Chúng tôi không bán dữ liệu', p: 'Thông tin khách hàng không được chia sẻ cho bên thứ ba ngoài đơn vị vận chuyển (chỉ gồm tên, số điện thoại và địa chỉ giao hàng) và đơn vị bảo hiểm trong phạm vi hồ sơ quyền lợi bạn đăng ký.' },
      { h: 'Dữ liệu quyền lợi bảo hiểm', p: 'Thông tin khai báo để nhận quyền lợi bảo hiểm là dữ liệu nhạy cảm: chỉ nhân sự xử lý hồ sơ được truy cập, không dùng cho quảng cáo và không gửi sang nền tảng quảng cáo (GA4, Meta, TikTok).' },
      { h: 'Quyền của bạn', p: 'Bạn có thể yêu cầu xem, chỉnh sửa hoặc xoá dữ liệu cá nhân qua trang Liên hệ. Yêu cầu được xử lý trong 7 ngày làm việc.' },
      { h: 'Thanh toán', p: 'Việt Cam không lưu số thẻ. Mọi giao dịch qua cổng thanh toán được xử lý bởi đơn vị đạt chuẩn PCI DSS và xác thực 3D Secure khi cổng được kích hoạt.' },
    ],
    bullets: [],
  },
  'dieu-khoan': {
    title: 'Điều khoản sử dụng',
    lead: 'Khi sử dụng Việt Cam, bạn đồng ý với các điều khoản dưới đây.',
    sections: [
      { h: 'Tài khoản', p: 'Bạn chịu trách nhiệm bảo mật thông tin đăng nhập. Mọi hoạt động phát sinh từ tài khoản của bạn được coi là do bạn thực hiện. Việt Cam có quyền tạm khoá tài khoản có dấu hiệu gian lận.' },
      { h: 'Giá và thông tin sản phẩm', p: 'Giá niêm yết bằng VND theo từng quy cách đóng gói, đã gồm VAT. Trong trường hợp sai giá nghiêm trọng do lỗi hệ thống, Việt Cam sẽ liên hệ trước khi xử lý và bạn có quyền huỷ đơn.' },
      { h: 'Chương trình quyền lợi bảo hiểm', p: 'Quyền lợi chỉ áp dụng cho đơn hàng đủ điều kiện theo thể lệ đang hiệu lực, trong hạn mức chương trình. Việt Cam có quyền từ chối các đơn có dấu hiệu trục lợi (đặt trùng, không nhận hàng, huỷ hàng loạt) và sẽ công bố thể lệ đầy đủ trước khi chương trình chạy chính thức.' },
      { h: 'Chương trình Affiliate / KOC', p: 'Không spam, không tự đặt đơn qua link của chính mình, không dùng thủ đoạn làm sai lệch lượt click. Hoa hồng không áp dụng cho đơn huỷ, hoàn tiền hoặc đơn có dấu hiệu gian lận. Việt Cam có quyền điều chỉnh tỷ lệ hoa hồng và sẽ thông báo trước 15 ngày.' },
      { h: 'Nội dung đánh giá', p: 'Đánh giá phải phản ánh trải nghiệm thật. Việt Cam có quyền xoá đánh giá chứa nội dung xúc phạm, quảng cáo hoặc sai sự thật.' },
    ],
    bullets: [],
  },
  'lien-he': {
    title: 'Liên hệ Việt Cam',
    lead: 'Gửi yêu cầu về đơn hàng, đổi trả hoặc chương trình quyền lợi — Việt Cam phản hồi trong giờ làm việc.',
    sections: [
      {
        h: 'Hotline',
        p: 'Gọi ' + BRAND.hotline + ' trong giờ làm việc (' + BRAND.workHours + ') để được hỗ trợ nhanh nhất về đơn hàng, đổi trả và chương trình quyền lợi.',
      },
      {
        h: 'Email',
        p: BRAND.email + ' — đầu mối duy nhất cho đơn hàng, đổi trả, chương trình KOC/affiliate và hoá đơn VAT.',
      },
      {
        h: BRAND.officeLabel,
        p: BRAND.address + '. Giờ làm việc ' + BRAND.workHours + '.',
      },
      {
        h: BRAND.companyLabel,
        p: BRAND.companyAddress + '. Mã số thuế: ' + BRAND.taxId + '.',
      },
    ],
    bullets: [],
  },
};

export const INFO_PAGE_ORDER: string[] = [
  've-chung-toi', 'chuong-trinh-bao-hiem', 'tro-giup', 'van-chuyen', 'doi-tra', 'bao-mat', 'dieu-khoan', 'lien-he',
];

export const AFFILIATE_FAQ: [string, string][] = [
  ['Hoa hồng được tính trên giá nào?', 'Trên tổng giá trị hàng hoá sau giảm giá của đơn hàng (không gồm phí vận chuyển).'],
  ['Khi nào tôi nhận được tiền?', 'Sau 7 ngày kể từ khi đơn hoàn tất và không phát sinh đổi trả. Chi trả vào ngày 5 và 20 hàng tháng qua chuyển khoản.'],
  ['Tôi có thể tự mua bằng link của mình?', 'Không. Việt Cam không ghi nhận hoa hồng cho đơn hàng của chính chủ link để đảm bảo công bằng.'],
  ['Có giới hạn số đơn được hưởng hoa hồng?', 'Không giới hạn. Bạn càng chia sẻ nhiều, thu nhập càng cao.'],
];
