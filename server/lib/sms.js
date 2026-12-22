// Gửi tin nhắn OTP qua eSMS.vn (tin CSKH có brandname).
//
// Cấu hình trong Admin → Tích hợp API → eSMS (app_settings, khoá 'sms'; ApiKey / SecretKey mã hoá, xem secret-box.js):
//   apiKey, secretKey    khoá API eSMS (esms.vn → Quản lý API)
//   brandname            brandname đã đăng ký với eSMS (vd. VIETCAM). Tài khoản mới có sẵn brandname thử
//                        "Baotrixemay" — chỉ gửi được đúng mẫu tin thử của eSMS (BAOTRIXEMAY_TEMPLATE).
//   template             nội dung tin, {code} = mã OTP. PHẢI trùng mẫu CSKH đã đăng ký với eSMS (sai mẫu → lỗi 146).
//   sandbox              chế độ thử của eSMS: không gửi thật, không tính phí.
// Chưa cấu hình trong admin → dùng biến môi trường ESMS_API_KEY, ESMS_SECRET_KEY, ESMS_BRANDNAME, ESMS_OTP_TEMPLATE,
// ESMS_SANDBOX=1.
// OTP_DEV_MODE=1: CHỈ dùng khi chạy thử ở máy — không gửi SMS, trả mã OTP về trình duyệt (bị bỏ qua trên production).

import { openSecret } from './secret-box.js';

const BASE = 'https://rest.esms.vn/MainService.svc/json/';
export const DEFAULT_TEMPLATE = '{code} la ma xac nhan dang ky bao hiem Bao Minh tai Viet Cam. Ma co hieu luc 5 phut.';
/** Mẫu tin thử eSMS cấp sẵn cho brandname "Baotrixemay" (tài khoản chưa đăng ký brandname riêng). */
export const BAOTRIXEMAY_TEMPLATE = '{code} la ma xac minh dang ky Baotrixemay cua ban';

/** Mã lỗi eSMS hay gặp → câu dễ hiểu cho admin. */
const ESMS_ERRORS = {
  99: 'Lỗi không xác định từ eSMS',
  101: 'ApiKey hoặc SecretKey không đúng',
  102: 'Tài khoản eSMS đã bị khoá',
  103: 'Tài khoản eSMS không đủ tiền, cần nạp thêm',
  104: 'Brandname không tồn tại hoặc đã bị huỷ',
  118: 'Loại tin nhắn không hợp lệ',
  124: 'Trùng mã yêu cầu (RequestId)',
  146: 'Nội dung tin chưa khớp mẫu đã đăng ký với eSMS',
};

export function esmsErrorText(code) {
  return ESMS_ERRORS[Number(code)] || ('eSMS báo lỗi ' + code);
}

// ---------------------------------------------------------------- cấu hình

let cache = { at: 0, value: null };

export function clearSmsCache() {
  cache = { at: 0, value: null };
}

export async function loadSmsSettings(env) {
  try {
    const row = await env.DB.prepare("SELECT value, updated_at, updated_by FROM app_settings WHERE key = 'sms'").first();
    if (!row) return null;
    const value = JSON.parse(row.value);
    return value && typeof value === 'object' ? { ...value, updatedAt: Number(row.updated_at || 0), updatedBy: row.updated_by || '' } : null;
  } catch (_) {
    return null;
  }
}

/** Cấu hình đang áp dụng: { apiKey, secretKey, brandname, template, sandbox, source }. `override`: bản chưa lưu (nút Thử). */
export async function resolveSms(env, override) {
  if (!override && cache.value && Date.now() - cache.at < 30_000) return cache.value;
  const saved = override || (await loadSmsSettings(env));
  let out;
  if (saved && (saved.apiKey || saved.plainApiKey)) {
    out = {
      apiKey: saved.plainApiKey || openSecret(env, saved.apiKey),
      secretKey: saved.plainSecretKey || openSecret(env, saved.secretKey),
      brandname: String(saved.brandname || ''),
      template: String(saved.template || '') || DEFAULT_TEMPLATE,
      sandbox: Boolean(saved.sandbox),
      source: 'admin',
    };
  } else {
    out = {
      apiKey: env.ESMS_API_KEY || '',
      secretKey: env.ESMS_SECRET_KEY || '',
      brandname: env.ESMS_BRANDNAME || '',
      template: env.ESMS_OTP_TEMPLATE || DEFAULT_TEMPLATE,
      sandbox: Boolean(env.ESMS_SANDBOX),
      source: env.ESMS_API_KEY ? 'env' : 'none',
    };
  }
  if (!override) cache = { at: Date.now(), value: out };
  return out;
}

/** 'live' | 'sandbox' | 'dev' | 'off'. */
export async function smsMode(env, config) {
  const cfg = config || (await resolveSms(env));
  if (cfg.apiKey && cfg.secretKey && cfg.brandname) return cfg.sandbox ? 'sandbox' : 'live';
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

/** Nội dung tin OTP theo mẫu (thay {code}). */
export function otpContent(cfg, code) {
  return String(cfg.template || DEFAULT_TEMPLATE).replace('{code}', code);
}

async function esmsCall(path, init) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(BASE + path, { ...init, signal: controller.signal });
    return await res.json().catch(() => ({}));
  } finally {
    clearTimeout(timer);
  }
}

/** Số dư + brandname của tài khoản eSMS (kiểm tra khoá). */
export async function esmsAccount(cfg) {
  const auth = encodeURIComponent(cfg.apiKey) + '/' + encodeURIComponent(cfg.secretKey);
  try {
    const [balance, brands] = await Promise.all([
      esmsCall('GetBalance/' + auth, { method: 'GET' }),
      esmsCall('GetListBrandname/' + auth, { method: 'GET' }),
    ]);
    if (String(balance.CodeResponse) !== '100') return { ok: false, error: esmsErrorText(balance.CodeResponse || 99) };
    const list = Array.isArray(brands.ListBrandName) ? brands.ListBrandName : [];
    return {
      ok: true,
      balance: Number(balance.Balance || 0),
      brandnames: list.map((b) => ({ name: String(b.Brandname || ''), type: Number(b.Type || 0) })).filter((b) => b.name),
    };
  } catch (error) {
    return { ok: false, error: error && error.name === 'AbortError' ? 'eSMS không trả lời kịp' : 'Không kết nối được eSMS' };
  }
}

/**
 * Trạng thái phát tin của một SMSID. eSMS trả CodeResult 100 ngay khi NHẬN lệnh; nhà mạng có thể từ chối phát sau đó
 * (vd. brandname thử chỉ phát tới một số số điện thoại) — khi đó tin không đến và không bị trừ tiền.
 * Trả { state: 'pending' | 'delivered' | 'failed', network, price }.
 */
export async function esmsDeliveryStatus(cfg, smsId) {
  const q = '?RefId=' + encodeURIComponent(smsId) + '&ApiKey=' + encodeURIComponent(cfg.apiKey) + '&SecretKey=' + encodeURIComponent(cfg.secretKey);
  try {
    const [status, receivers] = await Promise.all([
      esmsCall('GetSendStatus' + q, { method: 'GET' }),
      esmsCall('GetSmsReceiverStatus_get' + q, { method: 'GET' }).catch(() => ({})),
    ]);
    if (String(status.CodeResponse) !== '100') return { state: 'pending', network: '', price: 0 };
    const rec = Array.isArray(receivers.ReceiverList) ? receivers.ReceiverList[0] : null;
    const network = rec ? String(rec.NetworkName || '') : '';
    const state = Number(status.SendSuccess) > 0 ? 'delivered' : Number(status.SendFailed) > 0 ? 'failed' : 'pending';
    return { state, network, price: Number(status.TotalPrice) || 0 };
  } catch {
    return { state: 'pending', network: '', price: 0 };
  }
}

/** Gửi mã OTP. Trả { ok: true, smsId } hoặc { ok: false, error, message }. Chế độ 'dev' không gửi gì. */
export async function sendOtpSms(env, phone, code, requestId, opts = {}) {
  const cfg = opts.config || (await resolveSms(env));
  const mode = await smsMode(env, cfg);
  if (mode === 'dev') return { ok: true, smsId: 'dev' };
  if (mode === 'off') return { ok: false, error: 'sms_not_configured', message: 'Chưa cấu hình eSMS' };
  const content = otpContent(cfg, code);
  try {
    const data = await esmsCall('SendMultipleMessage_V4_post_json/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ApiKey: cfg.apiKey,
        SecretKey: cfg.secretKey,
        Phone: phone,
        Content: content,
        Brandname: cfg.brandname,
        SmsType: '2',
        IsUnicode: /[^\x00-\x7f]/.test(content) ? '1' : '0',
        Sandbox: mode === 'sandbox' ? '1' : '0',
        RequestId: String(requestId || '').slice(0, 50),
      }),
    });
    if (String(data.CodeResult) === '100') return { ok: true, smsId: String(data.SMSID || '') };
    console.error('[esms] gửi OTP thất bại', data.CodeResult, data.ErrorMessage);
    return { ok: false, error: 'esms_' + (data.CodeResult || 'unknown'), message: esmsErrorText(data.CodeResult || 99) + (data.ErrorMessage ? ' — ' + data.ErrorMessage : '') };
  } catch (error) {
    console.error('[esms] lỗi kết nối', error && error.message);
    return { ok: false, error: 'esms_network', message: 'Không kết nối được eSMS' };
  }
}
