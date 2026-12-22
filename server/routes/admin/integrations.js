// Admin → Tích hợp API (/admin/tich-hop): khoá API + model AI dùng để đọc ảnh CCCD / VNeID và số seri bao bì.
//   GET  /api/admin/integrations              cấu hình hiện tại (khoá luôn che, không bao giờ trả khoá thật)
//   PUT  /api/admin/integrations              lưu { ai: { provider, idModel, serialModel, nexrall: { baseUrl, newApiKey?, clearKey? },
//                                                     anthropic: { newApiKey?, clearKey? } } }
//   POST /api/admin/integrations/ai/models    kiểm tra khoá Nexrall: số dư + danh sách model chat (dùng khoá đã lưu
//                                             hoặc khoá vừa gõ chưa lưu — { provider, nexrall: { baseUrl, newApiKey? } })
//   POST /api/admin/integrations/ai/test      thử đọc một ảnh { kind: 'id'|'serial', image, ai?: <cấu hình chưa lưu> }
//   PUT  … { sms: { newApiKey?, newSecretKey?, clearKeys?, brandname, template, sandbox } }   lưu cấu hình eSMS
//   POST /api/admin/integrations/sms/check    kiểm tra khoá eSMS: số dư + brandname ({ sms?: <chưa lưu> })
//   POST /api/admin/integrations/sms/test     gửi một tin OTP thử { phone, sms? } — tính phí như tin thật (trừ sandbox)
//   POST /api/admin/integrations/sms/status   tin thử đã đến máy chưa { smsId, sms? }
//   PUT  … { mail: { user, newAppPassword?, clearPassword?, fromName } }   lưu Gmail gửi mã OTP qua email
//   PUT  … { otp: { channel: 'sms' | 'email' } }                          kênh gửi mã OTP đăng ký bảo hiểm
//   POST /api/admin/integrations/mail/test    gửi một email mã OTP thử { to, mail? }
// Quyền: phân hệ 'tich-hop' (xem: GET; sửa: PUT/POST). Router ghi nhật ký; audit.js che các ô *ApiKey*.
import { json, bad } from '../../lib/http.js';
import { randomInt } from 'node:crypto';
import {
  BAOTRIXEMAY_TEMPLATE, DEFAULT_TEMPLATE, clearSmsCache, esmsAccount, esmsDeliveryStatus, loadSmsSettings, normalizeVnPhone, otpContent,
  resolveSms, sendOtpSms, smsMode,
} from '../../lib/sms.js';
import { nowSeconds } from '../../lib/admin.js';
import {
  DEFAULT_FROM_NAME, OTP_CHANNELS, clearMailCache, isEmail, loadMailSettings, mailReady, otpChannel, resolveMail, sendOtpEmail,
} from '../../lib/mail.js';
import { maskSecret, openSecret, sealSecret } from '../../lib/secret-box.js';
import {
  AI_PROVIDERS, DEFAULT_MODELS, NEXRALL_BASE_URL, cleanBaseUrl, cleanModel, clearAiCache, loadAiSettings,
  parseImageDataUrl, readIdCard, readSerial, resolveAi,
} from '../../lib/ai-ocr.js';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

function keyInfo(env, block) {
  const plain = block && block.key ? openSecret(env, block.key) : '';
  return { set: Boolean(plain), masked: maskSecret(plain), broken: Boolean(block && block.key && !plain) };
}

async function view(env) {
  const saved = (await loadAiSettings(env)) || {};
  const active = await resolveAi(env);
  return {
    ai: {
      provider: AI_PROVIDERS.includes(saved.provider) ? saved.provider : '',
      idModel: saved.idModel || '',
      serialModel: saved.serialModel || '',
      nexrall: { baseUrl: (saved.nexrall && saved.nexrall.baseUrl) || NEXRALL_BASE_URL, key: keyInfo(env, saved.nexrall) },
      anthropic: { key: keyInfo(env, saved.anthropic) },
      env: { nexrall: Boolean(env.NEXRALL_API_KEY), anthropic: Boolean(env.ANTHROPIC_API_KEY) },
      defaults: DEFAULT_MODELS,
      active: { provider: active.provider, idModel: active.idModel, serialModel: active.serialModel, source: active.source },
      updatedAt: saved.updatedAt || 0,
      updatedBy: saved.updatedBy || '',
    },
    sms: await smsView(env),
    mail: await mailView(env),
    otp: { channel: await otpChannel(env) },
  };
}

// ---------------------------------------------------------------- Gmail (mã OTP qua email)

async function mailView(env) {
  const saved = (await loadMailSettings(env)) || {};
  const plain = saved.appPassword ? openSecret(env, saved.appPassword) : '';
  const active = await resolveMail(env);
  return {
    user: saved.user || '',
    appPassword: { set: Boolean(plain), masked: plain ? '…' + plain.replace(/\s+/g, '').slice(-4) : '', broken: Boolean(saved.appPassword && !plain) },
    fromName: saved.fromName || '',
    env: Boolean(env.GMAIL_USER),
    defaults: { fromName: DEFAULT_FROM_NAME },
    active: { ready: mailReady(active), user: active.user, source: active.source },
    updatedAt: saved.updatedAt || 0,
    updatedBy: saved.updatedBy || '',
  };
}

function mergeMail(env, saved, input) {
  const mail = input && typeof input === 'object' ? input : {};
  const old = saved || {};
  const user = String(mail.user || '').trim().toLowerCase();
  if (user && !isEmail(user)) return { error: 'Địa chỉ Gmail không hợp lệ' };
  const typed = String(mail.newAppPassword || '').replace(/\s+/g, '');
  if (typed && !/^[A-Za-z0-9]{12,32}$/.test(typed)) return { error: 'Mật khẩu ứng dụng gồm 16 chữ cái (Google hiển thị dạng "abcd efgh ijkl mnop")' };
  const fromName = String(mail.fromName || '').trim().slice(0, 60);
  const value = { user, fromName };
  if (!mail.clearPassword) {
    if (typed) { value.appPassword = sealSecret(env, typed); value.plainAppPassword = typed; } else if (old.appPassword) value.appPassword = old.appPassword;
  }
  if (value.appPassword && !user) return { error: 'Nhập địa chỉ Gmail' };
  return { value };
}

async function mailTest(request, env) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const to = String(body.to || '').trim();
  if (!isEmail(to)) return bad('Email nhận thư chưa đúng', 422);
  let config;
  if (body.mail) {
    const merged = mergeMail(env, await loadMailSettings(env), body.mail);
    if (merged.error) return bad(merged.error, 422);
    config = await resolveMail(env, merged.value);
  } else {
    config = await resolveMail(env);
  }
  if (!mailReady(config)) return bad('Nhập địa chỉ Gmail và mật khẩu ứng dụng', 422);
  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  const sent = await sendOtpEmail(env, to, code, { config });
  return json({ ok: sent.ok, code, error: sent.ok ? '' : sent.message || sent.error }, 200, NO_STORE);
}

// ---------------------------------------------------------------- eSMS

async function smsView(env) {
  const saved = (await loadSmsSettings(env)) || {};
  const active = await resolveSms(env);
  const info = (sealed) => {
    const plain = sealed ? openSecret(env, sealed) : '';
    return { set: Boolean(plain), masked: plain ? '…' + plain.slice(-4) : '', broken: Boolean(sealed && !plain) };
  };
  return {
    apiKey: info(saved.apiKey),
    secretKey: info(saved.secretKey),
    brandname: saved.brandname || '',
    template: saved.template || '',
    sandbox: Boolean(saved.sandbox),
    env: Boolean(env.ESMS_API_KEY),
    defaults: { template: DEFAULT_TEMPLATE, baotrixemay: BAOTRIXEMAY_TEMPLATE },
    active: { mode: await smsMode(env, active), brandname: active.brandname, source: active.source },
    updatedAt: saved.updatedAt || 0,
    updatedBy: saved.updatedBy || '',
  };
}

/** Ghép cấu hình eSMS gửi lên với bản đã lưu. Trả { value } (có plain* để thử) hoặc { error }. */
function mergeSms(env, saved, input) {
  const sms = input && typeof input === 'object' ? input : {};
  const old = saved || {};
  const key = (typed, field) => {
    const v = String(typed || '').trim();
    if (v && !/^[A-Za-z0-9]{16,64}$/.test(v)) return { error: field + ' không hợp lệ' };
    return { v };
  };
  const api = key(sms.newApiKey, 'ApiKey');
  if (api.error) return api;
  const secret = key(sms.newSecretKey, 'SecretKey');
  if (secret.error) return secret;
  const brandname = String(sms.brandname || '').trim();
  if (brandname && !/^[A-Za-z0-9._ -]{2,20}$/.test(brandname)) return { error: 'Brandname không hợp lệ' };
  const template = String(sms.template || '').trim();
  if (template && !template.includes('{code}')) return { error: 'Mẫu tin phải có {code} ở chỗ mã OTP' };
  if (template.length > 300) return { error: 'Mẫu tin quá dài' };
  const value = { brandname, template, sandbox: Boolean(sms.sandbox) };
  if (!sms.clearKeys) {
    if (api.v) { value.apiKey = sealSecret(env, api.v); value.plainApiKey = api.v; } else if (old.apiKey) value.apiKey = old.apiKey;
    if (secret.v) { value.secretKey = sealSecret(env, secret.v); value.plainSecretKey = secret.v; } else if (old.secretKey) value.secretKey = old.secretKey;
  }
  if ((value.apiKey && !value.secretKey) || (!value.apiKey && value.secretKey)) return { error: 'Nhập đủ cả ApiKey và SecretKey' };
  if (value.apiKey && !brandname) return { error: 'Chọn brandname (bấm "Kiểm tra khoá" để lấy danh sách)' };
  return { value };
}

async function smsConfigFor(env, body) {
  if (body && body.sms) {
    const merged = mergeSms(env, await loadSmsSettings(env), body.sms);
    if (merged.error) return { error: merged.error };
    return { config: await resolveSms(env, merged.value) };
  }
  return { config: await resolveSms(env) };
}

async function smsCheck(request, env) {
  const body = await readBody(request);
  let cfg;
  if (body && body.sms) {
    // Kiểm tra khoá chưa cần brandname (danh sách brandname lấy từ chính lần kiểm tra này).
    const merged = mergeSms(env, await loadSmsSettings(env), { ...body.sms, brandname: body.sms.brandname || 'CHECK' });
    if (merged.error) return bad(merged.error, 422);
    cfg = await resolveSms(env, merged.value);
  } else {
    cfg = await resolveSms(env);
  }
  if (!cfg.apiKey || !cfg.secretKey) return bad('Nhập ApiKey và SecretKey', 422);
  return json(await esmsAccount(cfg), 200, NO_STORE);
}

async function smsTest(request, env) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const phone = normalizeVnPhone(body.phone);
  if (!phone) return bad('Số điện thoại nhận tin chưa đúng', 422);
  const { config, error } = await smsConfigFor(env, body);
  if (error) return bad(error, 422);
  const mode = await smsMode(env, config);
  if (mode === 'off' || mode === 'dev') return bad('Chưa cấu hình đủ eSMS (ApiKey, SecretKey, brandname)', 422);
  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  const sent = await sendOtpSms(env, phone, code, 'admin-test-' + Date.now(), { config });
  return json({ ok: sent.ok, mode, code, smsId: sent.ok ? sent.smsId || '' : '', content: otpContent(config, code), error: sent.ok ? '' : (sent.message || sent.error) }, 200, NO_STORE);
}

// Tin đã đến máy chưa (eSMS nhận lệnh ≠ nhà mạng phát tin).
async function smsStatus(request, env) {
  const body = await readBody(request);
  const smsId = body && typeof body.smsId === 'string' ? body.smsId.trim().slice(0, 80) : '';
  if (!smsId) return bad('Thiếu mã tin');
  const { config, error } = await smsConfigFor(env, body);
  if (error) return bad(error, 422);
  if (!config.apiKey || !config.secretKey) return bad('Nhập ApiKey và SecretKey', 422);
  return json(await esmsDeliveryStatus(config, smsId), 200, NO_STORE);
}

function storableSms(value) {
  const { plainApiKey, plainSecretKey, ...rest } = value;
  return rest;
}

/** Ghép cấu hình gửi lên với cấu hình đã lưu (khoá cũ giữ nguyên nếu không gõ khoá mới). Trả { value } hoặc { error }. */
function mergeAi(env, saved, input) {
  const ai = input && typeof input === 'object' ? input : {};
  const provider = String(ai.provider || '');
  if (!AI_PROVIDERS.includes(provider)) return { error: 'Chọn nhà cung cấp AI' };
  const idModel = String(ai.idModel || '').trim();
  const serialModel = String(ai.serialModel || '').trim();
  const hint = ' (có thể trình duyệt đã tự điền email — xoá ô này rồi chọn model trong danh sách)';
  if (idModel && !cleanModel(idModel)) return { error: 'Tên model đọc CCCD không hợp lệ' + (idModel.includes('@') ? hint : '') };
  if (serialModel && !cleanModel(serialModel)) return { error: 'Tên model đọc số seri không hợp lệ' + (serialModel.includes('@') ? hint : '') };

  const block = (name, extra) => {
    const old = (saved && saved[name]) || {};
    const next = (ai[name] && typeof ai[name] === 'object') ? ai[name] : {};
    const typed = String(next.newApiKey || '').trim();
    if (typed && (typed.length < 16 || typed.length > 300 || /\s/.test(typed))) return { error: 'Khoá API không hợp lệ' };
    const out = { ...extra };
    if (typed) { out.key = sealSecret(env, typed); out.plainKey = typed; } else if (!next.clearKey && old.key) out.key = old.key;
    return { value: out };
  };

  const nexrallInput = (ai.nexrall && typeof ai.nexrall === 'object') ? ai.nexrall : {};
  const baseUrlRaw = String(nexrallInput.baseUrl || '').trim();
  const baseUrl = baseUrlRaw ? cleanBaseUrl(baseUrlRaw) : NEXRALL_BASE_URL;
  if (!baseUrl) return { error: 'Địa chỉ API Nexrall phải là https://…' };
  const nexrall = block('nexrall', { baseUrl });
  if (nexrall.error) return nexrall;
  const anthropic = block('anthropic', {});
  if (anthropic.error) return anthropic;

  const value = { provider, idModel: cleanModel(idModel), serialModel: cleanModel(serialModel), nexrall: nexrall.value, anthropic: anthropic.value };
  if (provider === 'nexrall' && !value.nexrall.key && !env.NEXRALL_API_KEY) return { error: 'Nhập khoá API Nexrall' };
  if (provider === 'anthropic' && !value.anthropic.key && !env.ANTHROPIC_API_KEY) return { error: 'Nhập khoá API Anthropic' };
  return { value };
}

/** Bỏ khoá dạng rõ trước khi lưu. */
function storable(value) {
  const strip = (b) => { const { plainKey, ...rest } = b || {}; return rest; };
  return { ...value, nexrall: strip(value.nexrall), anthropic: strip(value.anthropic) };
}

async function readBody(request) {
  try { return await request.json(); } catch (_) { return null; }
}

async function putSetting(env, key, value, who) {
  await env.DB.prepare(
    `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
  ).bind(key, JSON.stringify(value), nowSeconds(), who).run();
}

/** PUT: lưu phần AI và / hoặc phần eSMS (mỗi phần một khoá app_settings). */
async function save(request, env, guard) {
  const body = await readBody(request);
  if (!body || (!body.ai && !body.sms && !body.mail && !body.otp)) return bad('Dữ liệu không hợp lệ');
  const who = (guard && guard.user && guard.user.email) || 'owner';
  let ai = null;
  let sms = null;
  if (body.ai) {
    ai = mergeAi(env, await loadAiSettings(env), body.ai);
    if (ai.error) return bad(ai.error, 422);
  }
  if (body.sms) {
    sms = mergeSms(env, await loadSmsSettings(env), body.sms);
    if (sms.error) return bad(sms.error, 422);
    // Brandname phải có trong tài khoản eSMS (lỗi hay gặp: gõ "VIETCAM" khi chưa đăng ký → mọi tin OTP đều lỗi 104).
    if (sms.value.apiKey && sms.value.brandname) {
      const account = await esmsAccount(await resolveSms(env, sms.value));
      if (account.ok && account.brandnames.length
        && !account.brandnames.some((x) => x.name.toLowerCase() === sms.value.brandname.toLowerCase())) {
        return bad('Tài khoản eSMS chưa có brandname "' + sms.value.brandname + '" — chỉ có: ' + account.brandnames.map((x) => x.name).join(', '), 422);
      }
    }
  }
  let mail = null;
  if (body.mail) {
    mail = mergeMail(env, await loadMailSettings(env), body.mail);
    if (mail.error) return bad(mail.error, 422);
  }
  let otp = null;
  if (body.otp) {
    const channel = String(body.otp.channel || '');
    if (!OTP_CHANNELS.includes(channel)) return bad('Kênh gửi mã không hợp lệ', 422);
    if (channel === 'email') {
      const cfg = mail ? await resolveMail(env, mail.value) : await resolveMail(env);
      if (!mailReady(cfg)) return bad('Cài đặt Gmail gửi mã (địa chỉ + mật khẩu ứng dụng) trước khi chọn kênh Email', 422);
    }
    otp = { channel };
  }
  if (ai) { await putSetting(env, 'ai', storable(ai.value), who); clearAiCache(); }
  if (mail) { const { plainAppPassword, ...rest } = mail.value; await putSetting(env, 'mail', rest, who); clearMailCache(); }
  if (otp) { await putSetting(env, 'otp', otp, who); clearMailCache(); }
  if (sms) { await putSetting(env, 'sms', storableSms(sms.value), who); clearSmsCache(); }
  return json({ ok: true, ...(await view(env)) }, 200, NO_STORE);
}

/** Cấu hình để thử: bản chưa lưu (nếu gửi kèm) hoặc bản đang áp dụng. */
async function configFor(env, body) {
  if (body && body.ai) {
    const merged = mergeAi(env, await loadAiSettings(env), body.ai);
    if (merged.error) return { error: merged.error };
    return { config: await resolveAi(env, merged.value) };
  }
  return { config: await resolveAi(env) };
}

async function nexrallGet(config, path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(config.baseUrl + path, {
      signal: controller.signal,
      headers: { Authorization: 'Bearer ' + config.apiKey, Accept: 'application/json' },
    });
    let data = null;
    try { data = await res.json(); } catch (_) { data = null; }
    return { status: res.status, data };
  } catch (error) {
    return { status: 0, data: { error: error && error.name === 'AbortError' ? 'Quá thời gian chờ' : 'Không kết nối được' } };
  } finally {
    clearTimeout(timer);
  }
}

function errorText(res) {
  if (res.status === 401) return 'Khoá API không đúng hoặc đã bị thu hồi';
  if (res.status === 403) return 'Tài khoản Nexrall đang bị khoá';
  const d = res.data || {};
  return (typeof d.error === 'string' ? d.error : (d.error && d.error.message)) || ('Lỗi ' + res.status);
}

/** Một dòng model từ GET /models (giữ các ô hữu ích, bỏ phần còn lại). */
function modelRow(m) {
  const id = String(m.air || m.id || '');
  if (!id) return null;
  // GET /models (openapi): { data: [{ air, name, mode, unit, price, priceLabel, rates[], capabilities[] }] }.
  const caps = Array.isArray(m.capabilities) ? m.capabilities.map(String) : [];
  const vision = caps.length ? caps.some((c) => /vision|image/i.test(c)) : null;
  return {
    id,
    name: String(m.name || id),
    provider: String(m.provider || ''),
    mode: String(m.mode || ''),
    priceLabel: String(m.priceLabel || ''),
    // capabilities không ghi rõ đọc ảnh → để null (không ẩn model), admin bấm "Thử đọc ảnh" để biết.
    vision: vision === false && caps.length ? null : vision,
  };
}

async function checkModels(request, env) {
  const body = await readBody(request);
  const { config, error } = await configFor(env, body);
  if (error) return bad(error, 422);
  if (config.provider === 'off') return bad('Chưa có khoá API để kiểm tra', 422);
  if (config.provider === 'anthropic') {
    return json({ ok: true, provider: 'anthropic', models: [], note: 'Khoá Anthropic: bấm "Thử đọc ảnh" để kiểm tra.' }, 200, NO_STORE);
  }
  const [me, models] = await Promise.all([nexrallGet(config, '/me'), nexrallGet(config, '/models')]);
  if (me.status !== 200) return json({ ok: false, error: errorText(me) }, 200, NO_STORE);
  const list = Array.isArray(models.data) ? models.data
    : Array.isArray(models.data && models.data.data) ? models.data.data
      : Array.isArray(models.data && models.data.models) ? models.data.models : [];
  const rows = list.map(modelRow).filter(Boolean).filter((m) => !m.mode || m.mode === 'text');
  const d = me.data || {};
  return json({
    ok: true,
    provider: 'nexrall',
    account: {
      balanceUsd: typeof d.balance_usd === 'number' ? d.balance_usd : null,
      monthSpendUsd: typeof d.month_spend_usd === 'number' ? d.month_spend_usd : null,
      name: String((d.account && (d.account.name || d.account.email)) || d.name || ''),
    },
    models: rows,
    modelsError: models.status === 200 ? '' : errorText(models),
  }, 200, NO_STORE);
}

async function testRead(request, env) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const kind = body.kind === 'serial' ? 'serial' : 'id';
  const image = parseImageDataUrl(body.image);
  if (image.error) return bad(image.error, 400);
  const { config, error } = await configFor(env, body);
  if (error) return bad(error, 422);
  if (config.provider === 'off') return bad('Chưa có khoá API — nhập khoá rồi thử lại', 422);
  const meta = {};
  try {
    const result = kind === 'serial'
      ? await readSerial(env, image, { config, meta })
      : await readIdCard(env, image, { config, meta });
    return json({ ok: true, kind, result: result || null, meta }, 200, NO_STORE);
  } catch (err) {
    return json({ ok: false, kind, error: (err && err.message) || 'Lỗi không rõ', code: (err && err.code) || '', meta }, 200, NO_STORE);
  }
}

export async function handle(request, env, segments, url, guard) {
  if (segments[0] !== 'integrations') return null;
  if (segments.length === 1) {
    if (request.method === 'GET') return json(await view(env), 200, NO_STORE);
    if (request.method === 'PUT') return save(request, env, guard);
    return null;
  }
  if (segments[1] === 'ai' && segments.length === 3 && request.method === 'POST') {
    if (segments[2] === 'models') return checkModels(request, env);
    if (segments[2] === 'test') return testRead(request, env);
  }
  if (segments[1] === 'sms' && segments.length === 3 && request.method === 'POST') {
    if (segments[2] === 'check') return smsCheck(request, env);
    if (segments[2] === 'test') return smsTest(request, env);
    if (segments[2] === 'status') return smsStatus(request, env);
  }
  if (segments[1] === 'mail' && segments[2] === 'test' && segments.length === 3 && request.method === 'POST') return mailTest(request, env);
  return null;
}
