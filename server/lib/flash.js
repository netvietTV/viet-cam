// Flash Sale theo chương trình — MỘT nguồn sự thật cho giá flash ở mọi nơi (trang chủ, danh mục,
// trang sản phẩm, SEO, đặt hàng).
//
// Chương trình (flash_sales) có khung giờ + trạng thái do admin đặt:
//   active  → tự "Sắp diễn ra" trước starts_at, "Đang chạy" trong khung giờ, "Đã kết thúc" sau ends_at
//   paused  → tạm dừng (không áp giá) — bật lại được
//   ended   → admin bấm "Kết thúc ngay"
// Không cần tác vụ định kỳ: giá flash được tính theo giờ hiện tại ngay trong truy vấn (LIVE_FLASH).
// Một sản phẩm chỉ có giá flash khi chương trình đang chạy VÀ còn suất (sold < quota).

const NOW = 'EXTRACT(EPOCH FROM now())';

/**
 * Bảng con: giá flash đang áp dụng cho từng sản phẩm (tối đa 1 dòng / sản phẩm — lấy giá thấp nhất nếu
 * admin lỡ cho một sản phẩm vào 2 chương trình trùng giờ; server đã chặn việc đó khi lưu).
 * Mọi cột đặt tiền tố fl_ để JOIN với products không bị trùng tên (sold, id…).
 */
export const LIVE_FLASH = `(SELECT DISTINCT ON (i.product_id)
    i.product_id AS fl_product_id, i.id AS fl_item_id, i.flash_price AS fl_price, i.quota AS fl_quota,
    i.sold AS fl_sold, i.per_order_limit AS fl_limit, s.id AS fl_sale_id, s.name AS fl_sale_name,
    s.starts_at AS fl_starts_at, s.ends_at AS fl_ends_at, i.sort AS fl_sort
  FROM flash_sale_items i JOIN flash_sales s ON s.id = i.sale_id
  WHERE s.status = 'active' AND s.starts_at <= ${NOW} AND s.ends_at > ${NOW} AND i.sold < i.quota
  ORDER BY i.product_id, i.flash_price ASC)`;

/** Thay cho "SELECT * FROM products": mỗi dòng sản phẩm kèm giá flash đang chạy (nếu có). */
export const PRODUCTS_WITH_FLASH = `SELECT p.*, lf.* FROM products p LEFT JOIN ${LIVE_FLASH} lf ON lf.fl_product_id = p.id`;

/** Giá khách trả (dùng trong ORDER BY / WHERE của truy vấn PRODUCTS_WITH_FLASH). */
export const EFFECTIVE_PRICE = 'COALESCE(lf.fl_price, p.price)';

/** Thông tin flash công khai của một dòng PRODUCTS_WITH_FLASH (null nếu không có). */
export function flashOf(row) {
  if (!row || !row.fl_price) return null;
  const quota = Number(row.fl_quota) || 0;
  const sold = Number(row.fl_sold) || 0;
  return {
    saleId: row.fl_sale_id,
    saleName: row.fl_sale_name || 'Flash Sale',
    price: Number(row.fl_price),
    quota,
    sold,
    remaining: Math.max(0, quota - sold),
    perOrderLimit: Number(row.fl_limit) || 0,
    endsAt: Number(row.fl_ends_at) * 1000,
  };
}

/** Trạng thái hiển thị của chương trình theo giờ hiện tại (giây). */
export function saleStatus(sale, now = Math.floor(Date.now() / 1000)) {
  if (sale.status === 'ended') return 'ended';
  if (Number(sale.ends_at) <= now) return 'ended';
  if (sale.status === 'paused') return 'paused';
  if (Number(sale.starts_at) > now) return 'scheduled';
  return 'running';
}

/** Chương trình sắp diễn ra gần nhất (để trang chủ / trang Flash Sale báo "Bắt đầu lúc …"). */
export async function nextUpcomingSale(env) {
  const row = await env.DB.prepare(
    `SELECT s.id, s.name, s.starts_at, s.ends_at FROM flash_sales s
     WHERE s.status = 'active' AND s.starts_at > ${NOW}
       AND EXISTS (SELECT 1 FROM flash_sale_items i WHERE i.sale_id = s.id)
     ORDER BY s.starts_at ASC LIMIT 1`,
  ).first();
  return row ? { name: row.name, startsAt: Number(row.starts_at) * 1000, endsAt: Number(row.ends_at) * 1000 } : null;
}
