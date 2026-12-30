// Nội dung các chính sách do Việt Cam cung cấp (file "Chính sách của vtvvietcam.docx") — giữ NGUYÊN VĂN,
// không tự sửa câu chữ. info-content.js ghép vào INFO_PAGES; giao diện và server/seo.js cùng đọc.
//
// Mỗi mục: { h: tiêu đề, blocks: [...] }. Một block là: chuỗi (đoạn văn) | { h3 } | { ul: [...] } | { table: { head, rows } }.
// Trong chuỗi, **chữ** là in đậm; email, hotline và địa chỉ web tự thành liên kết (policyInline).

import { BRAND_DATA as BRAND } from '../lib/brand-data.js';

/** Tách một chuỗi thành các đoạn { text, bold?, href? } để giao diện và server dựng giống nhau. */
export function policyInline(text) {
  const parts = [];
  String(text).split('**').forEach((chunk, i) => {
    const bold = i % 2 === 1;
    for (const piece of chunk.split(/(https?:\/\/[^\s]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|0\d{3} \d{3} \d{3})/)) {
      if (!piece) continue;
      let href = '';
      if (/^https?:/.test(piece)) href = piece;
      else if (piece === BRAND.email) href = 'mailto:' + piece;
      else if (piece === BRAND.hotline) href = 'tel:' + piece.replace(/\s/g, '');
      parts.push({ text: piece, bold, href });
    }
  });
  return parts;
}

/** Phần bổ sung của trang Chính sách bảo mật (hiện dưới nội dung sẵn có). */
export const PRIVACY_DETAILS = [
  { h: 'Mục đích và phạm vi sử dụng thông tin cá nhân', blocks: [
    'Việt Cam (sau đây gọi là “chúng tôi”) thu thập và xử lý thông tin cá nhân trong phạm vi cần thiết để phục vụ các mục đích sau:',
    { ul: [
      'Tạo và quản lý tài khoản khách hàng.',
      'Tiếp nhận, xác nhận và thực hiện đơn đặt mua gạo.',
      'Liên hệ giao hàng, hỗ trợ kiểm tra đơn và xử lý đổi trả.',
      'Xác nhận giao dịch thanh toán, hoàn tiền và cung cấp hóa đơn theo quy định.',
      'Tiếp nhận yêu cầu đăng ký quyền lợi bảo hiểm khi khách hàng tham gia chương trình đủ điều kiện.',
      'Giải quyết phản ánh, khiếu nại và yêu cầu hỗ trợ.',
      'Bảo vệ an toàn hệ thống, phòng ngừa gian lận.',
      'Phân tích hiệu quả hoạt động website theo phạm vi công nghệ và căn cứ xử lý dữ liệu hợp pháp.',
    ] },
    'Đối với thông tin phục vụ chương trình bảo hiểm, chúng tôi chỉ thu thập dữ liệu cần thiết khi có căn cứ xử lý phù hợp, thông báo rõ mục đích và bên tiếp nhận dữ liệu.',
  ] },
  { h: 'Thời gian lưu trữ thông tin cá nhân', blocks: [
    'Thông tin cá nhân được lưu trữ trong thời gian cần thiết để quản lý tài khoản, thực hiện đơn hàng, hỗ trợ khách hàng và hoàn thành các nghĩa vụ liên quan. Dữ liệu giao dịch, hóa đơn và chứng từ được lưu giữ theo thời hạn pháp luật áp dụng.',
    'Dữ liệu liên quan đến quyền lợi bảo hiểm được lưu trữ theo thời gian cần thiết để thực hiện chương trình, giải quyết yêu cầu và tuân thủ nghĩa vụ pháp lý.',
    'Khi không còn mục đích hoặc căn cứ lưu trữ hợp pháp, thông tin được xóa, hủy hoặc xử lý theo biện pháp phù hợp.',
  ] },
  { h: 'Đơn vị tiếp nhận yêu cầu về thông tin cá nhân', blocks: [
    '**CÔNG TY CỔ PHẦN XUẤT NHẬP KHẨU ĐẦU TƯ THƯƠNG MẠI DỊCH VỤ VIỆT CAM**',
    { ul: [
      'Website: https://www.vtvvietcam.vn/',
      'Trụ sở: Số 69 đường số 1 (KDC City Land), Phường Hạnh Thông, Thành phố Hồ Chí Minh.',
      'Văn phòng đại diện: Lầu 6 Financinat Building, Số 34 Bạch Đằng 2, Phường Tân Sơn Hòa, Thành phố Hồ Chí Minh.',
      'Hotline: 0333 992 369.',
      'Email: vietcam.office@gmail.com.',
    ] },
    'Chúng tôi là đầu mối tiếp nhận các yêu cầu liên quan đến thông tin cá nhân được xử lý trong phạm vi hoạt động của website.',
  ] },
  { h: 'Phương thức xem, chỉnh sửa, xóa, hủy hoặc hạn chế xử lý thông tin cá nhân', blocks: [
    'Khách hàng có quyền yêu cầu xem, kiểm tra, cập nhật, chỉnh sửa, xóa, hủy hoặc hạn chế xử lý thông tin cá nhân đã cung cấp khi đăng ký tài khoản, mua hàng hoặc tham gia các chương trình quyền lợi trên website. Khách hàng cũng có quyền rút lại sự đồng ý đối với những hoạt động xử lý dữ liệu dựa trên sự đồng ý, phù hợp với quy định pháp luật.',
    '**Quy trình thực hiện:**',
    { ul: [
      '**Bước 1:** Khách hàng gửi yêu cầu qua email vietcam.office@gmail.com hoặc hotline 0333 992 369, nêu rõ nội dung cần xem, chỉnh sửa, xóa, hủy hoặc hạn chế xử lý.',
      '**Bước 2:** Cung cấp họ tên, số điện thoại hoặc email đã đăng ký và những thông tin cần thiết để xác minh danh tính.',
      '**Bước 3:** Chúng tôi kiểm tra, xác minh quyền của người yêu cầu và xác định phạm vi dữ liệu cần xử lý.',
      '**Bước 4:** Đối với yêu cầu hợp lệ, chúng tôi thực hiện cung cấp, cập nhật, chỉnh sửa, xóa, hủy hoặc hạn chế xử lý dữ liệu trong phạm vi trách nhiệm. Trường hợp thông tin đã được chia sẻ hợp pháp với đơn vị vận chuyển hoặc đơn vị bảo hiểm, chúng tôi phối hợp xử lý theo trách nhiệm của từng bên.',
      '**Bước 5:** Chúng tôi thông báo kết quả xử lý hoặc giải thích lý do chưa thể thực hiện toàn bộ yêu cầu.',
    ] },
    '**Thời gian xử lý:** Trong vòng 07 ngày làm việc kể từ khi tiếp nhận yêu cầu hợp lệ, đồng thời bảo đảm tuân thủ thời hạn bắt buộc của pháp luật nếu ngắn hơn.',
  ] },
];

export const POLICY_PAGES = {
  // Mục 1.2: tài khoản nhận tiền ghi ở đây chỉ để công bố. Tài khoản dùng cho đơn hàng / VietQR cấu hình ở
  // Admin → Cài đặt → Thanh toán; đổi tài khoản thì sửa CẢ HAI nơi.
  'thanh-toan': {
    title: 'Chính sách thanh toán',
    nav: 'Thanh toán',
    seoTitle: 'Chính sách thanh toán khi mua gạo | Việt Cam',
    description: 'Các phương thức thanh toán khi mua gạo tại Việt Cam, quy trình thanh toán đơn hàng, xác nhận và đối soát giao dịch, hoá đơn VAT và bảo mật thông tin thanh toán.',
    kicker: 'Thanh toán',
    lead: 'Công ty Cổ phần Xuất nhập khẩu Đầu tư Thương mại Dịch vụ Việt Cam (sau đây gọi là “chúng tôi”) công khai chính sách thanh toán nhằm giúp khách hàng hiểu rõ các phương thức thanh toán, quy trình xác nhận giao dịch và cách xử lý các vấn đề phát sinh khi mua gạo trên website.',
    image: '/images/hero-2.jpg',
    imageAlt: 'Cánh đồng lúa chín',
    sections: [
      { h: '1. Phương thức thanh toán', blocks: [
        { h3: '1.1. Thanh toán khi nhận hàng (COD)' },
        'Khách hàng lựa chọn phương thức thanh toán khi nhận hàng tại bước đặt hàng. Sau khi đơn hàng được xác nhận, chúng tôi đóng gói và bàn giao sản phẩm cho đơn vị vận chuyển.',
        'Khi nhận hàng, khách hàng được kiểm tra tình trạng bao bì, loại gạo, quy cách và khối lượng trước khi thanh toán theo điều kiện giao nhận đã công bố.',
        'Khách hàng thanh toán tổng số tiền được xác nhận cho nhân viên giao hàng. Nếu phát hiện hàng hóa không đúng mô tả hoặc có hư hỏng rõ ràng, khách hàng có thể từ chối nhận và liên hệ chúng tôi để được xử lý.',
        { h3: '1.2. Thanh toán bằng chuyển khoản ngân hàng' },
        'Đối với đơn hàng được hỗ trợ chuyển khoản, khách hàng thanh toán theo thông tin tài khoản chính thức được Việt Cam xác nhận.',
        '**Thông tin chuyển khoản ngân hàng:**',
        { ul: [
          '**Chủ tài khoản:** CTY CP XNK DAU TU TM DV VIET CAM',
          '**Ngân hàng:** BIDV – Ngân hàng TMCP Đầu tư và Phát triển Việt Nam, Chi nhánh Thống Nhất',
          '**Số tài khoản:** 8650162503',
          '**Nội dung chuyển khoản:** Mã đơn hàng do website cung cấp',
        ] },
        'Khách hàng cần kiểm tra chính xác người thụ hưởng, số tài khoản, số tiền và nội dung chuyển khoản trước khi thực hiện giao dịch.',
        'Đối với đơn hàng có mã riêng, khách hàng sử dụng đúng mã được hệ thống cung cấp để thuận tiện đối soát. Sau khi khoản tiền được ghi nhận và xác nhận hợp lệ, chúng tôi tiếp tục xử lý đơn hàng theo thông tin đã thống nhất.',
      ] },
      { h: '2. Quy trình thanh toán đơn hàng', blocks: [
        { ul: [
          '**Bước 1:** Khách hàng lựa chọn loại gạo, quy cách đóng gói và số lượng cần mua.',
          '**Bước 2:** Thêm sản phẩm vào giỏ hàng hoặc lựa chọn chức năng mua ngay.',
          '**Bước 3:** Đăng nhập, cung cấp thông tin nhận hàng và lựa chọn phương thức vận chuyển.',
          '**Bước 4:** Kiểm tra giá sản phẩm, phí giao hàng, ưu đãi và tổng số tiền cần thanh toán.',
          '**Bước 5:** Lựa chọn phương thức thanh toán được hỗ trợ.',
          '**Bước 6:** Xác nhận đặt hàng và thực hiện thanh toán theo phương thức đã lựa chọn.',
          '**Bước 7:** Chúng tôi kiểm tra, xác nhận đơn hàng và cập nhật trạng thái để khách hàng theo dõi.',
        ] },
        'Mỗi đơn hàng được cấp mã bắt đầu bằng VC để khách hàng tra cứu tại mục “Đơn hàng của tôi”.',
      ] },
      { h: '3. Nguyên tắc xác định số tiền thanh toán', blocks: [
        'Giá sản phẩm được niêm yết bằng đồng Việt Nam (VNĐ) và đã bao gồm thuế giá trị gia tăng (VAT) theo thông tin công bố trên website.',
        'Tổng tiền thanh toán bao gồm giá trị hàng hóa, phí vận chuyển và các khoản phí hợp pháp khác nếu có, sau khi trừ ưu đãi hợp lệ.',
        'Chúng tôi không tự ý thu thêm khoản tiền ngoài tổng chi phí đã được thông báo và khách hàng xác nhận hợp lệ.',
      ] },
      { h: '4. Xác nhận và đối soát giao dịch', blocks: [
        'Đối với đơn COD, khoản thanh toán được ghi nhận theo kết quả giao nhận và đối soát với đơn vị vận chuyển. Đối với đơn chuyển khoản hoặc thanh toán trực tuyến, chúng tôi xác nhận giao dịch sau khi nhận được thông tin thanh toán hợp lệ.',
        'Nếu đã thanh toán nhưng chưa được cập nhật trạng thái, khách hàng có thể liên hệ hotline 0333 992 369 hoặc email vietcam.office@gmail.com và cung cấp mã đơn hàng, số tiền, thời điểm chuyển khoản cùng thông tin giao dịch cần thiết. Chúng tôi kiểm tra và thông báo kết quả đối soát.',
      ] },
      { h: '5. Hóa đơn và chứng từ', blocks: [
        'Khách hàng có nhu cầu xuất hóa đơn VAT có thể chọn mục “Tôi cần xuất hóa đơn” tại trang thanh toán và cung cấp thông tin cần thiết.',
        'Nếu đã đặt hàng, khách hàng có thể truy cập “Đơn hàng của tôi” và chọn “Yêu cầu xuất hóa đơn” trước khi đơn hàng hoàn tất giao nhận.',
        'Chúng tôi cung cấp hóa đơn theo quy định pháp luật. Giá sản phẩm trên website đã bao gồm VAT nên khách hàng không phải thanh toán thêm tiền thuế chỉ vì yêu cầu xuất hóa đơn.',
      ] },
      { h: '6. Bảo mật thông tin thanh toán', blocks: [
        'Chúng tôi không yêu cầu khách hàng cung cấp mật khẩu ngân hàng, mã OTP hoặc thông tin đăng nhập ngân hàng qua các kênh chăm sóc khách hàng.',
        'Khách hàng chỉ thanh toán theo thông tin chính thức được cung cấp tại website hoặc qua kênh liên hệ đã xác nhận.',
        'Nếu phát hiện yêu cầu chuyển tiền bất thường hoặc có dấu hiệu giả mạo, khách hàng nên liên hệ chúng tôi trước khi giao dịch.',
      ] },
      { h: '7. Thông tin liên hệ', blocks: [
        '**CÔNG TY CỔ PHẦN XUẤT NHẬP KHẨU ĐẦU TƯ THƯƠNG MẠI DỊCH VỤ VIỆT CAM**',
        { ul: [
          'Website: https://www.vtvvietcam.vn/',
          'Trụ sở: Số 69 đường số 1 (KDC City Land), Phường Hạnh Thông, Thành phố Hồ Chí Minh.',
          'Hotline: 0333 992 369.',
          'Email: vietcam.office@gmail.com.',
        ] },
      ] },
    ],
  },
  've-gia': {
    title: 'Chính sách về giá',
    nav: 'Chính sách giá',
    seoTitle: 'Chính sách về giá gạo, phí vận chuyển | Việt Cam',
    description: 'Nguyên tắc niêm yết giá gạo Việt Cam bằng VNĐ đã gồm VAT, giá theo loại gạo và quy cách, phí vận chuyển, điều chỉnh giá và xử lý sai sót.',
    kicker: 'Giá bán',
    lead: 'Chúng tôi công khai chính sách về giá nhằm giúp khách hàng hiểu rõ giá bán các sản phẩm gạo Việt Cam, chi phí vận chuyển, điều kiện khuyến mại và tổng số tiền cần thanh toán trước khi đặt hàng.',
    image: '/images/hero-1.jpg',
    imageAlt: 'Cánh đồng lúa chín vàng',
    sections: [
      { h: '1. Nguyên tắc niêm yết giá', blocks: [
        'Giá bán sản phẩm được niêm yết bằng đồng Việt Nam (VNĐ), đã bao gồm thuế giá trị gia tăng (VAT). Giá được xác định theo từng loại gạo, chất lượng, trọng lượng và quy cách đóng gói.',
        'Các sản phẩm được giới thiệu trên website bao gồm gạo ST25, Nàng Hoa 9, gạo tím than và những dòng gạo khác được công bố tại từng thời điểm. Giá áp dụng đối với đơn hàng là mức giá được hiển thị và xác nhận hợp lệ tại thời điểm giao dịch.',
      ] },
      { h: '2. Giá bán theo loại gạo và quy cách đóng gói', blocks: [
        'Mỗi loại gạo có mức giá riêng tùy theo giống lúa, tiêu chuẩn chất lượng, nguồn nguyên liệu và quy cách. Các sản phẩm bán lẻ hiện được giới thiệu theo quy cách túi 5kg đối với gạo ST25, Nàng Hoa 9 và túi 2kg đối với gạo tím than.',
        'Đối với bao gạo 50kg, đơn hàng đại lý hoặc doanh nghiệp, mức giá được xác định theo chủng loại, số lượng và điều kiện cung ứng. Khách hàng cần kiểm tra đúng tên sản phẩm và trọng lượng trước khi xác nhận mua.',
      ] },
      { h: '3. Phí vận chuyển', blocks: [
        'Chúng tôi áp dụng mức phí giao hàng được công bố như sau:',
        { table: {
          head: ['Phương thức', 'Phí vận chuyển', 'Thời gian dự kiến'],
          rows: [
            ['Giao tiêu chuẩn toàn quốc', '30.000 đồng', '2–4 ngày'],
            ['Giao nhanh nội thành Hà Nội và TP. Hồ Chí Minh', '45.000 đồng', 'Trong 24 giờ theo điều kiện áp dụng'],
            ['Giao tiêu chuẩn cho đơn từ 50.000.000 đồng', 'Miễn phí', 'Theo thời gian giao tiêu chuẩn'],
          ],
        } },
        'Thời gian giao hàng còn phụ thuộc vào địa chỉ nhận, thời điểm xác nhận và điều kiện vận chuyển. Đối với đơn hàng có yêu cầu giao nhận đặc biệt, chi phí bổ sung nếu có được thông báo trước khi khách hàng xác nhận.',
      ] },
      { h: '4. Quyền lợi bảo hiểm đi kèm sản phẩm', blocks: [
        'Việt Cam phát triển chương trình quyền lợi bảo hiểm dành cho khách hàng mua gạo đáp ứng điều kiện. Quyền lợi bảo hiểm là nội dung bổ sung theo thể lệ riêng, không mặc nhiên làm thay đổi giá bán sản phẩm.',
        'Việc đăng ký, phạm vi bảo hiểm, thời hạn, số suất và điều kiện được hưởng quyền lợi phụ thuộc vào thể lệ chương trình đang có hiệu lực và xác nhận của đơn vị bảo hiểm.',
        'Đối với chương trình chưa chính thức triển khai hoặc còn đang hoàn thiện thể lệ, chúng tôi không mặc nhiên xác nhận quyền lợi bảo hiểm đã phát sinh chỉ từ việc khách hàng đặt mua gạo.',
      ] },
      { h: '5. Điều chỉnh giá và xử lý sai sót', blocks: [
        'Chúng tôi có thể điều chỉnh giá bán cho các giao dịch mới theo nguồn cung, chi phí sản xuất, vận chuyển và kế hoạch kinh doanh. Giá mới không tự động làm thay đổi đơn hàng đã được xác nhận hợp lệ.',
        'Trong trường hợp sai giá nghiêm trọng do lỗi hệ thống, chúng tôi liên hệ khách hàng để thông báo, giải thích và thống nhất phương án xử lý. Khách hàng có quyền hủy đơn theo Điều khoản sử dụng đã công bố.',
      ] },
      { h: '6. Thông tin liên hệ', blocks: [
        '**CÔNG TY CỔ PHẦN XUẤT NHẬP KHẨU ĐẦU TƯ THƯƠNG MẠI DỊCH VỤ VIỆT CAM**',
        { ul: [
          'Website: https://www.vtvvietcam.vn/',
          'Trụ sở: Số 69 đường số 1 (KDC City Land), Phường Hạnh Thông, Thành phố Hồ Chí Minh.',
          'Hotline: 0333 992 369.',
          'Email: vietcam.office@gmail.com.',
        ] },
      ] },
    ],
  },
  'khieu-nai': {
    title: 'Phương thức tiếp nhận và giải quyết khiếu nại',
    nav: 'Giải quyết khiếu nại',
    seoTitle: 'Tiếp nhận và giải quyết khiếu nại | Việt Cam',
    description: 'Kênh tiếp nhận phản ánh, khiếu nại của Việt Cam, quy trình 5 bước, thời gian xử lý và nguyên tắc giải quyết tranh chấp khi mua gạo.',
    kicker: 'Hỗ trợ khách hàng',
    lead: 'Công ty Cổ phần Xuất nhập khẩu Đầu tư Thương mại Dịch vụ Việt Cam (sau đây gọi là “chúng tôi”) công khai quy trình tiếp nhận và giải quyết phản ánh, yêu cầu, khiếu nại nhằm bảo vệ quyền lợi khách hàng trong quá trình mua gạo, thanh toán, giao nhận và sử dụng các chương trình quyền lợi đi kèm.',
    image: '/images/hero-3.jpg',
    imageAlt: 'Bông lúa chín trĩu hạt',
    sections: [
      { h: '1. Phạm vi tiếp nhận khiếu nại', blocks: [
        'Chúng tôi tiếp nhận phản ánh liên quan đến:',
        { ul: [
          'Thông tin sản phẩm, nguồn gốc, chất lượng, trọng lượng và giá bán.',
          'Đặt hàng, xác nhận đơn hàng, thanh toán và hóa đơn.',
          'Giao hàng chậm, giao sai loại gạo hoặc thiếu số lượng.',
          'Bao bì bị rách, hư hỏng trong quá trình vận chuyển.',
          'Khối lượng thực tế không đúng quy cách niêm yết.',
          'Gạo có dấu hiệu ẩm mốc, côn trùng hoặc không bảo đảm chất lượng.',
          'Yêu cầu đổi trả và hoàn tiền.',
          'Đăng ký, thông tin và điều kiện tham gia chương trình quyền lợi bảo hiểm.',
          'Thông tin cá nhân và dữ liệu giao dịch.',
        ] },
      ] },
      { h: '2. Phương thức tiếp nhận', blocks: [
        'Khách hàng có thể gửi phản ánh, yêu cầu hoặc khiếu nại qua các kênh chính thức:',
        { ul: [
          '**Hotline:** 0333 992 369.',
          '**Email:** vietcam.office@gmail.com.',
          '**Website:** https://www.vtvvietcam.vn/',
          '**Địa chỉ liên hệ:** Lầu 6 Financinat Building, Số 34 Bạch Đằng 2, Phường Tân Sơn Hòa, Thành phố Hồ Chí Minh.',
          '**Thời gian hỗ trợ:** 8h30–17h30, thứ Hai đến thứ Sáu.',
        ] },
        'Khi gửi khiếu nại, khách hàng nên cung cấp họ tên, số điện thoại, mã đơn hàng và nội dung cần giải quyết.',
        'Đối với sản phẩm có vấn đề về bao bì, khối lượng hoặc chất lượng, khách hàng nên giữ lại sản phẩm và cung cấp hình ảnh để thuận tiện đối chiếu.',
        'Việc không có video mở kiện hàng không mặc nhiên làm mất quyền khiếu nại hợp pháp của khách hàng.',
      ] },
      { h: '3. Quy trình giải quyết khiếu nại', blocks: [
        '**Bước 1: Tiếp nhận**',
        'Chúng tôi ghi nhận nội dung phản ánh, thông tin đơn hàng và yêu cầu của khách hàng.',
        '**Bước 2: Kiểm tra và xác minh**',
        'Bộ phận phụ trách kiểm tra đơn hàng, thông tin sản phẩm, khối lượng, tình trạng giao nhận hoặc giao dịch thanh toán.',
        'Trường hợp khiếu nại liên quan đến chất lượng gạo, chúng tôi có thể phối hợp với đơn vị sản xuất, đóng gói hoặc bộ phận kiểm soát chất lượng để xác minh.',
        '**Bước 3: Thông báo phương án xử lý**',
        'Sau khi kiểm tra, chúng tôi thông báo kết quả và phương án giải quyết phù hợp.',
        '**Bước 4: Thực hiện giải quyết**',
        'Tùy trường hợp, chúng tôi có thể giao bổ sung, đổi sản phẩm, thu hồi hàng lỗi, hoàn tiền hoặc thực hiện biện pháp khắc phục khác theo chính sách và quy định pháp luật.',
        '**Bước 5: Hoàn tất**',
        'Kết quả xử lý được thông báo cho khách hàng qua điện thoại, email hoặc phương thức liên hệ đã thống nhất.',
      ] },
      { h: '4. Thời gian tiếp nhận và xử lý', blocks: [
        'Chúng tôi áp dụng các mốc thời gian tiếp nhận theo Chính sách đổi trả và hoàn tiền hiện hành:',
        { ul: [
          '**Trong 48 giờ kể từ khi nhận hàng:** Khách hàng được khuyến nghị thông báo các vấn đề về bao bì và khối lượng.',
          '**Trong 07 ngày kể từ khi nhận hàng:** Tiếp nhận yêu cầu đối với gạo có dấu hiệu ẩm mốc hoặc côn trùng trong túi chưa mở.',
          '**Trong 01–02 ngày làm việc:** Bố trí nhận lại sản phẩm tại nhà khi lỗi thuộc trách nhiệm bên bán và yêu cầu đổi trả được tiếp nhận.',
          '**Trong 03–05 ngày làm việc sau khi nhận lại hàng:** Thực hiện hoàn tiền đối với trường hợp được chấp thuận.',
        ] },
        'Đối với phản ánh thông thường, chúng tôi dự kiến xác nhận đã tiếp nhận trong vòng 02 ngày làm việc và thông báo phương án giải quyết ban đầu trong vòng 07 ngày làm việc kể từ khi có đủ thông tin cần thiết.',
        'Trường hợp cần kiểm tra chất lượng, đối chiếu lô hàng hoặc xác minh với đối tác, chúng tôi thông báo nguyên nhân và tiến độ dự kiến. Các thời hạn thông báo lỗi trong chính sách không loại trừ trách nhiệm bắt buộc theo pháp luật đối với hàng hóa có lỗi hoặc không bảo đảm an toàn.',
      ] },
      { h: '5. Giải quyết khiếu nại về chất lượng gạo', blocks: [
        'Đối với sản phẩm có dấu hiệu ẩm mốc, côn trùng, sai quy cách hoặc không đúng thông tin công bố, chúng tôi kiểm tra tình trạng bao bì, thông tin lô hàng và điều kiện bảo quản liên quan.',
        'Trường hợp xác định lỗi thuộc trách nhiệm của chúng tôi, khách hàng được hỗ trợ đổi hàng hoặc hoàn tiền theo Chính sách đổi trả và hoàn tiền.',
        'Nếu phát hiện nguy cơ ảnh hưởng đến an toàn thực phẩm, chúng tôi thực hiện các biện pháp cần thiết để kiểm tra, thu hồi hoặc xử lý sản phẩm theo quy định pháp luật.',
      ] },
      { h: '6. Nguyên tắc giải quyết tranh chấp', blocks: [
        'Chúng tôi ưu tiên giải quyết tranh chấp thông qua trao đổi, thương lượng và hòa giải. Trường hợp không đạt được thỏa thuận, các bên có quyền yêu cầu cơ quan có thẩm quyền giải quyết theo quy định pháp luật Việt Nam.',
        'Việc thực hiện quy trình khiếu nại không làm mất quyền đổi trả, hoàn tiền, bồi thường hoặc các quyền hợp pháp khác của khách hàng.',
      ] },
      { h: '7. Thông tin liên hệ', blocks: [
        '**CÔNG TY CỔ PHẦN XUẤT NHẬP KHẨU ĐẦU TƯ THƯƠNG MẠI DỊCH VỤ VIỆT CAM**',
        { ul: [
          'Website: https://www.vtvvietcam.vn/',
          'Trụ sở: Số 69 đường số 1 (KDC City Land), Phường Hạnh Thông, Thành phố Hồ Chí Minh.',
          'Hotline: 0333 992 369.',
          'Email: vietcam.office@gmail.com.',
        ] },
      ] },
    ],
  },
  'dieu-kien-cung-cap': {
    title: 'Điều kiện hạn chế trong việc cung cấp hàng hóa',
    nav: 'Điều kiện cung cấp hàng',
    seoTitle: 'Điều kiện hạn chế trong việc cung cấp hàng hóa | Việt Cam',
    description: 'Giới hạn về thời gian, phạm vi giao hàng, số lượng, tồn kho, điều kiện chất lượng, bảo quản và các trường hợp Việt Cam tạm ngừng cung cấp gạo.',
    kicker: 'Cung cấp hàng hóa',
    lead: 'Chúng tôi công khai những điều kiện và giới hạn trong việc cung cấp sản phẩm gạo Việt Cam nhằm giúp khách hàng hiểu rõ phạm vi giao hàng, tình trạng sản phẩm, điều kiện mua bán và các quyền lợi liên quan.',
    image: '/images/hero-2.jpg',
    imageAlt: 'Cánh đồng lúa',
    sections: [
      { h: '1. Giới hạn về thời gian cung cấp', blocks: [
        'Website tiếp nhận đơn hàng trực tuyến thông qua chức năng giỏ hàng và đặt mua. Đơn hàng được xác nhận trong giờ hành chính và đóng gói trong ngày theo điều kiện xử lý đã công bố. Đơn đặt sau 17h được xử lý vào sáng hôm sau.',
        'Thời gian giao hàng dự kiến:',
        { ul: [
          '**Giao tiêu chuẩn toàn quốc:** 02–04 ngày.',
          '**Giao nhanh nội thành Hà Nội và TP. Hồ Chí Minh:** Trong vòng 24 giờ khi đơn hàng đáp ứng điều kiện giao nhanh.',
        ] },
        'Thời gian thực tế phụ thuộc vào địa chỉ nhận, thời điểm xác nhận và hoạt động của đơn vị vận chuyển. Trường hợp phát sinh chậm trễ, chúng tôi thông báo và phối hợp với khách hàng để xử lý phù hợp.',
      ] },
      { h: '2. Giới hạn về phạm vi địa lý', blocks: [
        'Chúng tôi hỗ trợ giao hàng trên toàn quốc thông qua các đối tác vận chuyển. Đối với vùng xa, hải đảo hoặc khu vực có điều kiện giao nhận đặc biệt, thời gian và khả năng giao hàng phụ thuộc vào phạm vi phục vụ của đơn vị vận chuyển.',
        'Trường hợp không thể giao đến địa chỉ đã đăng ký, chúng tôi liên hệ khách hàng để thống nhất phương án xử lý.',
      ] },
      { h: '3. Giới hạn về số lượng và tồn kho', blocks: [
        'Khả năng cung cấp sản phẩm phụ thuộc vào tình trạng tồn kho, quy cách đóng gói và số lượng gạo thực tế. Các mặt hàng bán lẻ gồm gạo ST25, Nàng Hoa 9 và gạo tím than theo quy cách được công bố.',
        'Đối với đơn hàng đại lý, nhà hàng, doanh nghiệp hoặc đơn số lượng lớn, khả năng cung cấp và thời gian giao hàng được xác nhận riêng.',
        'Khi sản phẩm hết hàng hoặc không đủ số lượng, chúng tôi thông báo để khách hàng lựa chọn phương án thay thế hoặc hủy đơn hợp lệ.',
      ] },
      { h: '4. Điều kiện đối với khách hàng', blocks: [
        'Khách hàng cần cung cấp chính xác họ tên, số điện thoại, địa chỉ nhận hàng và thông tin cần thiết để xử lý đơn.',
        'Trước khi xác nhận đặt hàng, khách hàng cần kiểm tra:',
        { ul: [
          'Tên và loại gạo.',
          'Quy cách đóng gói, khối lượng tịnh.',
          'Số lượng sản phẩm.',
          'Giá bán và phí vận chuyển.',
          'Phương thức thanh toán.',
          'Địa chỉ và thời gian giao nhận dự kiến.',
        ] },
        'Khách hàng có trách nhiệm thực hiện nghĩa vụ thanh toán đã xác nhận hợp lệ.',
      ] },
      { h: '5. Điều kiện về chất lượng và nguồn gốc sản phẩm', blocks: [
        'Các sản phẩm gạo được cung cấp theo tiêu chuẩn chất lượng, nguồn gốc và thông tin được công bố tại từng trang sản phẩm hoặc trên bao bì.',
        'Gạo Việt Cam được sản xuất, chế biến và đóng gói thông qua chuỗi cung ứng có đối tác sản xuất, bao gồm Công ty TNHH MTV Công Thành Út Hạnh.',
        'Khách hàng có thể kiểm tra thông tin về loại gạo, nguồn gốc, quy cách, ngày sản xuất và hạn sử dụng trên nhãn sản phẩm. Chúng tôi có trách nhiệm cung cấp hàng hóa đúng mô tả, quy cách, chất lượng và các cam kết bán hàng.',
      ] },
      { h: '6. Điều kiện bảo quản và sử dụng', blocks: [
        'Gạo cần được bảo quản tại nơi khô ráo, thoáng mát, tránh ánh nắng trực tiếp, độ ẩm cao và côn trùng. Sau khi mở túi, khách hàng nên đậy kín hoặc chuyển gạo vào dụng cụ bảo quản sạch, khô để hạn chế ảnh hưởng đến chất lượng.',
        'Cần kiểm tra ngày sản xuất, hạn sử dụng và hướng dẫn trên bao bì trước khi sử dụng. Không sử dụng sản phẩm có dấu hiệu hư hỏng, ẩm mốc hoặc bất thường về chất lượng; khách hàng nên liên hệ chúng tôi để được hỗ trợ kiểm tra.',
      ] },
      { h: '7. Điều kiện đối với chương trình quyền lợi bảo hiểm', blocks: [
        'Việt Cam phát triển chương trình quyền lợi bảo hiểm dành cho khách hàng mua gạo đủ điều kiện.',
        { ul: [
          'Các loại gạo túi 5kg: Mua đủ 10kg được tính một suất theo thể lệ.',
          'Gạo tím than: Mỗi túi 2kg được tính một suất.',
          'Thời hạn mỗi suất bảo hiểm dự kiến là 01 tháng.',
          'Hồ sơ có hiệu lực sau khi được đơn vị bảo hiểm chấp thuận.',
        ] },
        'Chương trình có hạn mức suất tham gia và các điều kiện riêng về đăng ký, xác nhận đơn, giới hạn suất và xử lý giao dịch hủy hoặc hoàn.',
        '**Đối với những điều kiện còn đang hoàn thiện, quyền lợi chỉ được áp dụng khi chương trình chính thức triển khai và thể lệ có hiệu lực đã được công bố.**',
        'Khách hàng cần kiểm tra điều kiện cụ thể trước khi đăng ký. Việc mua gạo không mặc nhiên bảo đảm hồ sơ bảo hiểm đã được chấp thuận hoặc mọi trường hợp đều được chi trả.',
      ] },
      { h: '8. Các trường hợp tạm ngừng hoặc từ chối cung cấp', blocks: [
        'Chúng tôi có thể tạm ngừng hoặc từ chối thực hiện đơn hàng khi có căn cứ hợp pháp, bao gồm:',
        { ul: [
          'Sản phẩm hết hàng hoặc không đủ số lượng.',
          'Thông tin đặt hàng không hợp lệ và không thể xác minh.',
          'Khách hàng không thực hiện nghĩa vụ thanh toán đã xác nhận.',
          'Địa chỉ giao nhận không đáp ứng điều kiện vận chuyển.',
          'Giao dịch có dấu hiệu gian lận hoặc vi phạm pháp luật.',
          'Hệ thống gặp sự cố kỹ thuật ảnh hưởng đến việc tiếp nhận đơn.',
          'Phát sinh sự kiện bất khả kháng hoặc yêu cầu hợp pháp của cơ quan có thẩm quyền.',
        ] },
        'Khi đơn hàng đã thanh toán không thể thực hiện, chúng tôi thông báo và xử lý khoản tiền phải hoàn theo thỏa thuận hợp pháp và quy định pháp luật.',
      ] },
      { h: '9. Thông tin liên hệ', blocks: [
        '**CÔNG TY CỔ PHẦN XUẤT NHẬP KHẨU ĐẦU TƯ THƯƠNG MẠI DỊCH VỤ VIỆT CAM**',
        { ul: [
          'Website: https://www.vtvvietcam.vn/',
          'Trụ sở: Số 69 đường số 1 (KDC City Land), Phường Hạnh Thông, Thành phố Hồ Chí Minh.',
          'Hotline: 0333 992 369.',
          'Email: vietcam.office@gmail.com.',
        ] },
      ] },
    ],
  },
  'quyen-nghia-vu': {
    title: 'Quyền và nghĩa vụ các bên',
    nav: 'Quyền và nghĩa vụ',
    seoTitle: 'Quyền và nghĩa vụ các bên khi mua hàng | Việt Cam',
    description: 'Quyền và nghĩa vụ của Việt Cam, của khách hàng và trách nhiệm của đơn vị vận chuyển, sản xuất, bảo hiểm khi mua gạo trên website.',
    kicker: 'Pháp lý',
    lead: 'Chính sách này quy định quyền và nghĩa vụ của Công ty Cổ phần Xuất nhập khẩu Đầu tư Thương mại Dịch vụ Việt Cam (sau đây gọi là “chúng tôi”) và khách hàng trong quá trình đặt mua, thanh toán, giao nhận và sử dụng sản phẩm trên website.',
    image: '/images/hero-1.jpg',
    imageAlt: 'Cánh đồng lúa',
    sections: [
      { h: '1. Quyền và nghĩa vụ của chúng tôi', blocks: [
        { h3: '1.1. Quyền của chúng tôi' },
        'Chúng tôi có quyền:',
        { ul: [
          'Quản lý, vận hành và cập nhật nội dung website.',
          'Niêm yết giá bán, triển khai chương trình khuyến mại và quản lý danh mục sản phẩm theo quy định.',
          'Tiếp nhận, kiểm tra và xác nhận đơn hàng.',
          'Yêu cầu khách hàng cung cấp thông tin cần thiết và thanh toán khoản tiền đã xác nhận hợp lệ.',
          'Tạm ngừng hoặc hủy giao dịch khi có căn cứ hợp pháp.',
          'Bảo vệ quyền sở hữu trí tuệ đối với thương hiệu, hình ảnh và nội dung thuộc quyền hợp pháp.',
          'Kiểm tra, từ chối hành vi gian lận hoặc trục lợi chương trình khuyến mại, quyền lợi bảo hiểm theo điều kiện hợp lệ và pháp luật.',
        ] },
        { h3: '1.2. Nghĩa vụ của chúng tôi' },
        'Chúng tôi có trách nhiệm:',
        { ul: [
          'Công khai thông tin chủ thể kinh doanh và các chính sách giao dịch.',
          'Cung cấp thông tin trung thực về nguồn gốc, loại gạo, chất lượng, khối lượng và giá bán.',
          'Bảo đảm hàng hóa được cung cấp đúng quy cách, chất lượng và điều kiện đã cam kết.',
          'Thông báo đầy đủ tổng số tiền thanh toán, phí vận chuyển và điều kiện giao nhận.',
          'Giao đúng sản phẩm, số lượng và địa chỉ đã xác nhận.',
          'Cung cấp hóa đơn, chứng từ theo quy định pháp luật.',
          'Bảo vệ thông tin cá nhân của khách hàng.',
          'Tiếp nhận và giải quyết yêu cầu đổi trả, hoàn tiền, khiếu nại theo chính sách và quy định pháp luật.',
          'Thông báo chính xác về điều kiện, phạm vi và hiệu lực của những chương trình quyền lợi bảo hiểm khi triển khai.',
          'Thực hiện nghĩa vụ khắc phục hoặc bồi thường thiệt hại khi có căn cứ pháp luật.',
        ] },
      ] },
      { h: '2. Quyền và nghĩa vụ của khách hàng', blocks: [
        { h3: '2.1. Quyền của khách hàng' },
        'Khách hàng có quyền:',
        { ul: [
          'Được cung cấp thông tin đầy đủ về sản phẩm, giá bán, nguồn gốc và điều kiện mua hàng.',
          'Được lựa chọn loại gạo, quy cách đóng gói, số lượng và phương thức thanh toán được hỗ trợ.',
          'Được biết tổng số tiền cần thanh toán trước khi đặt hàng.',
          'Được kiểm tra tình trạng sản phẩm khi nhận hàng theo chính sách giao nhận.',
          'Được yêu cầu xử lý nếu sản phẩm giao sai, thiếu khối lượng, bị hư hỏng hoặc không đúng chất lượng đã cam kết.',
          'Được yêu cầu đổi trả, hoàn tiền hoặc bồi thường khi có căn cứ hợp pháp.',
          'Được bảo vệ thông tin cá nhân và thực hiện quyền đối với dữ liệu theo quy định.',
          'Được gửi phản ánh, khiếu nại hoặc yêu cầu cơ quan có thẩm quyền giải quyết tranh chấp.',
        ] },
        { h3: '2.2. Nghĩa vụ của khách hàng' },
        'Khách hàng có trách nhiệm:',
        { ul: [
          'Cung cấp thông tin đặt hàng và giao nhận chính xác.',
          'Kiểm tra tên sản phẩm, khối lượng, số lượng và tổng chi phí trước khi xác nhận đơn.',
          'Thanh toán đầy đủ các khoản tiền đã được xác nhận hợp lệ.',
          'Phối hợp nhận và kiểm tra hàng hóa.',
          'Bảo quản, sử dụng gạo theo hướng dẫn trên bao bì.',
          'Cung cấp thông tin trung thực khi gửi yêu cầu đổi trả, hoàn tiền hoặc khiếu nại.',
          'Không sử dụng website hoặc chương trình ưu đãi để thực hiện hành vi gian lận, trục lợi hoặc vi phạm pháp luật.',
        ] },
      ] },
      { h: '3. Trách nhiệm của các bên liên quan', blocks: [
        'Đơn vị vận chuyển có trách nhiệm tiếp nhận, bảo quản và giao hàng theo điều kiện đã thỏa thuận. Đơn vị sản xuất, đóng gói có trách nhiệm thực hiện những công việc trong phạm vi hợp tác và quy định liên quan đến chất lượng, an toàn thực phẩm.',
        'Đối với chương trình bảo hiểm, đơn vị bảo hiểm chịu trách nhiệm xác nhận hồ sơ, xác định hiệu lực và giải quyết quyền lợi theo hợp đồng, thể lệ và quy định pháp luật. Chúng tôi có trách nhiệm phối hợp với các đơn vị liên quan để thực hiện những nghĩa vụ đã cam kết với khách hàng.',
      ] },
      { h: '4. Thông tin liên hệ', blocks: [
        '**CÔNG TY CỔ PHẦN XUẤT NHẬP KHẨU ĐẦU TƯ THƯƠNG MẠI DỊCH VỤ VIỆT CAM**',
        { ul: [
          'Website: https://www.vtvvietcam.vn/',
          'Trụ sở: Số 69 đường số 1 (KDC City Land), Phường Hạnh Thông, Thành phố Hồ Chí Minh.',
          'Hotline: 0333 992 369.',
          'Email: vietcam.office@gmail.com.',
        ] },
      ] },
    ],
  },
};
