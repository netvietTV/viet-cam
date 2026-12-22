// Gửi tin nhắn OTP qua eSMS.vn (tin CSKH có brandname).
//
// Biến môi trường:
//   ESMS_API_KEY, ESMS_SECRET_KEY   khoá API eSMS                                              [bắt buộc để gửi thật]
//   ESMS_BRANDNAME                  brandname đã đăng ký với eSMS (vd. VIETCAM)                 [bắt buộc để gửi thật]
//   ESMS_OTP_TEMPLATE               nội dung tin, {code} = mã OTP. PHẢI trùng mẫu CSKH đã đăng ký với eSMS
//                                   (sai mẫu → eSMS trả lỗi 146). Mặc định xem DEFAULT_TEMPLATE.
//   ESMS_SANDBOX=1                  gửi ở chế độ thử của eSMS (không gửi thật, không tính phí)
//   OTP_DEV_MODE=1                  CHỈ dùng khi chạy thử ở máy: không gửi SMS, trả mã OTP về trình duyệt.
//                                   Không bao giờ bật trên Vercel production (bị bỏ qua khi VERCEL_ENV=production).

const ENDPOINT = 'https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/';
const DEFAULT_TEMPLATE = '{code} la ma xac nhan dang ky bao hiem Bao Minh tai Viet Cam. Ma co hieu luc 5 phut.';

export function smsMode(env) {
  if (env.ESMS_API_KEY && env.ESMS_SECRET_KEY && env.ESMS_BRANDNAME) return env.ESMS_SANDBOX ? 'sandbox' : 'live';
  if (env.OTP_DEV_MODE) return 'dev';
  return 'off';
}

/** 0912345678 / +84912345678 / 84912345678 → 0912345678; sai → ''. */
export function normalizeVnPhone(value) {
  let v = String(value || '').replace(/[\s.()-]/g, '');
  if (v.startsWith('+84')) v = '0' + v.slice(3);
  else if (/^84\d{9}$/.test(v)) v = '0' + v.slice(2);
  return /^0\d{9}$/.test(v) ? v : '';
}

/** Gửi mã OTP. Trả { ok: true, smsId } hoặc { ok: false, error }. Chế độ 'dev' không gửi gì. */
export async function sendOtpSms(env, phone, code, requestId) {
  const mode = smsMode(env);
  if (mode === 'dev') return { ok: true, smsId: 'dev' };
  if (mode === 'off') return { ok: false, error: 'sms_not_configured' };
  const content = String(env.ESMS_OTP_TEMPLATE || DEFAULT_TEMPLATE).replace('{code}', code);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ApiKey: env.ESMS_API_KEY,
        SecretKey: env.ESMS_SECRET_KEY,
        Phone: phone,
        Content: content,
        Brandname: env.ESMS_BRANDNAME,
        SmsType: '2',
        IsUnicode: /[^\x00-\x7f]/.test(content) ? '1' : '0',
        Sandbox: mode === 'sandbox' ? '1' : '0',
        RequestId: String(requestId || '').slice(0, 50),
      }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (String(data.CodeResult) === '100') return { ok: true, smsId: String(data.SMSID || '') };
    console.error('[esms] gửi OTP thất bại', data.CodeResult, data.ErrorMessage);
    return { ok: false, error: 'esms_' + (data.CodeResult || res.status) };
  } catch (error) {
    console.error('[esms] lỗi kết nối', error && error.message);
    return { ok: false, error: 'esms_network' };
  } finally {
    clearTimeout(timer);
  }
}
