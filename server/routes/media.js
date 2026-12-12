// Ảnh sản phẩm — tải lên từ máy quản trị và phục vụ lại cho mọi khách truy cập.
//
// Ảnh sản phẩm là nội dung CÔNG KHAI (ai mở shop cũng phải thấy), nên dùng SHARED_STORAGE
// chứ không dùng STORAGE (STORAGE gắn với từng tài khoản Nexrall — khách 'anon' sẽ nhận 404).

import { bad, json } from '../lib/http.js';

const ALLOWED_TYPES = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

const MAX_BYTES = 5 * 1024 * 1024;
const KEY_PATTERN = /^[a-z]+\/[a-z0-9-]+\.[a-z0-9]+$/i;

/** Bucket công khai — SHARED_STORAGE là mặc định, STORAGE chỉ là phương án dự phòng. */
function bucketOf(env) {
  return env.SHARED_STORAGE || env.STORAGE || null;
}

/**
 * Nhận multipart/form-data với field "file", lưu vào bucket công khai và trả về URL nội bộ
 * (`/api/media/<key>`) để ghi thẳng vào cột products.thumb.
 */
export async function saveImage(request, env, folder = 'products') {
  const bucket = bucketOf(env);
  if (!bucket) return bad('Chưa cấu hình kho lưu trữ tệp', 503);

  let form;
  try {
    form = await request.formData();
  } catch (_) {
    return bad('Dữ liệu tải lên không hợp lệ');
  }

  const file = form.get('file');
  if (!file || typeof file === 'string') return bad('Vui lòng chọn tệp ảnh');

  const type = String(file.type || '').toLowerCase();
  const ext = ALLOWED_TYPES[type];
  if (!ext) return bad('Chỉ hỗ trợ ảnh JPG, PNG, WEBP, GIF hoặc AVIF');

  const bytes = await file.arrayBuffer();
  if (!bytes.byteLength) return bad('Tệp ảnh rỗng');
  if (bytes.byteLength > MAX_BYTES) return bad('Ảnh vượt quá 5MB, vui lòng chọn ảnh nhỏ hơn');

  const key = folder + '/' + crypto.randomUUID() + '.' + ext;
  await bucket.put(key, bytes, { httpMetadata: { contentType: type } });

  return json({ ok: true, key, url: '/api/media/' + key }, 201);
}

/** GET /api/media/<key> — công khai, có cache vĩnh viễn vì khoá là UUID không đổi. */
export async function handle(request, env, segments) {
  if (segments[0] !== 'media') return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;

  const key = segments.slice(1).join('/');
  if (!KEY_PATTERN.test(key)) return new Response('not found', { status: 404 });

  const bucket = bucketOf(env);
  if (!bucket) return new Response('not found', { status: 404 });

  const object = await bucket.get(key);
  if (!object) return new Response('not found', { status: 404 });

  const contentType = (object.httpMetadata && object.httpMetadata.contentType) || 'application/octet-stream';
  return new Response(object.body, {
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
