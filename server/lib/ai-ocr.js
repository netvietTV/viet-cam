// Đọc chữ trên ảnh bằng Claude (Anthropic) — dùng cho luồng đăng ký bảo hiểm Bảo Minh:
//  - readIdCard: ảnh CCCD (mặt trước) hoặc ảnh chụp màn hình VNeID → họ tên, số CCCD, ngày sinh, giới tính, địa chỉ.
//    Trình duyệt thử đọc mã QR trên CCCD trước (miễn phí, ảnh không rời máy); chỉ khi không đọc được QR mới gọi tới đây.
//  - readSerial: ảnh số seri in trên bao bì gạo → chuỗi seri.
// Ảnh chỉ gửi tới Anthropic để đọc, KHÔNG lưu lại ở server.
//
// Biến môi trường: ANTHROPIC_API_KEY (bắt buộc để bật tính năng), ANTHROPIC_OCR_MODEL (tuỳ chọn, mặc định claude-opus-5-5).

import Anthropic from '@anthropic-ai/sdk';

const DEFAULT_MODEL = 'claude-opus-5-5';
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

let cachedClient = null;
let cachedKey = '';

function client(env) {
  const key = env.ANTHROPIC_API_KEY;
  if (!key) return null;
  if (!cachedClient || cachedKey !== key) {
    cachedClient = new Anthropic({ apiKey: key, timeout: 45_000, maxRetries: 1 });
    cachedKey = key;
  }
  return cachedClient;
}

export function ocrEnabled(env) {
  return Boolean(env.ANTHROPIC_API_KEY);
}

/** data URL ảnh (do trình duyệt nén) → { mediaType, data } hoặc { error }. */
export function parseImageDataUrl(value) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(value || ''));
  if (!m || !IMAGE_TYPES.includes(m[1])) return { error: 'Ảnh không hợp lệ, vui lòng chụp lại' };
  if (m[2].length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 4) return { error: 'Ảnh quá lớn, vui lòng chọn ảnh khác' };
  if (m[2].length < 1400) return { error: 'Ảnh không hợp lệ, vui lòng chụp lại' };
  return { mediaType: m[1], data: m[2] };
}

/**
 * Gửi ảnh + yêu cầu, nhận JSON theo schema (structured outputs). Bật server-side fallback để yêu cầu bị từ chối
 * nhầm (refusal) được chạy lại trên model dự phòng thay vì thất bại.
 */
async function extract(env, image, instruction, schema) {
  const api = client(env);
  if (!api) throw Object.assign(new Error('ocr_disabled'), { code: 'ocr_disabled' });
  const response = await api.beta.messages.create({
    model: env.ANTHROPIC_OCR_MODEL || DEFAULT_MODEL,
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
  if (response.stop_reason === 'refusal' || response.stop_reason === 'max_tokens') return null;
  const text = response.content.filter((block) => block.type === 'text').map((block) => block.text).join('');
  try {
    return JSON.parse(text);
  } catch (_) {
    return null;
  }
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
export async function readIdCard(env, image) {
  const out = await extract(env, image,
    'Đây là ảnh thẻ căn cước công dân (CCCD) Việt Nam hoặc ảnh chụp màn hình thẻ căn cước điện tử trong ứng dụng VNeID. ' +
    'Đọc chính xác các thông tin in trên thẻ. Không đoán: ô nào không đọc rõ thì để chuỗi rỗng. ' +
    'Nếu ảnh không phải giấy tờ tùy thân Việt Nam, trả found = false và để trống các ô.',
    ID_SCHEMA);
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
export async function readSerial(env, image) {
  const out = await extract(env, image,
    'Đây là ảnh chụp số seri in trên bao bì túi gạo. Đọc chính xác số seri (thường in gần chữ "Số seri", "Serial", ' +
    '"S/N" hoặc "Seri"). Không đọc nhầm sang ngày sản xuất, hạn sử dụng, mã vạch EAN hay số điện thoại. ' +
    'Nếu không thấy rõ số seri thì trả found = false và serial rỗng.',
    SERIAL_SCHEMA);
  if (!out || out.found !== true) return '';
  return normalizeSerial(out.serial);
}

/** Seri: chỉ giữ chữ + số, viết hoa; 4–32 ký tự. Sai → ''. */
export function normalizeSerial(value) {
  const v = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return v.length >= 4 && v.length <= 32 ? v : '';
}
