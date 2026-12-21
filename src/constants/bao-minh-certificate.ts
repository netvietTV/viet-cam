// Nội dung Giấy chứng nhận bảo hiểm "Bảo hiểm Sức khỏe toàn diện" — mẫu do Bảo Minh Bến Nghé cung cấp
// (file "GIẤY CHỨNG NHẬN BẢO HIỂM-SỨC KHỎE TOÀN DIỆN.docx"), Việt Cam là Bên mua bảo hiểm.
// Chép nguyên văn từ mẫu; dùng chung cho trang giấy chứng nhận của khách (/bao-hiem/giay-chung-nhan/:code)
// và phần "Quyền lợi chi tiết & tóm tắt quy tắc" trên trang thể lệ (/the-le-bao-hiem).
// Đổi mẫu/quy tắc → sửa tại đây.

export const BM_INSURER = {
  name: 'CÔNG TY BẢO MINH BẾN NGHÉ',
  address: '289 đường 3 Tháng 2, phường Vườn Lài, Thành phố Hồ Chí Minh, Việt Nam',
  taxCode: '0300446973-069',
  hotline: '1800-588812',
  phone: '028 2253 6068',
  email: 'ttntram@baominh.com.vn',
};

export const BM_BUYER = {
  name: 'CÔNG TY CỔ PHẦN XUẤT NHẬP KHẨU ĐẦU TƯ THƯƠNG MẠI DỊCH VỤ VIỆT CAM',
  address: 'Số 69 Đường số 1 (KDC CITY LAND), phường Hạnh Thông, Thành phố Hồ Chí Minh, Việt Nam',
  taxCode: '0311243171',
};

export const BM_INTRO =
  'Trên cơ sở Bên mua bảo hiểm đã được cung cấp các điều khoản, quy tắc bảo hiểm, đã được tư vấn, giải thích đầy đủ về sản phẩm bảo hiểm liên quan, bao gồm các điều khoản loại trừ trách nhiệm bảo hiểm, và đã đề nghị giao kết thông qua việc kê khai/xác nhận Bản yêu cầu bảo hiểm, Bảo Minh đồng ý nhận bảo hiểm cho Người được bảo hiểm theo các nội dung dưới đây:';

export const BM_BENEFITS = [
  { key: 'A', label: 'Quyền lợi bảo hiểm A: Tử vong do ốm đau, bệnh tật, thai sản', amount: '20.000.000 đồng/người/vụ', title: 'Tử vong do ốm đau, bệnh tật, thai sản', sum: 20000000 },
  { key: 'B', label: 'Quyền lợi bảo hiểm B: Tử vong, thương tật thân thể do tai nạn', amount: '50.000.000 đồng/người/vụ', title: 'Tử vong, thương tật thân thể do tai nạn', sum: 50000000 },
  { key: 'C', label: 'Quyền lợi bảo hiểm C: Nằm viện, phẫu thuật do ốm đau, bệnh tật, thai sản', amount: '10.000.000 đồng/người/năm', title: 'Nằm viện, phẫu thuật do ốm đau, bệnh tật, thai sản', sum: 10000000 },
];

/** Tên sản phẩm trên poster của Bảo Minh ("Bảo hiểm Chăm sóc sức khỏe"); giấy chứng nhận ghi "Bảo hiểm Sức khỏe toàn diện". */
export const BM_PRODUCT_NAME = 'Bảo hiểm Chăm sóc sức khỏe';
export const BM_WEBSITE = 'baominh.com.vn';

export const BM_RULE_DECISION =
  'Theo Quy tắc Bảo Hiểm sức khỏe toàn diện ban hành kèm theo Quyết định số 0680/2025-BM/CN ngày 10/04/2025 của Tổng Giám đốc Tổng Công ty Cổ phần Bảo Minh.';

export const BM_WAITING_NOTE =
  'Thời gian chờ được tính kể từ Ngày bắt đầu thời hạn bảo hiểm. Đối với các hợp đồng bảo hiểm tái tục liên tục, thời gian chờ được tính từ ngày bắt đầu thời hạn bảo hiểm của hợp đồng bảo hiểm năm đầu tiên.';

export const BM_WAITING: [string, string][] = [
  ['Tai nạn', 'Không áp dụng'],
  ['Bệnh thông thường', '30 ngày'],
  ['Bệnh đặc biệt, bệnh có sẵn', '365 ngày'],
  ['Biến chứng thai sản', '270 ngày'],
  ['Sinh đẻ', '365 ngày'],
];

/** Mục 8 → 17 của giấy chứng nhận (tiêu đề, đoạn văn, danh sách nếu có). */
export const BM_CLAUSES: { h: string; p?: string[]; inline?: string; list?: string[] }[] = [
  { h: 'PHẠM VI ĐỊA LÝ', inline: 'Việt Nam.' },
  { h: 'PHẠM VI VÀ QUYỀN LỢI BẢO HIỂM', inline: 'Áp dụng theo quy định tại quy tắc bảo hiểm đính kèm.' },
  { h: 'ĐIỀU KHOẢN LOẠI TRỪ TRÁCH NHIỆM BẢO HIỂM', inline: 'Áp dụng theo quy định tại quy tắc bảo hiểm đính kèm.' },
  { h: 'NGƯỜI THỤ HƯỞNG', inline: 'Theo luật định' },
  {
    h: 'PHƯƠNG THỨC VÀ THỦ TỤC BỒI THƯỜNG, TRẢ TIỀN BẢO HIỂM',
    p: [
      'Bảo Minh có trách nhiệm giải quyết và chi trả tiền bảo hiểm bằng tiền mặt hoặc chuyển khoản trong vòng 15 ngày kể từ ngày nhận được hồ sơ yêu cầu bồi thường đầy đủ, hợp lệ.',
      'Thủ tục bồi thường, trả tiền bảo hiểm: Theo quy định về giải quyết yêu cầu bồi thường bảo hiểm tại quy tắc đính kèm và các phụ lục (nếu có).',
    ],
  },
  {
    h: 'QUYỀN VÀ NGHĨA VỤ CỦA CÔNG TY BẢO HIỂM VÀ BÊN MUA BẢO HIỂM',
    p: ['Theo quy định về Quyền và Nghĩa vụ của Công ty Bảo Hiểm và Bên mua Bảo Hiểm tại quy tắc đính kèm và quy định của Pháp Luật hiện hành.'],
  },
  { h: 'ĐIỀU KHOẢN BẢO VỆ DỮ LIỆU CÁ NHÂN', p: ['Áp dụng theo quy định tại Bản tóm tắt chương trình bảo hiểm đính kèm.'] },
  {
    h: 'ĐIỀU KHOẢN VỀ CUNG CẤP SẢN PHẨM BẢO HIỂM TRÊN MÔI TRƯỜNG MẠNG (Nếu có)',
    p: ['Áp dụng theo quy định tại Điều khoản về cung cấp sản phẩm bảo hiểm trên môi trường mạng đính kèm.'],
  },
  {
    h: 'PHƯƠNG THỨC GIẢI QUYẾT TRANH CHẤP',
    p: [
      'Giấy chứng nhận bảo hiểm này sẽ được điều chỉnh theo luật pháp Việt Nam. Các bên đồng ý quyền tài phán của Việt Nam tại bất kỳ cấp tòa án nào và sẽ tuân thủ tất cả yêu cầu cần thiết của Tòa án.',
      'Hai bên cam kết thực hiện nghiêm chỉnh mọi điều quy định trong Giấy chứng nhận bảo hiểm này và quy tắc bảo hiểm nêu ở trên. Trường hợp có phát sinh tranh chấp mà không giải quyết được bằng đàm phán, hai bên đồng ý chọn Tòa án nhân dân có thẩm quyền xét xử và chấp hành mọi phán quyết của Tòa án.',
      'Giấy chứng nhận bảo hiểm này được lập thành hai (02) bản có giá trị pháp lý như nhau, mỗi bên giữ một (01) bản để thực hiện.',
    ],
  },
  {
    h: 'CÁC ĐIỀU KIỆN CUỐI CÙNG',
    p: [
      'Giấy chứng nhận bảo hiểm này gồm các phần không thể tách rời: Quy tắc bảo hiểm; Bản tóm tắt chương trình bảo hiểm; Hợp đồng bảo hiểm/Giấy chứng nhận bảo hiểm; Bản yêu cầu bảo hiểm; Các phụ lục, sửa đổi bổ sung (nếu có).',
      'Trường hợp có bất kỳ sự mâu thuẫn, không thống nhất nào giữa các điều khoản thì thứ tự ưu tiên áp dụng như sau:',
    ],
    list: [
      'Điều khoản Sửa đổi bổ sung được ký kết tại thời điểm mới nhất.',
      'Giấy chứng nhận bảo hiểm.',
      'Phụ lục đính kèm Giấy chứng nhận bảo hiểm.',
      'Quy tắc bảo hiểm.',
    ],
  },
];

// ---------------- TÓM TẮT QUY TẮC BẢO HIỂM SỨC KHỎE TOÀN DIỆN ----------------

export const BM_ELIGIBILITY = {
  who: 'Là cá nhân có sức khỏe được bảo hiểm theo hợp đồng bảo hiểm.',
  intro: 'Người được bảo hiểm phải đáp ứng các điều kiện tham gia bảo hiểm sau đây:',
  list: [
    'Công dân Việt Nam, người nước ngoài cư trú tại Việt Nam từ đủ 15 ngày tuổi đến 65 tuổi tại thời điểm bắt đầu hiệu lực bảo hiểm.',
    'Trường hợp người dưới 06 tuổi phải tham gia bảo hiểm cùng hợp đồng với bố và/hoặc mẹ và mức trách nhiệm tương đương hoặc thấp hơn chương trình của bố/mẹ.',
    'Người được bảo hiểm không rời khỏi Việt Nam liên tiếp hơn 180 ngày.',
    'Không bị thương tật vĩnh viễn từ 50% trở lên.',
    'Không bị bệnh tâm thần, phong.',
    'Không có tiền sử hoặc không đang bị bệnh ung thư.',
    'Không đang trong thời gian điều trị thương tật, bệnh tật.',
  ],
};

export const BM_TERM =
  'Thời hạn bảo hiểm được tính từ thời điểm Bảo Minh bắt đầu nhận bảo hiểm đến khi kết thúc bảo hiểm, căn cứ theo thỏa thuận giữa Bên mua bảo hiểm và Bảo Minh, được quy định cụ thể trong Hợp đồng bảo hiểm, tối đa không quá 01 (một) năm trong mọi trường hợp.';

export const BM_PREMIUM_TERM = 'Được quy định chi tiết tại Hợp đồng bảo hiểm.';

export const BM_SCOPE_INTRO = 'Tùy theo quy định cụ thể trên Hợp đồng bảo hiểm, Bảo Minh sẽ chi trả một, một số hoặc toàn bộ các quyền lợi sau:';

/** Bảng quyền lợi chi tiết: mỗi nhóm có giới hạn và các dòng [rủi ro, cơ sở bồi thường]; cơ sở có thể tách 2 cột (≤ 50 triệu / > 50 triệu). */
export type BmScopeRow = { risk: string; basis?: string; low?: { h: string; list: string[] }; high?: { h: string; list: string[] } };
export const BM_SCOPE: { title: string; limit: string; rows: BmScopeRow[]; after?: string }[] = [
  {
    title: '1. Quyền lợi bảo hiểm A',
    limit: 'Giới hạn bảo hiểm/người/vụ',
    rows: [{ risk: 'Tử vong do ốm đau, bệnh tật, thai sản', basis: '100% Số tiền bảo hiểm' }],
  },
  {
    title: '2. Quyền lợi bảo hiểm B',
    limit: 'Giới hạn bảo hiểm/người/vụ',
    rows: [
      { risk: 'Tử vong, thương tật toàn bộ vĩnh viễn do tai nạn', basis: '100% Số tiền bảo hiểm' },
      {
        risk: 'Thương tật bộ phận vĩnh viễn do tai nạn',
        basis: 'Theo tỷ lệ phần trăm trên Số tiền bảo hiểm theo Bảng tỷ lệ trả tiền bảo hiểm thương tật do Bảo Minh ban hành kèm theo Quy tắc bảo hiểm',
      },
      {
        risk: 'Thương tật tạm thời do tai nạn',
        low: {
          h: 'Số tiền bảo hiểm nhỏ hơn hoặc bằng 50 triệu đồng/người/vụ:',
          list: ['Theo tỷ lệ phần trăm trên Số tiền bảo hiểm theo Bảng tỷ lệ trả tiền bảo hiểm thương tật do Bảo Minh ban hành kèm theo Quy tắc bảo hiểm'],
        },
        high: {
          h: 'Số tiền bảo hiểm lớn hơn 50 triệu đồng/người/vụ:',
          list: [
            'Thanh toán chi phí y tế thực tế (vận chuyển, phẫu thuật, thuốc, viện phí,..).',
            'Trợ cấp 0,1% số tiền bảo hiểm/ngày nằm viện, tối đa 180 ngày.',
            'Tổng số tiền không vượt quá tỷ lệ phần trăm thương tật tương ứng quy định tại Bảng tỷ lệ trả tiền bảo hiểm thương tật do Bảo Minh ban hành kèm theo Quy tắc bảo hiểm.',
          ],
        },
      },
    ],
    after: 'Nếu người được bảo hiểm tử vong do tai nạn đã được bảo hiểm trong vòng 1 năm, Bảo Minh sẽ trả phần chênh lệch giữa số tiền bảo hiểm và số tiền đã thanh toán trước đó.',
  },
  {
    title: '3. Quyền lợi bảo hiểm C',
    limit: 'Giới hạn bảo hiểm/người/năm',
    rows: [
      {
        risk: 'Nằm viện, phẫu thuật do ốm đau, bệnh tật, thai sản',
        low: {
          h: 'Số tiền bảo hiểm nhỏ hơn hoặc bằng 50 triệu đồng/người/năm:',
          list: [
            'Nằm viện (không phải bệnh viện đông y): 0,5% STBH/ngày, tối đa 60 ngày/năm.',
            'Nằm viện tại bệnh viện đông y: 0,2% STBH/ngày, tối đa 150 ngày/năm.',
            'Phẫu thuật: ngoài quyền lợi bảo hiểm nằm viện nêu trên, trả tỷ lệ phần trăm số tiền bảo hiểm tương ứng với từng loại phẫu thuật quy định tại Bảng tỷ lệ trả tiền phẫu thuật do Bảo Minh ban hành kèm theo Quy tắc bảo hiểm.',
          ],
        },
        high: {
          h: 'Số tiền bảo hiểm lớn hơn 50 triệu đồng/người/năm:',
          list: [
            'Nằm viện (không phải bệnh viện đông y): Chi phí y tế thực tế, tối đa 0,5% STBH/ngày, tối đa 60 ngày/năm.',
            'Nằm viện tại bệnh viện đông y: Chi phí y tế thực tế, tối đa 0,2% STBH/ngày, tối đa 150 ngày/năm.',
            'Phẫu thuật: ngoài quyền lợi bảo hiểm nằm viện nêu trên, trả chi phí y tế thực tế phát sinh, không vượt quá tỷ lệ phần trăm STBH tương ứng với từng loại phẫu thuật quy định tại Bảng tỷ lệ trả tiền phẫu thuật do Bảo Minh ban hành kèm theo Quy tắc bảo hiểm.',
          ],
        },
      },
    ],
  },
];

export const BM_SCOPE_NOTE =
  'Chi tiết quyền lợi bảo hiểm, điều kiện nhận quyền lợi được nêu tại Chương II Phạm vi bảo hiểm, quyền lợi bảo hiểm của Quy tắc bảo hiểm.';

export const BM_SUMMARY_RULE =
  'Áp dụng quy tắc bảo hiểm Bảo hiểm Sức khỏe toàn diện ban hành kèm theo Quyết định số 0680/2025-BM/CN ngày 10/04/2025 của Tổng Giám đốc Tổng Công ty Cổ phần Bảo Minh.';

export const BM_EXCLUSIONS_INTRO =
  'Bảo Minh không chịu trách nhiệm chi trả tiền bảo hiểm đối với những rủi ro, điều kiện, các hành động, nguyên nhân, bệnh, phương pháp điều trị như được liệt kê sau đây và các chi phí phát sinh liên quan hay hậu quả của chúng:';

export const BM_EXCLUSIONS: (string | { text: string; sub: string[] })[] = [
  'Hành động cố ý gây thiệt hại của Người được bảo hiểm/Bên mua bảo hiểm/Người thụ hưởng.',
  {
    text: 'Các hành vi vi phạm của Người được bảo hiểm là nguyên nhân trực tiếp dẫn tới sự kiện bảo hiểm, bao gồm:',
    sub: [
      'Vi phạm quy định pháp luật.',
      'Vi phạm tiêu chuẩn, quy chuẩn về an toàn giao thông, an toàn vệ sinh lao động của cơ quan có thẩm quyền hoặc cơ quan, tổ chức, đơn vị.',
      'Điểm loại trừ này không áp dụng với trường hợp người được bảo hiểm điều khiển phương tiện giao thông mà trong máu hoặc hơi thở có nồng độ cồn dưới mức quy định tại khoản 4 điều 14 tại quy tắc này.',
    ],
  },
  'Người được bảo hiểm bị ảnh hưởng bởi rượu, bia, ma túy hoặc các chất kích thích, các chất gây nghiện khác là nguyên nhân dẫn đến sự kiện bảo hiểm (trừ khi sử dụng thuốc hoặc chất gây mê theo chỉ dẫn của Bác sĩ).',
  'Người được bảo hiểm điều khiển phương tiện giao thông mà trong máu hoặc hơi thở có nồng độ cồn vượt quá 0,25 miligam/1 lít khí thở hoặc vượt quá 50 miligam/100 mililit máu (tương đương 10,9 mmol/L); sử dụng ma túy và chất kích thích bị cấm theo quy định của pháp luật.',
  'Người được bảo hiểm tham gia đánh nhau trừ khi được xác nhận đó là hành động tự vệ/phòng vệ chính đáng.',
  'Người được bảo hiểm điều trị hoặc sử dụng thuốc không theo sự chỉ dẫn của cơ sở y tế/bác sĩ điều trị. Các chi phí điều trị bất hợp lý, không cần thiết về mặt y tế, các chi phí theo yêu cầu của Người được bảo hiểm.',
  'Đột tử hoặc tử vong không rõ nguyên nhân hoặc bị tử vong mà không thể xác định được nguyên nhân tử vong vì bất cứ lý do nào.',
  'Khám/điều trị tai nạn, ốm đau, bệnh tật hoặc thai sản và chỉ định phẫu thuật có từ trước ngày bắt đầu thời hạn bảo hiểm.',
  'Việc điều trị tại các trung tâm điều dưỡng, khu điều dưỡng trong bệnh viện, trung tâm dưỡng lão, suối nước nóng, suối nước khoáng.',
  'Kiểm tra và khám sức khỏe bao gồm kiểm tra sức khỏe tổng quát/định kỳ mà không liên quan đến việc điều trị ốm đau, bệnh tật, khám kiểm tra phụ khoa/nam khoa, khám thai định kỳ, tiêm chủng/uống vắc xin và thuốc chủng ngừa, tầm soát, sàng lọc, khám sức khỏe trước khi đi du lịch hoặc đi làm.',
  'Phương pháp điều trị chưa được khoa học công nhận hoặc điều trị thử nghiệm.',
  'Bệnh bẩm sinh, bệnh di truyền, khuyết tật bẩm sinh, dị tật bẩm sinh, các bệnh dị dạng về gen và mọi biến chứng, hậu quả liên quan đến những bệnh này.',
  'Các hình thức điều trị thẩm mỹ, điều trị cân nặng, giải phẫu thẩm mỹ hoặc phẫu thuật tạo hình thẩm mỹ, chỉnh hình thẩm mỹ, phục hồi chức năng, kế hoạch hóa gia đình, nha khoa.',
  'Người được bảo hiểm mắc các bệnh giang mai, lậu, các bệnh lây nhiễm qua đường tình dục, nhiễm vi rút HIV, AIDS, sốt rét, lao và bệnh nghề nghiệp (theo quy định của cơ quan Nhà nước có thẩm quyền).',
  'Toàn bộ chi phí liên quan đến việc mua bán, vận chuyển, bảo dưỡng, lắp ráp, sửa chữa đối với các bộ phận giả, các bộ phận/dụng cụ/thiết bị y tế hỗ trợ điều trị/phẫu thuật.',
  'Vẹo vách ngăn không rõ nguyên nhân, thoát vị bẹn không rõ nguyên nhân, đục thủy tinh thể không rõ nguyên nhân đối với người trên 40 tuổi.',
  'Người được bảo hiểm tham gia các hoạt động hàng không (trừ khi với tư cách là hành khách có vé), các cuộc diễn tập, huấn luyện quân sự, tham gia chiến đấu của các lực lượng vũ trang, tham gia các cuộc thi đấu, các hoạt động thể thao trên không (trừ khi đi lại bằng đường hàng không), các môn thể thao mùa đông, môn thể thao bay lượn, săn bắn, hockey trên băng, nhảy dù, đấu vật, môn bóng ngựa, môn lướt ván, bơi thuyền buồm cách xa bờ 5 km, các cuộc đua (không bao gồm các cuộc đua mang tính chất từ thiện, các cuộc đua mang tính chất nội bộ do công ty tổ chức), leo núi, các môn thể thao thi đấu đối kháng.',
  'Động đất, núi lửa, sóng thần, nhiễm phóng xạ, chiến tranh, nội chiến, khủng bố, đình công, bạo động, dân biến, phiến loạn các hoạt động dân sự hoặc hành động của bất kỳ người cầm đầu của tổ chức nào nhằm lật đổ, đe dọa chính quyền, kiểm soát bằng vũ lực.',
];

export const BM_HONESTY = [
  'Khi giao kết hợp đồng bảo hiểm, bên mua bảo hiểm có trách nhiệm cung cấp đầy đủ, trung thực thông tin liên quan đến người được bảo hiểm cho Bảo Minh.',
  'Khi yêu cầu bồi thường bảo hiểm, Bên mua bảo hiểm/Người được bảo hiểm/Người thụ hưởng có nghĩa vụ thu thập và cung cấp thông tin, chứng từ, tài liệu làm cơ sở giải quyết bồi thường một cách trung thực, chính xác, kịp thời và đầy đủ cho Bảo Minh, đồng thời tạo mọi điều kiện thuận lợi cho Bảo Minh kiểm tra, xác minh rủi ro khi có sự kiện bảo hiểm xảy ra.',
  'Trường hợp bên mua bảo hiểm cố ý cung cấp không đầy đủ thông tin hoặc cung cấp thông tin sai sự thật nhằm giao kết hợp đồng bảo hiểm để được bồi thường, trả tiền bảo hiểm thì Bảo Minh có quyền hủy bỏ hợp đồng bảo hiểm. Bảo Minh không phải bồi thường, trả tiền bảo hiểm và phải hoàn lại phí bảo hiểm cho bên mua bảo hiểm sau khi trừ đi các chi phí hợp lý (nếu có) theo thỏa thuận trong hợp đồng bảo hiểm. Bên mua bảo hiểm phải bồi thường thiệt hại phát sinh cho Bảo Minh (nếu có).',
];

export const BM_DATA = {
  p1: 'Các Bên cam đoan rằng đã hiểu biết rõ và cam kết tuân thủ các quy định pháp luật về bảo vệ dữ liệu cá nhân và Chính sách bảo vệ dữ liệu cá nhân của Bảo Minh.',
  p2: 'Bằng việc cung cấp dữ liệu cá nhân cho Bảo Minh, Bên mua bảo hiểm cam đoan và bảo đảm như sau:',
  list: [
    'Trường hợp Bên mua bảo hiểm là Chủ thể dữ liệu trực tiếp cung cấp dữ liệu cá nhân của mình cho Bảo Minh: Bên mua bảo hiểm cam đoan, bảo đảm và chịu trách nhiệm rằng mình đã nhận được thông báo, đã biết rõ và đồng ý các nội dung quy định tại Chính sách bảo vệ dữ liệu cá nhân của Bảo Minh.',
    'Trường hợp Bên mua bảo hiểm cung cấp dữ liệu cá nhân của Chủ thể dữ liệu khác (bao gồm nhưng không giới hạn: người lao động, người có quan hệ tài chính, người phụ thuộc, người có liên quan theo quy định pháp luật, vợ/chồng, con cái và/hoặc cha mẹ và/hoặc người giám hộ, bạn bè, người được bảo hiểm, người thụ hưởng, người ủy quyền, người được ủy quyền, đối tác, người liên hệ trong các trường hợp khẩn cấp hoặc cá nhân khác của Bên mua bảo hiểm) cho Bảo Minh: Bên mua bảo hiểm cam đoan, bảo đảm và chịu trách nhiệm rằng Bên mua bảo hiểm đã nhận được sự đồng ý hợp pháp của Chủ thể dữ liệu về việc Bên mua bảo hiểm sẽ cung cấp dữ liệu cá nhân cho Bảo Minh, việc Bảo Minh sẽ xử lý dữ liệu cá nhân và các nội dung quy định tại khoản 1 Điều này. Để làm rõ, theo yêu cầu của cơ quan có thẩm quyền và/hoặc bên liên quan khác, Bảo Minh có thể yêu cầu Bên mua bảo hiểm cung cấp bằng chứng của sự đồng ý để chứng minh sự tuân thủ của Bên mua bảo hiểm và của Bảo Minh đối với các nguyên tắc xử lý dữ liệu cá nhân.',
  ],
};

export const BM_RULES_URL = 'https://www.baominh.com.vn/bao-hiem-suc-khoe-toan-dien';
export const BM_SUMMARY_NOTE =
  'LƯU Ý: Đây là tài liệu tóm tắt quy tắc bảo hiểm, các nội dung về phạm vi bảo hiểm, điều kiện điều khoản bảo hiểm, điều khoản loại trừ trách nhiệm bảo hiểm cụ thể được quy định chi tiết trong Quy tắc bảo hiểm sức khỏe toàn diện. Quy tắc bảo hiểm được đăng tải tại website';
