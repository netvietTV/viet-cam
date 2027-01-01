// Đọc bảng giá sỉ công khai (app_settings, khoá 'wholesale'). Lỗi DB hoặc chưa lưu → bảng mặc định trong code.
import { normalizeWholesale } from '../../src/lib/wholesale.js';

export async function loadWholesale(env) {
  try {
    const row = await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'wholesale'").first();
    return normalizeWholesale(row && row.value ? JSON.parse(row.value) : null);
  } catch (_) {
    return normalizeWholesale(null);
  }
}
