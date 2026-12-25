// Bảo hiểm MIC An Tâm (chương trình bảo hiểm tặng của Việt Cam) — nội dung theo tài liệu chủ dự án gửi 25/12/2026.
// Bảng quyền lợi trong tài liệu còn đóng dấu bản nháp: khi MIC chốt bản chính thức, sửa ở đây.

export const MIC_NAME = 'Bảo hiểm MIC An Tâm';

export const MIC_BENEFITS: { key: string; title: string; amount: string }[] = [
  { key: '1', title: 'Tử vong, thương tật toàn bộ vĩnh viễn do tai nạn', amount: '30.000.000 đồng' },
  { key: '2', title: 'Thương tật bộ phận vĩnh viễn do tai nạn', amount: 'Theo tỷ lệ trong Bảng tỷ lệ trả tiền thương tật' },
  { key: '3', title: 'Thương tật toàn bộ vĩnh viễn không do tai nạn', amount: '30.000.000 đồng' },
];

export const MIC_ELIGIBILITY: string[] = [
  'Là công dân Việt Nam, hoặc người nước ngoài đang cư trú hợp pháp tại Việt Nam.',
  'Từ 15 ngày tuổi đến 65 tuổi vào ngày bắt đầu bảo hiểm.',
  'Không bị bệnh tâm thần, bệnh phong, bệnh/hội chứng Down, tự kỷ.',
  'Không bị thương tật vĩnh viễn từ 50% trở lên.',
  'Không đang trong tình trạng hôn mê, sống thực vật.',
  'Không bị ung thư, không đang trong quá trình điều trị ốm đau, bệnh tật, thương tật.',
];

export const MIC_TREATMENT_NOTE =
  '“Đang điều trị” là đang điều trị nội trú. Không tính các trường hợp thông thường: sinh con không biến chứng; cúm, cảm lạnh theo mùa; '
  + 'viêm dạ dày cấp; viêm ruột thừa cấp; viêm amidan cấp; nhiễm trùng đường tiết niệu; bệnh tả, thương hàn, sốt xuất huyết đã điều trị '
  + 'và hồi phục hoàn toàn; hoặc chỉ dùng thực phẩm bổ sung sức khỏe tổng quát.';

export const MIC_COMMITMENTS: string[] = [
  'Tôi cam đoan Người được bảo hiểm đáp ứng đủ các điều kiện tham gia MIC An Tâm nêu trên.',
  'Những thông tin tôi kê khai là đầy đủ và trung thực. Nếu Người được bảo hiểm là người khác, tôi đã được người đó (hoặc cha mẹ, người giám hộ) đồng ý cho khai thông tin.',
  'Tôi đồng ý để Việt Cam chuyển thông tin này cho MIC nhằm cấp Giấy chứng nhận và giải quyết quyền lợi bảo hiểm.',
];
