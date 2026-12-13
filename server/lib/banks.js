// Danh sách ngân hàng hỗ trợ chuyển khoản / VietQR (mã BIN NAPAS) — lấy từ https://api.vietqr.io/v2/banks
// (transferSupported = 1), bỏ ví điện tử. Đây là dữ liệu tham chiếu chuẩn của NAPAS, không phải chính sách
// kinh doanh: tài khoản nhận tiền cụ thể do Admin nhập trong Cài đặt → Thanh toán (bảng bank_accounts).
//
// buildVietQr(): chuỗi QR theo chuẩn EMVCo / NAPAS VietQR (QR động có số tiền + nội dung chuyển khoản).

export const BANKS = [
  ['970436', 'VCB', 'Vietcombank', 'Ngân hàng TMCP Ngoại Thương Việt Nam'],
  ['970415', 'ICB', 'VietinBank', 'Ngân hàng TMCP Công thương Việt Nam'],
  ['970418', 'BIDV', 'BIDV', 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam'],
  ['970405', 'VBA', 'Agribank', 'Ngân hàng Nông nghiệp và Phát triển Nông thôn Việt Nam'],
  ['970422', 'MB', 'MBBank', 'Ngân hàng TMCP Quân đội'],
  ['970407', 'TCB', 'Techcombank', 'Ngân hàng TMCP Kỹ thương Việt Nam'],
  ['970416', 'ACB', 'ACB', 'Ngân hàng TMCP Á Châu'],
  ['970432', 'VPB', 'VPBank', 'Ngân hàng TMCP Việt Nam Thịnh Vượng'],
  ['970423', 'TPB', 'TPBank', 'Ngân hàng TMCP Tiên Phong'],
  ['970403', 'STB', 'Sacombank', 'Ngân hàng TMCP Sài Gòn Thương Tín'],
  ['970437', 'HDB', 'HDBank', 'Ngân hàng TMCP Phát triển Thành phố Hồ Chí Minh'],
  ['970448', 'OCB', 'OCB', 'Ngân hàng TMCP Phương Đông'],
  ['970441', 'VIB', 'VIB', 'Ngân hàng TMCP Quốc tế Việt Nam'],
  ['970443', 'SHB', 'SHB', 'Ngân hàng TMCP Sài Gòn - Hà Nội'],
  ['970426', 'MSB', 'MSB', 'Ngân hàng TMCP Hàng Hải'],
  ['970431', 'EIB', 'Eximbank', 'Ngân hàng TMCP Xuất Nhập khẩu Việt Nam'],
  ['970449', 'LPB', 'LPBank', 'Ngân hàng TMCP Lộc Phát Việt Nam'],
  ['970440', 'SEAB', 'SeABank', 'Ngân hàng TMCP Đông Nam Á'],
  ['970454', 'VCCB', 'VietCapitalBank', 'Ngân hàng TMCP Bản Việt'],
  ['970429', 'SCB', 'SCB', 'Ngân hàng TMCP Sài Gòn'],
  ['970452', 'KLB', 'KienLongBank', 'Ngân hàng TMCP Kiên Long'],
  ['970428', 'NAB', 'NamABank', 'Ngân hàng TMCP Nam Á'],
  ['970409', 'BAB', 'BacABank', 'Ngân hàng TMCP Bắc Á'],
  ['970425', 'ABB', 'ABBANK', 'Ngân hàng TMCP An Bình'],
  ['970412', 'PVCB', 'PVcomBank', 'Ngân hàng TMCP Đại Chúng Việt Nam'],
  ['970419', 'NCB', 'NCB', 'Ngân hàng TMCP Quốc Dân'],
  ['970427', 'VAB', 'VietABank', 'Ngân hàng TMCP Việt Á'],
  ['970430', 'PGB', 'PGBank', 'Ngân hàng TMCP Thịnh vượng và Phát triển'],
  ['970433', 'VIETBANK', 'VietBank', 'Ngân hàng TMCP Việt Nam Thương Tín'],
  ['970438', 'BVB', 'BaoVietBank', 'Ngân hàng TMCP Bảo Việt'],
  ['970400', 'SGICB', 'SaigonBank', 'Ngân hàng TMCP Sài Gòn Công Thương'],
  ['970414', 'MBV', 'MBV', 'Ngân hàng TNHH MTV Việt Nam Hiện Đại'],
  ['970444', 'CBB', 'CBBank', 'Ngân hàng TNHH MTV Ngoại thương Công nghệ số'],
  ['970446', 'COOPBANK', 'COOPBANK', 'Ngân hàng Hợp tác xã Việt Nam'],
  ['546034', 'CAKE', 'CAKE', 'Ngân hàng số CAKE by VPBank'],
  ['546035', 'Ubank', 'Ubank', 'Ngân hàng số Ubank by VPBank'],
  ['963388', 'TIMO', 'Timo', 'Ngân hàng số Timo by Ban Viet Bank'],
  ['971133', 'PVDB', 'PVcomBank Pay', 'Ngân hàng số PVcomBank'],
  ['970424', 'SHBVN', 'ShinhanBank', 'Ngân hàng TNHH MTV Shinhan Việt Nam'],
  ['970434', 'IVB', 'IndovinaBank', 'Ngân hàng TNHH Indovina'],
  ['970457', 'WVN', 'Woori', 'Ngân hàng TNHH MTV Woori Việt Nam'],
  ['422589', 'CIMB', 'CIMB', 'Ngân hàng TNHH MTV CIMB Việt Nam'],
  ['668888', 'KBank', 'KBank', 'Ngân hàng Đại chúng TNHH Kasikornbank'],
  ['970462', 'KBHN', 'KookminHN', 'Ngân hàng Kookmin - Chi nhánh Hà Nội'],
  ['970463', 'KBHCM', 'KookminHCM', 'Ngân hàng Kookmin - Chi nhánh TP. Hồ Chí Minh'],
].map(([bin, code, shortName, name]) => ({ bin, code, shortName, name }));

const BY_CODE = new Map(BANKS.map((b) => [b.code, b]));
export const bankByCode = (code) => BY_CODE.get(String(code || '')) || null;

function tlv(id, value) {
  const v = String(value);
  return id + String(v.length).padStart(2, '0') + v;
}

/** CRC16-CCITT (false): init 0xFFFF, đa thức 0x1021 — trường 63 của chuẩn EMVCo. */
function crc16(text) {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    crc ^= text.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j += 1) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Nội dung chuyển khoản trong QR: chỉ chữ / số / khoảng trắng không dấu (ứng dụng ngân hàng hay bỏ ký tự khác). */
export function transferContent(text) {
  return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9 ]/g, '').trim().slice(0, 25);
}

/**
 * Chuỗi VietQR động: { bin, accountNumber, amount, content }.
 * 00 phiên bản · 01 QR động (12) · 38 thông tin chuyển nhanh NAPAS 247 (GUID A000000727, BIN, số TK, QRIBFTTA)
 * · 53 tiền tệ 704 · 54 số tiền · 58 quốc gia VN · 62/08 nội dung · 63 CRC.
 */
export function buildVietQr({ bin, accountNumber, amount, content }) {
  const beneficiary = tlv('00', bin) + tlv('01', accountNumber);
  const merchant = tlv('00', 'A000000727') + tlv('01', beneficiary) + tlv('02', 'QRIBFTTA');
  let payload = tlv('00', '01') + tlv('01', '12') + tlv('38', merchant) + tlv('53', '704');
  if (amount > 0) payload += tlv('54', String(Math.round(amount)));
  payload += tlv('58', 'VN');
  const info = transferContent(content);
  if (info) payload += tlv('62', tlv('08', info));
  payload += '6304';
  return payload + crc16(payload);
}
