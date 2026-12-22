// Đọc chữ trên ảnh bằng AI — dùng cho luồng đăng ký bảo hiểm Bảo Minh:
//  - readIdCard: ảnh CCCD (mặt trước) hoặc ảnh chụp màn hình VNeID → họ tên, số CCCD, ngày sinh, giới tính, địa chỉ.
//    Trình duyệt thử đọc mã QR trên CCCD trước (miễn phí, ảnh không rời máy); chỉ khi không đọc được QR mới gọi tới đây.
//  - readSerial: ảnh số seri in trên bao bì gạo → chuỗi seri.
// Ảnh chỉ gửi tới nhà cung cấp AI để đọc, KHÔNG lưu lại ở server.
//
// Nhà cung cấp — chọn trong Admin → Tích hợp API (app_settings, khoá 'ai'; khoá API được mã hoá, xem secret-box.js):
//  - 'nexrall'   Nexrall Media API (https://api.nexrall.com/api/v1), POST /chat/completions kiểu OpenAI, chọn được
//                nhiều model (Claude, GPT…). Ảnh gửi dạng khối { type: 'image', source: base64 } (kiểu Anthropic).
//  - 'anthropic' gọi thẳng Claude bằng @anthropic-ai/sdk (structured outputs).
//  - 'off'       tắt; khách tự nhập (đọc QR trên CCCD ở trình duyệt vẫn chạy).
// Chưa cấu hình trong admin → dùng biến môi trường: NEXRALL_API_KEY (ưu tiên) hoặc ANTHROPIC_API_KEY.

import Anthropic from '@anthropic-ai/sdk';
import { openSecret } from './secret-box.js';

export const AI_PROVIDERS = ['nexrall', 'anthropic', 'off'];
export const NEXRALL_BASE_URL = 'https://api.nexrall.com/api/v1';
// Nexrall: gpt-4.1 đọc đúng cả CCCD tiếng Việt lẫn số seri khi thử thật (22/12/2026), ~95₫/ảnh CCCD.
export const DEFAULT_MODELS = { nexrall: 'gpt-4.1', anthropic: 'claude-opus-5-5' };
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const TIMEOUT_MS = 45_000;

// ---------------------------------------------------------------- cấu hình

let cache = { at: 0, value: null };

/** Xoá bộ nhớ đệm cấu hình (gọi sau khi admin lưu). */
export function clearAiCache() {
  cache = { at: 0, value: null };
}

/** Cấu hình thô trong app_settings 'ai' (khoá vẫn ở dạng mã hoá) hoặc null. */
export async function loadAiSettings(env) {
  try {
    const row = await env.DB.prepare("SELECT value, updated_at, updated_by FROM app_settings WHERE key = 'ai'").first();
    if (!row) return null;
    const value = JSON.parse(row.value);
    return value && typeof value === 'object' ? { ...value, updatedAt: Number(row.updated_at || 0), updatedBy: row.updated_by || '' } : null;
  } catch (_) {
    return null;
  }
}

/**
 * Cấu hình đang áp dụng: { provider, apiKey, baseUrl, idModel, serialModel, source } — provider 'off' khi chưa có khoá.
 * `override` (trang admin bấm "Thử"): dùng cấu hình chưa lưu.
 */
export async function resolveAi(env, override) {
  if (!override && cache.value && Date.now() - cache.at < 30_000) return cache.value;
  const saved = override || (await loadAiSettings(env));
  let out = { provider: 'off', apiKey: '', baseUrl: NEXRALL_BASE_URL, idModel: '', serialModel: '', source: 'none' };
  if (saved && AI_PROVIDERS.includes(saved.provider)) {
    const provider = saved.provider;
    const keyOf = (name) => (saved[name] && (saved[name].plainKey || openSecret(env, saved[name].key))) || '';
    if (provider === 'nexrall') {
      const apiKey = keyOf('nexrall') || env.NEXRALL_API_KEY || '';
      const baseUrl = cleanBaseUrl(saved.nexrall && saved.nexrall.baseUrl) || NEXRALL_BASE_URL;
      out = { ...out, provider: apiKey ? 'nexrall' : 'off', apiKey, baseUrl, source: 'admin' };
    } else if (provider === 'anthropic') {
      const apiKey = keyOf('anthropic') || env.ANTHROPIC_API_KEY || '';
      out = { ...out, provider: apiKey ? 'anthropic' : 'off', apiKey, source: 'admin' };
    } else {
      out = { ...out, source: 'admin' };
    }
    out.idModel = cleanModel(saved.idModel);
    out.serialModel = cleanModel(saved.serialModel);
  } else if (env.NEXRALL_API_KEY) {
    out = { ...out, provider: 'nexrall', apiKey: env.NEXRALL_API_KEY, source: 'env' };
  } else if (env.ANTHROPIC_API_KEY) {
    out = { ...out, provider: 'anthropic', apiKey: env.ANTHROPIC_API_KEY, idModel: cleanModel(env.ANTHROPIC_OCR_MODEL), source: 'env' };
  }
  if (out.provider !== 'off') {
    const fallback = DEFAULT_MODELS[out.provider];
    out.idModel = out.idModel || fallback;
    out.serialModel = out.serialModel || out.idModel || fallback;
  }
  if (!override) cache = { at: Date.now(), value: out };
  return out;
}

export function cleanModel(value) {
  const v = String(value || '').trim();
  // Chặn email (trình duyệt hay tự điền email đăng nhập vào ô tên model).
  if (/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(v)) return '';
  return /^[A-Za-z0-9._:@\/-]{2,80}$/.test(v) ? v : '';
}

export function cleanBaseUrl(value) {
  const v = String(value || '').trim().replace(/\/+$/, '');
  return /^https:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:\/[A-Za-z0-9._~\/-]*)?$/.test(v) ? v : '';
}

/** Tính năng đọc ảnh có đang bật không. */
export async function ocrEnabled(env) {
  return (await resolveAi(env)).provider !== 'off';
}

/** data URL ảnh (do trình duyệt nén) → { mediaType, data } hoặc { error }. */
export function parseImageDataUrl(value) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(value || ''));
  if (!m || !IMAGE_TYPES.includes(m[1])) return { error: 'Ảnh không hợp lệ, vui lòng chụp lại' };
  if (m[2].length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 4) return { error: 'Ảnh quá lớn, vui lòng chọn ảnh khác' };
  if (m[2].length < 1400) return { error: 'Ảnh không hợp lệ, vui lòng chụp lại' };
  return { mediaType: m[1], data: m[2] };
}

// ---------------------------------------------------------------- gọi AI

const anthropicClients = new Map();

function anthropicClient(apiKey) {
  if (!anthropicClients.has(apiKey)) {
    if (anthropicClients.size > 4) anthropicClients.clear();
    anthropicClients.set(apiKey, new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 1 }));
  }
  return anthropicClients.get(apiKey);
}

function aiError(code, message, status) {
  return Object.assign(new Error(message), { code, status });
}

/** Lỗi HTTP của Nexrall → mã lỗi dễ hiểu cho admin. */
function nexrallError(status, body) {
  const msg = (body && (body.error && (body.error.message || body.error))) || '';
  const code = (body && body.code) || '';
  if (status === 401) return aiError('ai_key', 'Khoá API Nexrall không đúng hoặc đã bị thu hồi', status);
  if (status === 402) {
    return aiError('ai_funds', code === 'monthly_cap_reached'
      ? 'Khoá API Nexrall đã dùng hết hạn mức tháng'
      : 'Tài khoản Nexrall hết tiền, cần nạp thêm', status);
  }
  if (status === 429) return aiError('ai_rate', 'Nexrall đang giới hạn tốc độ, thử lại sau ít phút', status);
  if (status === 400 || status === 404) return aiError('ai_request', 'Nexrall từ chối yêu cầu: ' + String(msg || code || status).slice(0, 200), status);
  return aiError('ai_upstream', 'Nexrall lỗi (' + status + ')' + (msg ? ': ' + String(msg).slice(0, 160) : ''), status);
}

/** Lấy đối tượng JSON đầu tiên trong câu trả lời (model có thể bọc trong ```json … ```). */
function parseJsonObject(text) {
  const t = String(text || '');
  try { return JSON.parse(t); } catch (_) { /* thử tìm trong văn bản */ }
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(t.slice(start, end + 1)); } catch (_) { return null; }
}

/** Mô tả JSON cần trả về (cho model không hỗ trợ structured outputs). */
function schemaPrompt(schema) {
  const lines = Object.entries(schema.properties).map(([key, prop]) => {
    const type = prop.enum ? prop.enum.map((v) => JSON.stringify(v)).join(' | ') : prop.type;
    return '  "' + key + '": ' + type + (prop.description ? '  // ' + prop.description : '');
  });
  return 'Chỉ trả lời DUY NHẤT một đối tượng JSON (không giải thích, không markdown) đúng dạng:\n{\n' + lines.join(',\n') + '\n}';
}

async function extractNexrall(cfg, model, image, instruction, schema, meta) {
  // Nexrall từ chối ảnh lớn (~430KB bị báo "conversation is too long"); trình duyệt đã nén dưới ~200KB (compressForAi).
  if (image.data.length > 400_000) throw aiError('ai_image_size', 'Ảnh quá lớn để gửi AI đọc, vui lòng chụp lại');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const started = Date.now();
  let res;
  try {
    res = await fetch(cfg.baseUrl + '/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: 'Bearer ' + cfg.apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        model,
        max_tokens: 1024,
        temperature: 0,
        messages: [
          { role: 'system', content: 'Bạn là công cụ đọc chữ (OCR) trên ảnh giấy tờ và bao bì tại Việt Nam. ' + schemaPrompt(schema) },
          {
            role: 'user',
            content: [
              // Nexrall BỎ QUA khối kiểu OpenAI { type: 'image_url' } (model không thấy ảnh) nhưng nhận khối ảnh kiểu
              // Anthropic và tự chuyển cho model (kiểm tra thật 22/12/2026 với gpt-4o-mini: đọc đúng số seri).
              { type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } },
              { type: 'text', text: instruction },
            ],
          },
        ],
      }),
    });
  } catch (error) {
    throw aiError('ai_upstream', error && error.name === 'AbortError' ? 'Nexrall không trả lời kịp (quá 45 giây)' : 'Không kết nối được Nexrall');
  } finally {
    clearTimeout(timer);
  }
  let body = null;
  try { body = await res.json(); } catch (_) { body = null; }
  if (!res.ok) throw nexrallError(res.status, body);
  const choice = body && body.choices && body.choices[0];
  const content = choice && choice.message ? choice.message.content : '';
  const text = Array.isArray(content) ? content.map((part) => part.text || '').join('') : String(content || '');
  Object.assign(meta, {
    provider: 'nexrall',
    model: (body && body.model) || model,
    chargeUsd: body && typeof body.charge_usd === 'number' ? body.charge_usd : null,
    latencyMs: Date.now() - started,
    usage: body && body.usage ? body.usage : null,
    raw: text.slice(0, 2000),
  });
  return parseJsonObject(text);
}

/**
 * Claude trực tiếp: structured outputs theo schema + server-side fallback (yêu cầu bị từ chối nhầm sẽ chạy lại
 * trên model dự phòng thay vì thất bại).
 */
async function extractAnthropic(cfg, model, image, instruction, schema, meta) {
  const started = Date.now();
  let response;
  try {
    response = await anthropicClient(cfg.apiKey).beta.messages.create({
      model,
      max_tokens: 2048,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } },
          { type: 'text', text: instruction },
        ],
      }],
    });
  } catch (error) {
    const status = error && error.status;
    if (status === 401) throw aiError('ai_key', 'Khoá API Anthropic không đúng', status);
    if (status === 429) throw aiError('ai_rate', 'Anthropic đang giới hạn tốc độ, thử lại sau', status);
    if (status === 400 || status === 404) throw aiError('ai_request', 'Anthropic từ chối yêu cầu: ' + String(error.message || '').slice(0, 200), status);
    throw aiError('ai_upstream', 'Anthropic lỗi' + (status ? ' (' + status + ')' : '') + ': ' + String((error && error.message) || '').slice(0, 160), status);
  }
  const text = response.content.filter((block) => block.type === 'text').map((block) => block.text).join('');
  Object.assign(meta, { provider: 'anthropic', model: response.model || model, chargeUsd: null, latencyMs: Date.now() - started, usage: response.usage || null, raw: text.slice(0, 2000) });
  if (response.stop_reason === 'refusal' || response.stop_reason === 'max_tokens') return null;
  return parseJsonObject(text);
}

/** Gửi ảnh + yêu cầu tới nhà cung cấp đang cấu hình, nhận đối tượng JSON (hoặc null nếu không đọc được). */
async function extract(env, kind, image, instruction, schema, opts = {}) {
  const cfg = opts.config || (await resolveAi(env));
  if (cfg.provider === 'off') throw aiError('ocr_disabled', 'Chưa cấu hình AI đọc ảnh');
  const model = kind === 'serial' ? cfg.serialModel : cfg.idModel;
  const meta = opts.meta || {};
  return cfg.provider === 'nexrall'
    ? extractNexrall(cfg, model, image, instruction, schema, meta)
    : extractAnthropic(cfg, model, image, instruction, schema, meta);
}

const ID_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    found: { type: 'boolean', description: 'true nếu ảnh là CCCD/CMND/căn cước Việt Nam hoặc màn hình thẻ căn cước trên ứng dụng VNeID' },
    idNumber: { type: 'string', description: 'Số định danh cá nhân / số CCCD (12 chữ số), chỉ chữ số; rỗng nếu không đọc được' },
    name: { type: 'string', description: 'Họ và tên đúng như in trên thẻ, có dấu tiếng Việt, viết hoa như trên thẻ' },
    dob: { type: 'string', description: 'Ngày sinh dạng YYYY-MM-DD; rỗng nếu không đọc được' },
    gender: { type: 'string', enum: ['Nam', 'Nữ', ''] },
    address: { type: 'string', description: 'Nơi thường trú / nơi cư trú; rỗng nếu ảnh không có' },
  },
  required: ['found', 'idNumber', 'name', 'dob', 'gender', 'address'],
};

/** Ảnh CCCD / VNeID → { idNumber, name, dob, gender, address } (chuỗi rỗng ở ô không đọc được) hoặc null. */
export async function readIdCard(env, image, opts) {
  const out = await extract(env, 'id', image,
    'Đây là ảnh thẻ căn cước công dân (CCCD) Việt Nam hoặc ảnh chụp màn hình thẻ căn cước điện tử trong ứng dụng VNeID. ' +
    'Đọc chính xác các thông tin in trên thẻ. Không đoán: ô nào không đọc rõ thì để chuỗi rỗng. ' +
    'Nếu ảnh không phải giấy tờ tùy thân Việt Nam, trả found = false và để trống các ô.',
    ID_SCHEMA, opts);
  if (!out || out.found !== true) return null;
  const idNumber = String(out.idNumber || '').replace(/\D/g, '');
  const dob = /^\d{4}-\d{2}-\d{2}$/.test(String(out.dob || '')) ? out.dob : '';
  return {
    idNumber: /^\d{12}$/.test(idNumber) ? idNumber : '',
    name: String(out.name || '').replace(/\s+/g, ' ').trim().slice(0, 120),
    dob,
    gender: out.gender === 'Nam' || out.gender === 'Nữ' ? out.gender : '',
    address: String(out.address || '').replace(/\s+/g, ' ').trim().slice(0, 300),
  };
}

const SERIAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    found: { type: 'boolean', description: 'true nếu đọc được rõ một số seri / mã lô in trên bao bì' },
    serial: { type: 'string', description: 'Số seri đúng từng ký tự như in trên bao bì (chữ và số), bỏ khoảng trắng' },
  },
  required: ['found', 'serial'],
};

/** Ảnh số seri trên bao bì → chuỗi seri đã chuẩn hoá (A-Z, 0-9) hoặc ''. */
export async function readSerial(env, image, opts) {
  const out = await extract(env, 'serial', image,
    'Đây là ảnh chụp (thường đã cắt sát khung ngắm) phần in số seri trên bao bì túi gạo. Đọc chính xác số seri: ' +
    'ưu tiên dãy chữ/số in cạnh chữ "Số seri", "Serial", "S/N", "Seri" hoặc "Lô". ' +
    // Bản thử (chưa có bao bì chính thức, 22/12/2026): ảnh chỉ có mã vạch thì lấy dãy số in dưới mã vạch.
    'Nếu ảnh không có số seri riêng mà chỉ có mã vạch, đọc dãy số in ngay dưới mã vạch (bỏ khoảng trắng, bỏ phần trong ngoặc như "(01)"). ' +
    'Không đọc ngày sản xuất, hạn sử dụng, khối lượng hay số điện thoại. ' +
    'Nếu không thấy rõ dãy số nào như trên thì trả found = false và serial rỗng.',
    SERIAL_SCHEMA, opts);
  if (!out || out.found !== true) return '';
  return normalizeSerial(out.serial);
}

/** Seri: chỉ giữ chữ + số, viết hoa; 4–32 ký tự. Sai → ''. */
export function normalizeSerial(value) {
  const v = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return v.length >= 4 && v.length <= 32 ? v : '';
}
