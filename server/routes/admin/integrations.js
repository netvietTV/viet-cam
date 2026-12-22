// Admin → Tích hợp API (/admin/tich-hop): khoá API + model AI dùng để đọc ảnh CCCD / VNeID và số seri bao bì.
//   GET  /api/admin/integrations              cấu hình hiện tại (khoá luôn che, không bao giờ trả khoá thật)
//   PUT  /api/admin/integrations              lưu { ai: { provider, idModel, serialModel, nexrall: { baseUrl, newApiKey?, clearKey? },
//                                                     anthropic: { newApiKey?, clearKey? } } }
//   POST /api/admin/integrations/ai/models    kiểm tra khoá Nexrall: số dư + danh sách model chat (dùng khoá đã lưu
//                                             hoặc khoá vừa gõ chưa lưu — { provider, nexrall: { baseUrl, newApiKey? } })
//   POST /api/admin/integrations/ai/test      thử đọc một ảnh { kind: 'id'|'serial', image, ai?: <cấu hình chưa lưu> }
// Quyền: phân hệ 'tich-hop' (xem: GET; sửa: PUT/POST). Router ghi nhật ký; audit.js che các ô *ApiKey*.
import { json, bad } from '../../lib/http.js';
import { nowSeconds } from '../../lib/admin.js';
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
  };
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

async function save(request, env, guard) {
  const body = await readBody(request);
  if (!body) return bad('Dữ liệu không hợp lệ');
  const merged = mergeAi(env, await loadAiSettings(env), body.ai);
  if (merged.error) return bad(merged.error, 422);
  const who = (guard && guard.user && guard.user.email) || 'owner';
  await env.DB.prepare(
    `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ('ai', ?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
  ).bind(JSON.stringify(storable(merged.value)), nowSeconds(), who).run();
  clearAiCache();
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
  return null;
}
