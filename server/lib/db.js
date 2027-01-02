import { ensurePlatformTables } from '../platform/services.js';
import { INFO_PAGES, certImage } from '../../src/constants/info-content.js';
import { STAFF_ROLES, CUSTOMER_ROLES, ROLE_LABELS, MODULE_KEYS, permissionsFor } from './roles.js';

let _migratePromise = null;

const MIGRATIONS = [
  // v1 — customer accounts + affiliate fields
  `CREATE TABLE IF NOT EXISTS app_users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT,
    role TEXT NOT NULL DEFAULT 'customer',
    ref_code TEXT,
    is_affiliate INTEGER NOT NULL DEFAULT 0,
    tier TEXT NOT NULL DEFAULT 'ctv',
    commission_rate REAL NOT NULL DEFAULT 8,
    social TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_ref ON app_users(ref_code)`,

  // v2 — catalogue
  `CREATE TABLE IF NOT EXISTS categories (
    slug TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    icon TEXT,
    tint TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL,
    name TEXT NOT NULL,
    category_slug TEXT NOT NULL,
    brand TEXT,
    price INTEGER NOT NULL,
    price_old INTEGER,
    flash_price INTEGER,
    is_flash INTEGER NOT NULL DEFAULT 0,
    thumb TEXT,
    images TEXT,
    badge TEXT,
    short TEXT,
    description TEXT,
    sold INTEGER NOT NULL DEFAULT 0,
    rating REAL NOT NULL DEFAULT 5,
    review_count INTEGER NOT NULL DEFAULT 0,
    stock INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    sort_index INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_products_cat ON products(category_slug, active, sold DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_products_created ON products(active, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_products_flash ON products(is_flash, active, sold DESC)`,

  // v3 — reviews
  `CREATE TABLE IF NOT EXISTS reviews (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    user_id TEXT,
    name TEXT NOT NULL,
    rating INTEGER NOT NULL DEFAULT 5,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id, created_at DESC)`,

  // v4 — orders
  `CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    idempotency_key TEXT UNIQUE,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    address TEXT NOT NULL,
    note TEXT,
    subtotal INTEGER NOT NULL,
    shipping_fee INTEGER NOT NULL DEFAULT 0,
    discount INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL,
    payment_method TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    voucher_code TEXT,
    ref_code TEXT,
    affiliate_user_id TEXT,
    commission INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_aff ON orders(affiliate_user_id, created_at DESC)`,

  // v5 — order lines
  `CREATE TABLE IF NOT EXISTS order_items (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    product_id TEXT,
    name TEXT NOT NULL,
    thumb TEXT,
    price INTEGER NOT NULL,
    qty INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id)`,

  // v6 — vouchers
  `CREATE TABLE IF NOT EXISTS vouchers (
    code TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    value INTEGER NOT NULL,
    max_discount INTEGER,
    min_order INTEGER NOT NULL DEFAULT 0,
    label TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    expires_at INTEGER
  )`,

  // v7..v10 — (đã chạy) dọn catalogue của một thương hiệu cũ.
  //  Từ nay KHÔNG còn bước seed sản phẩm nào: catalogue là dữ liệu thật do quản trị viên tạo,
  //  xoá sản phẩm là xoá thật (trước đây `seedIfEmpty()` nạp lại toàn bộ khi bảng rỗng).
  //  Đơn hàng cũ KHÔNG bị ảnh hưởng: order_items đã lưu snapshot tên/giá/ảnh tại thời điểm mua.
  `DELETE FROM reviews`,
  `DELETE FROM products`,
  `DELETE FROM categories`,
  `DELETE FROM vouchers`,

  // v11 — màu nhãn danh mục đổi theo bảng màu của logo (xanh lá + vàng kim).
  //  Chỉ đụng cột tint (màu hiển thị), không đổi slug/tên/danh mục của sản phẩm.
  `UPDATE categories SET tint = CASE slug
     WHEN 'gao-dac-san' THEN '#12763D'
     WHEN 'gao-hang-ngay' THEN '#0E6132'
     WHEN 'gao-lut-gao-mam' THEN '#1B8F4B'
     WHEN 'gao-nep' THEN '#C9A02E'
     WHEN 'combo-tiet-kiem' THEN '#A5811F'
     WHEN 'qua-tang' THEN '#BE8B1D'
     WHEN 'phu-kien-bao-quan' THEN '#667069'
     ELSE tint END`,

  // v12 — màu nhãn danh mục theo bảng màu LOGO VTVSHOP (đỏ · xanh lá · xanh dương).
  //  Chỉ đụng cột tint (màu hiển thị), không đổi slug/tên/danh mục hay sản phẩm.
  `UPDATE categories SET tint = CASE slug
     WHEN 'gao-dac-san' THEN '#E2231A'
     WHEN 'gao-hang-ngay' THEN '#C11A13'
     WHEN 'gao-lut-gao-mam' THEN '#14A44D'
     WHEN 'gao-nep' THEN '#0E8039'
     WHEN 'combo-tiet-kiem' THEN '#1257A8'
     WHEN 'qua-tang' THEN '#0D4180'
     WHEN 'phu-kien-bao-quan' THEN '#6B7280'
     ELSE tint END`,

  // v13 — chương trình bảo hiểm (nguồn cấu hình cho dashboard: hạn mức, ngân sách, phí/suất).
  `CREATE TABLE IF NOT EXISTS insurance_programs (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    partner TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    quota_total INTEGER NOT NULL DEFAULT 0,
    budget_total INTEGER NOT NULL DEFAULT 0,
    premium_fee INTEGER NOT NULL DEFAULT 0,
    benefit_amount INTEGER NOT NULL DEFAULT 0,
    duration_days INTEGER NOT NULL DEFAULT 30,
    min_bags INTEGER NOT NULL DEFAULT 1,
    starts_at INTEGER NOT NULL,
    ends_at INTEGER,
    terms TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_programs_status ON insurance_programs(status, starts_at DESC)`,

  // v14 — suất bảo hiểm được cấp (1 túi hợp lệ = 1 suất = 1 người được bảo hiểm).
  //  seq + order_code UNIQUE: cấp lại nhiều lần cũng không sinh trùng suất cho cùng một túi.
  `CREATE TABLE IF NOT EXISTS insurance_policies (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    program_id TEXT NOT NULL,
    order_code TEXT,
    order_id TEXT,
    seq INTEGER NOT NULL DEFAULT 1,
    product_name TEXT,
    customer_name TEXT,
    customer_phone TEXT,
    customer_email TEXT,
    beneficiary_name TEXT,
    beneficiary_id TEXT,
    beneficiary_dob TEXT,
    status TEXT NOT NULL DEFAULT 'issued',
    premium_fee INTEGER NOT NULL DEFAULT 0,
    premium_status TEXT NOT NULL DEFAULT 'pending',
    premium_paid_at INTEGER,
    benefit_amount INTEGER NOT NULL DEFAULT 0,
    qr_token TEXT UNIQUE NOT NULL,
    agent_code TEXT,
    issued_at INTEGER NOT NULL,
    activated_at INTEGER,
    expires_at INTEGER
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_policies_bag ON insurance_policies(order_code, seq)`,
  `CREATE INDEX IF NOT EXISTS idx_policies_program ON insurance_policies(program_id, status, issued_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_policies_status ON insurance_policies(status, issued_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_policies_order ON insurance_policies(order_code)`,
  `CREATE INDEX IF NOT EXISTS idx_policies_premium ON insurance_policies(premium_status, issued_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_policies_agent ON insurance_policies(agent_code, issued_at DESC)`,

  // v15 — đại lý / điểm bán / KOC phân phối túi gạo kèm quyền lợi.
  `CREATE TABLE IF NOT EXISTS agents (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'dealer',
    phone TEXT,
    email TEXT,
    region TEXT,
    tier TEXT,
    commission_rate REAL NOT NULL DEFAULT 8,
    credit_limit INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    note TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_agents_status ON agents(status, created_at DESC)`,

  // v16 — vận chuyển: 1 đơn ↔ 1 vận đơn (order_code UNIQUE để upsert).
  `CREATE TABLE IF NOT EXISTS shipments (
    id TEXT PRIMARY KEY,
    order_code TEXT UNIQUE NOT NULL,
    carrier TEXT,
    tracking_code TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    fee INTEGER NOT NULL DEFAULT 0,
    province TEXT,
    note TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_shipments_status ON shipments(status, created_at DESC)`,

  // v17 — marketing: ngân sách/chi phí/hiệu quả theo kênh.
  `CREATE TABLE IF NOT EXISTS marketing_campaigns (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    channel TEXT NOT NULL DEFAULT 'facebook',
    status TEXT NOT NULL DEFAULT 'planned',
    budget INTEGER NOT NULL DEFAULT 0,
    spent INTEGER NOT NULL DEFAULT 0,
    orders INTEGER NOT NULL DEFAULT 0,
    revenue INTEGER NOT NULL DEFAULT 0,
    starts_at INTEGER,
    ends_at INTEGER,
    note TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_campaigns_status ON marketing_campaigns(status, starts_at DESC)`,

  // v18 — nội dung: trang thông tin / banner / FAQ và trạng thái xuất bản.
  `CREATE TABLE IF NOT EXISTS content_entries (
    id TEXT PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'page',
    status TEXT NOT NULL DEFAULT 'published',
    summary TEXT,
    body TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_content_type ON content_entries(type, updated_at DESC)`,

  // v19 — tồn kho: mọi biến động nhập/xuất/điều chỉnh đều ghi sổ (audit trail).
  `CREATE TABLE IF NOT EXISTS inventory_movements (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    product_name TEXT,
    kind TEXT NOT NULL,
    qty INTEGER NOT NULL,
    stock_after INTEGER NOT NULL,
    note TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_movements_product ON inventory_movements(product_id, created_at DESC)`,

  // v20 — đối soát doanh thu / phí bảo hiểm theo kỳ với từng đối tác.
  `CREATE TABLE IF NOT EXISTS reconciliations (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    channel TEXT NOT NULL,
    period_from INTEGER NOT NULL,
    period_to INTEGER NOT NULL,
    system_amount INTEGER NOT NULL DEFAULT 0,
    partner_amount INTEGER NOT NULL DEFAULT 0,
    premium_amount INTEGER NOT NULL DEFAULT 0,
    policies INTEGER NOT NULL DEFAULT 0,
    variance INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'draft',
    note TEXT,
    created_at INTEGER NOT NULL,
    confirmed_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_recon_status ON reconciliations(status, created_at DESC)`,

  // v21 — index cho danh sách/ báo cáo admin (lọc theo trạng thái + sắp xếp theo thời gian).
  `CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status, created_at DESC)`,

  // v22 — chương trình bảo hiểm mặc định, số liệu lấy từ thể lệ đã công bố trên site.
  `INSERT INTO insurance_programs (id, code, name, partner, status, quota_total, budget_total, premium_fee, benefit_amount, duration_days, min_bags, starts_at, ends_at, terms, created_at)
   VALUES ('prog-vietcam-pa30', 'VIETCAM-PA30', 'Quyền lợi bảo hiểm tai nạn 30 ngày', 'Đơn vị bảo hiểm đang cập nhật', 'active',
     100000, 1500000000, 15000, 30000000, 30, 1, ${Math.floor(Date.now() / 1000)}, NULL,
     'Mỗi túi gạo hợp lệ trong đơn từ 5kg tương ứng một suất bảo hiểm tai nạn 30 ngày, quyền lợi tử vong do tai nạn 30.000.000 đồng/người. Việt Cam thanh toán phí bảo hiểm.', ${Math.floor(Date.now() / 1000)})
   ON CONFLICT (id) DO NOTHING`,

  // v23 — mục nội dung tương ứng các trang thông tin đang chạy trên site.
  `INSERT INTO content_entries (id, slug, title, type, status, summary, body, created_at, updated_at) VALUES
     ('ct-bao-hiem', 'chuong-trinh-bao-hiem', 'Chương trình quyền lợi bảo hiểm', 'page', 'published',
      'Thể lệ, hạn mức và cách nhận quyền lợi bảo hiểm tai nạn 30 ngày.', 'Nội dung thể lệ chương trình hiển thị tại trang /trang/chuong-trinh-bao-hiem.', ${Math.floor(Date.now() / 1000)}, ${Math.floor(Date.now() / 1000)}),
     ('ct-doi-tra', 'chinh-sach-doi-tra', 'Chính sách đổi trả', 'page', 'published',
      'Đổi trả trong 7 ngày, hoàn tiền nếu túi gạo không đúng mô tả.', 'Nội dung chính sách đổi trả hiển thị tại trang /trang/chinh-sach-doi-tra.', ${Math.floor(Date.now() / 1000)}, ${Math.floor(Date.now() / 1000)}),
     ('ct-bao-mat', 'chinh-sach-bao-mat', 'Chính sách bảo mật', 'page', 'published',
      'Dữ liệu hồ sơ quyền lợi bảo hiểm là dữ liệu nhạy cảm, chỉ dùng để xử lý hồ sơ.', 'Nội dung chính sách bảo mật hiển thị tại trang /trang/chinh-sach-bao-mat.', ${Math.floor(Date.now() / 1000)}, ${Math.floor(Date.now() / 1000)})
   ON CONFLICT (slug) DO NOTHING`,
];

// Migration thêm mới PHẢI khai báo id tường minh ở đây (>= 47).
// Vì sao: bản trước của app đã ghi version 1..46 vào _nx_migrations, còn mảng MIGRATIONS phía trên
// chỉ còn 23 phần tử nên version = index + 1. Thêm phần tử vào mảng đó sẽ trùng version đã ghi và
// bị BỎ QUA vĩnh viễn — nên mọi migration mới khai báo id riêng trong EXTRA_MIGRATIONS.
const EXTRA_MIGRATIONS = [
  {
    id: 47,
    // v47 — danh mục là CẤU TRÚC site (form tạo sản phẩm bắt buộc chọn danh mục), nạp một lần.
    //  KHÔNG seed sản phẩm / đánh giá / voucher: đó phải là dữ liệu thật của Việt Cam.
    sql: `INSERT INTO categories (slug, name, icon, tint, sort_order) VALUES
      ('gao-dac-san', 'Gạo đặc sản', 'wheat', '#E2231A', 0),
      ('gao-hang-ngay', 'Gạo hàng ngày', 'package', '#C11A13', 1),
      ('gao-lut-gao-mam', 'Gạo lứt & Gạo mầm', 'leaf', '#14A44D', 2),
      ('gao-nep', 'Gạo nếp', 'soup', '#0E8039', 3),
      ('combo-tiet-kiem', 'Combo tiết kiệm', 'boxes', '#1257A8', 4),
      ('qua-tang', 'Quà tặng & Doanh nghiệp', 'gift', '#0D4180', 5),
      ('phu-kien-bao-quan', 'Hũ & Phụ kiện bảo quản', 'archive', '#667069', 6)
     ON CONFLICT (slug) DO NOTHING`,
  },
  {
    id: 48,
    // v48 — ba mảng kinh doanh của Việt Cam lên mục "Danh mục nổi bật" ở trang chủ.
    //  sort_order âm để đứng trước các danh mục gạo mà KHÔNG phải sửa sort_order của chúng.
    //  Chỉ thêm danh mục (cấu trúc site) — không thêm sản phẩm: sản phẩm là dữ liệu thật của chủ shop.
    sql: `INSERT INTO categories (slug, name, icon, tint, sort_order) VALUES
      ('vietcam-credit', 'Việt Cam Credit', 'credit-card', '#E2231A', -3),
      ('vietcam-dau-tu', 'Việt Cam Đầu Tư', 'trending-up', '#1257A8', -2),
      ('vietcam-bao-hiem', 'Việt Cam Bảo Hiểm', 'shield-check', '#14A44D', -1)
     ON CONFLICT (slug) DO NOTHING`,
  },
  {
    id: 49,
    // v49 — gạo lên trước, ba mảng Việt Cam (Credit / Đầu Tư / Bảo Hiểm) xuống cuối;
    //  icon mới hợp với cửa hàng gạo. Mỗi câu một dòng UPDATE để chạy được cả SQLite lẫn Postgres.
    sql: `UPDATE categories SET
        sort_order = CASE slug
          WHEN 'gao-dac-san' THEN 0
          WHEN 'gao-hang-ngay' THEN 1
          WHEN 'gao-lut-gao-mam' THEN 2
          WHEN 'gao-nep' THEN 3
          WHEN 'combo-tiet-kiem' THEN 4
          WHEN 'qua-tang' THEN 5
          WHEN 'phu-kien-bao-quan' THEN 6
          WHEN 'vietcam-credit' THEN 7
          WHEN 'vietcam-dau-tu' THEN 8
          WHEN 'vietcam-bao-hiem' THEN 9
          ELSE sort_order END,
        icon = CASE slug
          WHEN 'gao-dac-san' THEN 'wheat'
          WHEN 'gao-hang-ngay' THEN 'cooking-pot'
          WHEN 'gao-lut-gao-mam' THEN 'sprout'
          WHEN 'gao-nep' THEN 'soup'
          WHEN 'combo-tiet-kiem' THEN 'package-open'
          WHEN 'qua-tang' THEN 'gift'
          WHEN 'phu-kien-bao-quan' THEN 'amphora'
          WHEN 'vietcam-credit' THEN 'hand-coins'
          WHEN 'vietcam-dau-tu' THEN 'chart-column-increasing'
          WHEN 'vietcam-bao-hiem' THEN 'shield-plus'
          ELSE icon END`,
  },
  {
    id: 50,
    // v50 — phân quyền theo bộ phận + nhật ký thao tác + trạng thái thanh toán + chống bán vượt tồn.
    //  - app_users.status: 'active' | 'locked' (khoá tài khoản nhân viên nghỉ việc mà không xoá lịch sử).
    //  - audit_logs: CHỈ được thêm — trigger chặn UPDATE/DELETE, kể cả từ code server.
    //  - orders.payment_*: kế toán xác nhận đã thu tiền, độc lập với trạng thái giao hàng.
    //  - products.weight_kg + insurance_programs.min_bag_kg: điều kiện "túi từ X kg" cho bảo hiểm.
    //  - CHECK stock >= 0: hai khách mua cùng túi cuối → giao dịch thứ hai bị huỷ thay vì bán âm kho.
    sql: `ALTER TABLE app_users ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid';
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at INTEGER;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_ref TEXT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_by TEXT;
      ALTER TABLE products ADD COLUMN IF NOT EXISTS weight_kg REAL;
      ALTER TABLE insurance_programs ADD COLUMN IF NOT EXISTS min_bag_kg REAL NOT NULL DEFAULT 0;
      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT,
        actor_email TEXT,
        actor_role TEXT,
        module TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT,
        summary TEXT NOT NULL,
        detail TEXT,
        ip TEXT,
        status INTEGER NOT NULL DEFAULT 200,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs (actor_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_module ON audit_logs (module, created_at DESC);
      CREATE OR REPLACE FUNCTION audit_logs_readonly() RETURNS trigger AS $fn$
        BEGIN RAISE EXCEPTION 'audit_logs là nhật ký chỉ-thêm, không được sửa hoặc xoá'; END
      $fn$ LANGUAGE plpgsql;
      DROP TRIGGER IF EXISTS audit_logs_no_change ON audit_logs;
      CREATE TRIGGER audit_logs_no_change BEFORE UPDATE OR DELETE ON audit_logs
        FOR EACH ROW EXECUTE FUNCTION audit_logs_readonly();
      UPDATE products SET stock = 0 WHERE stock < 0;
      DO $do$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_stock_nonneg') THEN
          ALTER TABLE products ADD CONSTRAINT products_stock_nonneg CHECK (stock >= 0);
        END IF;
      END $do$;`,
  },
  {
    id: 51,
    // v51 — banner trang chủ quản lý từ admin (/admin/banner) thay cho nội dung cố định trong code.
    //  placement 'hero' = slide lớn, 'side' = thẻ nhỏ bên phải. Hẹn giờ bằng starts_at / ends_at.
    //  Nạp sẵn đúng 3 slide + 2 thẻ đang có để trang chủ không đổi sau khi nâng cấp.
    sql: `CREATE TABLE IF NOT EXISTS banners (
        id TEXT PRIMARY KEY,
        placement TEXT NOT NULL DEFAULT 'hero',
        eyebrow TEXT,
        title TEXT NOT NULL,
        sub TEXT,
        image TEXT,
        cta1_label TEXT,
        cta1_href TEXT,
        cta2_label TEXT,
        cta2_href TEXT,
        tone TEXT NOT NULL DEFAULT 'red',
        icon TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        active INTEGER NOT NULL DEFAULT 1,
        starts_at INTEGER,
        ends_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_banners_place ON banners (placement, active, sort_order);
      INSERT INTO banners (id, placement, eyebrow, title, sub, image, cta1_label, cta1_href, cta2_label, cta2_href, tone, icon, sort_order, active, created_at, updated_at) VALUES
      ('hero-1', 'hero', 'Gạo Việt cho bữa cơm Việt', 'Gửi trọn an tâm trong từng túi gạo',
       'Gạo ST25, gạo thơm, gạo lứt, gạo nếp chọn lọc từ vùng trồng Việt Nam. Đóng túi kín, ghi rõ quy cách, giao 1–3 ngày toàn quốc.',
       '/images/hero-1.jpg',
       'Xem gạo đặc sản', '/danh-muc/gao-dac-san', 'Chương trình quyền lợi', '/trang/chuong-trinh-bao-hiem', 'red', NULL, 1, 1, 0, 0),
      ('hero-2', 'hero', 'Từ vùng trồng đến bữa cơm', 'Gạo mới theo lứa, quy cách rõ ràng',
       'Túi 1kg, 2kg, 5kg, 10kg, 25kg — chọn đúng lượng dùng cho gia đình. Mỗi túi có mã lô để đối chiếu khi cần hỗ trợ.',
       '/images/hero-2.jpg',
       'Gạo dùng hàng ngày', '/danh-muc/gao-hang-ngay', 'Combo tiết kiệm', '/danh-muc/combo-tiet-kiem', 'red', NULL, 2, 1, 0, 0),
      ('hero-3', 'hero', 'Mua gạo, thêm an tâm', 'Mua gạo trên 5kg — nhận quyền lợi bảo vệ gia đình',
       'Chương trình tặng bảo hiểm tai nạn 30 ngày cho người được bảo hiểm theo thể lệ. Điều kiện và cách nhận quyền lợi có tại trang chương trình.',
       '/images/hero-3.jpg',
       'Xem thể lệ chương trình', '/trang/chuong-trinh-bao-hiem', 'Trở thành KOC', '/affiliate', 'red', NULL, 3, 1, 0, 0),
      ('side-1', 'side', NULL, 'Flash Sale mỗi ngày', 'Giảm tới 62% — số lượng có hạn', NULL,
       'Săn ngay', '/flash-sale', NULL, NULL, 'red', 'zap', 1, 1, 0, 0),
      ('side-2', 'side', NULL, 'KOC & Cộng tác viên', 'Hoa hồng tới 12% mỗi đơn hàng', NULL,
       'Tham gia miễn phí', '/affiliate', NULL, NULL, 'green', 'trending-up', 2, 1, 0, 0)
      ON CONFLICT (id) DO NOTHING;`,
  },
  {
    id: 52,
    // v52 — danh sách quyền lợi hiển thị trên poster giới thiệu bảo hiểm (/bao-hiem):
    //  JSON [{ icon, title, amount, note }]. Trống → poster dùng benefit_amount như trước.
    sql: `ALTER TABLE insurance_programs ADD COLUMN IF NOT EXISTS benefits TEXT;`,
  },
  {
    id: 53,
    // v53 — hệ thống bài viết (Tin tức / Blog). Bảng MỚI, không đụng bảng cũ.
    //  status: draft | published. "Lên lịch" = published + publish_at ở tương lai (tới giờ tự hiện).
    //  body là HTML đã làm sạch (server/lib/html.js) — không bao giờ lưu HTML thô từ trình duyệt.
    //  post_categories: 3 chuyên mục khởi tạo (cấu hình, không phải dữ liệu mẫu) — sửa/xoá trong admin.
    sql: `CREATE TABLE IF NOT EXISTS posts (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        excerpt TEXT,
        body TEXT,
        cover TEXT,
        cover_alt TEXT,
        category TEXT,
        tags TEXT,
        meta_title TEXT,
        meta_description TEXT,
        og_image TEXT,
        status TEXT NOT NULL DEFAULT 'draft',
        publish_at INTEGER,
        author_id TEXT,
        author_name TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_posts_public ON posts (status, publish_at DESC);
      CREATE INDEX IF NOT EXISTS idx_posts_category ON posts (category, publish_at DESC);
      CREATE TABLE IF NOT EXISTS post_categories (
        slug TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0
      );
      INSERT INTO post_categories (slug, name, description, sort_order) VALUES
        ('kien-thuc-gao', 'Kiến thức về gạo', 'Giống gạo, vùng trồng, cách chọn và bảo quản gạo.', 1),
        ('meo-bep', 'Mẹo bếp & món ngon', 'Cách nấu cơm ngon và các món ăn từ gạo.', 2),
        ('tin-viet-cam', 'Tin Việt Cam', 'Hoạt động, chương trình và thông báo của Việt Cam.', 3)
      ON CONFLICT (slug) DO NOTHING;`,
  },
  {
    id: 54,
    // v54 — chương trình khuyến mãi: thời gian bắt đầu, giới hạn tổng lượt, giới hạn mỗi khách,
    //  số lượt đã dùng (tăng nguyên tử khi đặt đơn, trả lại khi huỷ đơn). Mã cũ: NULL = không giới hạn.
    sql: `ALTER TABLE vouchers ADD COLUMN IF NOT EXISTS starts_at INTEGER;
      ALTER TABLE vouchers ADD COLUMN IF NOT EXISTS usage_limit INTEGER;
      ALTER TABLE vouchers ADD COLUMN IF NOT EXISTS per_customer_limit INTEGER;
      ALTER TABLE vouchers ADD COLUMN IF NOT EXISTS used_count INTEGER NOT NULL DEFAULT 0;`,
  },
  {
    id: 55,
    // v55 — chặn vượt giới hạn lượt dùng mã ngay trong DB: hai khách dùng lượt cuối cùng lúc thì
    //  giao dịch thứ hai thất bại (giống products_stock_nonneg cho tồn kho).
    sql: `DO $do$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vouchers_usage_cap') THEN
          ALTER TABLE vouchers ADD CONSTRAINT vouchers_usage_cap CHECK (usage_limit IS NULL OR used_count <= usage_limit);
        END IF;
      END $do$;`,
  },
  {
    id: 56,
    // v56 — Flash Sale theo chương trình (thay cho ô "giá flash" cố định trên từng sản phẩm).
    //  flash_sales: khung giờ + trạng thái do admin đặt (active | paused | ended). "Đang chạy / Sắp diễn ra /
    //   Đã kết thúc" được TÍNH theo giờ hiện tại → tự bật/tắt đúng giờ, không cần tác vụ định kỳ.
    //  flash_sale_items: giá flash + số suất (quota) cho từng sản phẩm; sold tăng nguyên tử khi đặt đơn,
    //   giảm khi huỷ đơn. CHECK chặn bán vượt số suất ngay trong DB (2 khách mua suất cuối cùng lúc).
    //  order_items.flash_item_id: dòng hàng nào mua theo giá flash (để trả suất khi huỷ, báo cáo).
    //  products.flash_price / is_flash: KHÔNG dùng nữa (giữ cột, không xoá dữ liệu).
    sql: `CREATE TABLE IF NOT EXISTS flash_sales (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        starts_at BIGINT NOT NULL,
        ends_at BIGINT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        note TEXT,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        CONSTRAINT flash_sales_window CHECK (ends_at > starts_at)
      );
      CREATE INDEX IF NOT EXISTS idx_flash_sales_window ON flash_sales(status, starts_at, ends_at);
      CREATE TABLE IF NOT EXISTS flash_sale_items (
        id TEXT PRIMARY KEY,
        sale_id TEXT NOT NULL REFERENCES flash_sales(id) ON DELETE CASCADE,
        product_id TEXT NOT NULL,
        flash_price INTEGER NOT NULL,
        quota INTEGER NOT NULL,
        sold INTEGER NOT NULL DEFAULT 0,
        per_order_limit INTEGER NOT NULL DEFAULT 0,
        sort INTEGER NOT NULL DEFAULT 0,
        CONSTRAINT flash_item_cap CHECK (sold >= 0 AND sold <= quota),
        CONSTRAINT flash_item_price CHECK (flash_price > 0),
        UNIQUE (sale_id, product_id)
      );
      CREATE INDEX IF NOT EXISTS idx_flash_items_product ON flash_sale_items(product_id);
      ALTER TABLE order_items ADD COLUMN IF NOT EXISTS flash_item_id TEXT;`,
  },
  {
    id: 57,
    // v57 — trang Hệ thống đại lý công khai (/dai-ly). Thêm cột vào bảng agents sẵn có (không tạo bảng
    //  trùng): chỉ đại lý được bật is_public mới hiện trên web; hoa hồng / hạn mức công nợ / ghi chú
    //  nội bộ KHÔNG BAO GIỜ trả ra API công khai.
    sql: `ALTER TABLE agents ADD COLUMN IF NOT EXISTS is_public INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE agents ADD COLUMN IF NOT EXISTS slug TEXT;
      ALTER TABLE agents ADD COLUMN IF NOT EXISTS address TEXT;
      ALTER TABLE agents ADD COLUMN IF NOT EXISTS province TEXT;
      ALTER TABLE agents ADD COLUMN IF NOT EXISTS district TEXT;
      ALTER TABLE agents ADD COLUMN IF NOT EXISTS hours TEXT;
      ALTER TABLE agents ADD COLUMN IF NOT EXISTS intro TEXT;
      ALTER TABLE agents ADD COLUMN IF NOT EXISTS logo TEXT;
      ALTER TABLE agents ADD COLUMN IF NOT EXISTS photo TEXT;
      ALTER TABLE agents ADD COLUMN IF NOT EXISTS zalo TEXT;
      ALTER TABLE agents ADD COLUMN IF NOT EXISTS map_url TEXT;
      ALTER TABLE agents ADD COLUMN IF NOT EXISTS public_order INTEGER NOT NULL DEFAULT 0;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_agents_slug ON agents(slug) WHERE slug IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_agents_public ON agents(is_public, province);`,
  },
  {
    id: 58,
    // v58 — JWT (access + refresh token rotation) & RBAC trong database.
    //  - user_sessions: mỗi lần đăng nhập một phiên (thiết bị); thu hồi được từng phiên.
    //  - refresh_tokens: chỉ lưu BĂM của refresh token; used_at để phát hiện dùng lại (rotation).
    //  - app_users: đếm đăng nhập sai + thời điểm hết tạm khoá; mốc đăng nhập cuối.
    //  - roles / role_permissions / user_roles: vai trò & quyền sửa được trên Admin; một tài khoản
    //    nhiều vai trò. Nạp sẵn đúng bộ quyền đang dùng (không đổi hành vi), chuyển app_users.role
    //    sang user_roles, và cấp thêm 'super_admin' cho các tài khoản đang là 'admin'.
    sql: rbacSeedSql(),
  },
  {
    id: 59,
    // v59 — Hồ sơ khách hàng (GĐ2): loại khách cá nhân / doanh nghiệp do KHÁCH tự khai (sỉ / đại lý /
    // NPP KHÔNG lưu ở đây — chỉ có khi được duyệt, qua user_roles), tên doanh nghiệp, mã số thuế,
    // ghi chú nội bộ; sổ địa chỉ giao hàng (tối đa 1 địa chỉ mặc định mỗi khách, ràng buộc ở DB).
    sql: `ALTER TABLE app_users ADD COLUMN IF NOT EXISTS customer_type TEXT NOT NULL DEFAULT 'individual';
      ALTER TABLE app_users ADD COLUMN IF NOT EXISTS company_name TEXT;
      ALTER TABLE app_users ADD COLUMN IF NOT EXISTS tax_code TEXT;
      ALTER TABLE app_users ADD COLUMN IF NOT EXISTS admin_note TEXT;
      ALTER TABLE app_users ADD COLUMN IF NOT EXISTS updated_at INTEGER;
      CREATE TABLE IF NOT EXISTS customer_addresses (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
        label TEXT,
        recipient TEXT NOT NULL,
        phone TEXT NOT NULL,
        province TEXT NOT NULL,
        district TEXT NOT NULL,
        ward TEXT NOT NULL,
        detail TEXT NOT NULL,
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_addresses_user ON customer_addresses(user_id, is_default DESC, updated_at DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_addresses_one_default ON customer_addresses(user_id) WHERE is_default = 1;`,
  },
  {
    id: 60,
    // v60 — Đăng ký trở thành khách sỉ / đại lý / nhà phân phối (GĐ2 mục 3). Hồ sơ gắn với tài khoản
    // người nộp; mỗi tài khoản chỉ 1 hồ sơ đang chờ duyệt (ràng buộc DB). Duyệt → cấp vai trò qua
    // user_roles. agents.user_id / application_id: liên kết mục đại lý công khai với tài khoản được duyệt.
    // Quyền mới 'doi-tac' (duyệt hồ sơ) nạp theo bộ mặc định cho các vai trò hệ thống đang có.
    sql: `CREATE TABLE IF NOT EXISTS partner_applications (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
        requested_type TEXT NOT NULL CHECK (requested_type IN ('wholesale', 'agent', 'distributor')),
        legal_name TEXT NOT NULL,
        store_name TEXT NOT NULL,
        representative TEXT NOT NULL,
        phone TEXT NOT NULL,
        email TEXT NOT NULL,
        business_address TEXT NOT NULL,
        province TEXT NOT NULL,
        tax_code TEXT,
        business_area TEXT NOT NULL,
        demand TEXT NOT NULL,
        monthly_kg INTEGER,
        note TEXT,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'revoked')),
        approved_type TEXT,
        review_note TEXT,
        admin_note TEXT,
        reviewed_by TEXT,
        reviewed_at INTEGER,
        agent_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_partner_apps_status ON partner_applications(status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_partner_apps_user ON partner_applications(user_id, created_at DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_partner_apps_one_pending ON partner_applications(user_id) WHERE status = 'pending';
      ALTER TABLE agents ADD COLUMN IF NOT EXISTS user_id TEXT;
      ALTER TABLE agents ADD COLUMN IF NOT EXISTS application_id TEXT;
      ${newModuleSeedSql('doi-tac')}`,
  },
  {
    id: 61,
    // v61 — Chính sách giá sỉ (GĐ4 mục 2). Mọi mức giá / ngưỡng số lượng do admin nhập, không hardcode.
    //  - price_lists: bảng giá (thời gian áp dụng, bật/tắt), gán cho nhóm khách qua price_list_groups
    //    (role_key: wholesale / agent / distributor — chỉ tài khoản đã được duyệt mới có các vai trò này).
    //  - price_list_items: giá theo bậc số lượng — mỗi dòng là đơn giá MỘT TÚI khi dòng hàng đạt từ min_kg trở lên.
    //  - customer_prices: giá thoả thuận riêng cho từng khách (ưu tiên cao nhất).
    //  - order_items.price_source / retail_price: lưu nguồn giá và giá lẻ tại thời điểm đặt (đối soát).
    sql: `CREATE TABLE IF NOT EXISTS price_lists (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        status TEXT NOT NULL DEFAULT 'inactive' CHECK (status IN ('active', 'inactive')),
        starts_at INTEGER,
        ends_at INTEGER,
        created_by TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
      );
      CREATE TABLE IF NOT EXISTS price_list_groups (
        price_list_id TEXT NOT NULL REFERENCES price_lists(id) ON DELETE CASCADE,
        role_key TEXT NOT NULL CHECK (role_key IN ('wholesale', 'agent', 'distributor')),
        PRIMARY KEY (price_list_id, role_key)
      );
      CREATE TABLE IF NOT EXISTS price_list_items (
        id TEXT PRIMARY KEY,
        price_list_id TEXT NOT NULL REFERENCES price_lists(id) ON DELETE CASCADE,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        min_kg REAL NOT NULL DEFAULT 0 CHECK (min_kg >= 0),
        unit_price INTEGER NOT NULL CHECK (unit_price > 0),
        UNIQUE (price_list_id, product_id, min_kg)
      );
      CREATE INDEX IF NOT EXISTS idx_price_items_product ON price_list_items(product_id);
      CREATE TABLE IF NOT EXISTS customer_prices (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        unit_price INTEGER NOT NULL CHECK (unit_price > 0),
        starts_at INTEGER,
        ends_at INTEGER,
        note TEXT,
        created_by TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE (user_id, product_id),
        CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
      );
      ALTER TABLE order_items ADD COLUMN IF NOT EXISTS price_source TEXT;
      ALTER TABLE order_items ADD COLUMN IF NOT EXISTS retail_price INTEGER;
      ${newModuleSeedSql('bang-gia')}`,
  },
  {
    id: 62,
    // v62 — Đặt hàng B2B & yêu cầu báo giá (GĐ4 mục 3).
    //  - orders.order_type: retail (giá lẻ) / b2b (có dòng giá sỉ hoặc giá riêng) / quote (từ báo giá);
    //    đơn cũ có dòng giá sỉ được gắn lại b2b. orders.quotation_id: báo giá nguồn.
    //  - quotations / quotation_items: khách gửi yêu cầu → nhân viên lập báo giá (đơn giá, chiết khấu,
    //    phí vận chuyển, hạn hiệu lực) → khách đồng ý thì tạo đơn hàng trong cùng giao dịch.
    //    revision tăng mỗi lần gửi báo giá: khách chỉ đồng ý được đúng bản mình đã xem.
    sql: `ALTER TABLE orders ADD COLUMN IF NOT EXISTS order_type TEXT NOT NULL DEFAULT 'retail';
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS quotation_id TEXT;
      CREATE INDEX IF NOT EXISTS idx_orders_type_created ON orders(order_type, created_at DESC);
      UPDATE orders SET order_type = 'b2b' WHERE order_type = 'retail' AND EXISTS (
        SELECT 1 FROM order_items oi WHERE oi.order_id = orders.id AND oi.price_source IN ('price_list', 'customer'));
      CREATE TABLE IF NOT EXISTS quotations (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'requested'
          CHECK (status IN ('requested', 'processing', 'quoted', 'ordered', 'declined', 'cancelled')),
        contact_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        email TEXT,
        company_name TEXT,
        tax_code TEXT,
        province TEXT NOT NULL,
        district TEXT NOT NULL,
        ward TEXT NOT NULL,
        detail_address TEXT NOT NULL,
        desired_date TEXT,
        customer_note TEXT,
        subtotal INTEGER NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
        discount INTEGER NOT NULL DEFAULT 0 CHECK (discount >= 0),
        shipping_fee INTEGER NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
        total INTEGER NOT NULL DEFAULT 0 CHECK (total >= 0),
        valid_until INTEGER,
        terms TEXT,
        admin_note TEXT,
        assigned_to TEXT,
        quoted_by TEXT,
        quoted_at INTEGER,
        revision INTEGER NOT NULL DEFAULT 0,
        response_note TEXT,
        responded_at INTEGER,
        order_id TEXT,
        order_code TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        CHECK (discount <= subtotal)
      );
      CREATE INDEX IF NOT EXISTS idx_quotations_user ON quotations(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_quotations_status ON quotations(status, created_at DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_quotations_order ON quotations(order_id) WHERE order_id IS NOT NULL;
      CREATE TABLE IF NOT EXISTS quotation_items (
        id TEXT PRIMARY KEY,
        quotation_id TEXT NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
        product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        thumb TEXT,
        weight_kg REAL,
        requested_qty INTEGER NOT NULL CHECK (requested_qty > 0),
        qty INTEGER NOT NULL CHECK (qty > 0),
        retail_price INTEGER,
        suggested_price INTEGER,
        suggested_source TEXT,
        unit_price INTEGER CHECK (unit_price IS NULL OR unit_price > 0),
        sort INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_quotation_items_quote ON quotation_items(quotation_id, sort);
      ${newModuleSeedSql('bao-gia')}`,
  },
  {
    id: 63,
    // v63 — Đăng ký mua hàng công nợ (GĐ5). Website chỉ tiếp nhận hồ sơ và hỗ trợ xét duyệt:
    // KHÔNG chấm điểm tín dụng, KHÔNG tự cấp / đổi hạn mức. Hạn mức đề nghị và hạn mức được duyệt lưu riêng.
    //  - credit_applications: hồ sơ (mỗi tài khoản 1 hồ sơ đang mở — ràng buộc DB).
    //  - credit_files: tài liệu đính kèm, lưu ở kho RIÊNG TƯ (không qua /api/media công khai);
    //    upload_chunks: phần file đang tải (mỗi request ≤ 3MB vì Vercel giới hạn thân request).
    //  - credit_profiles: chính sách công nợ đã duyệt của tài khoản (chỉ tạo khi duyệt hồ sơ).
    sql: `CREATE TABLE IF NOT EXISTS credit_applications (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'new'
          CHECK (status IN ('new', 'pending', 'reviewing', 'needs_info', 'approved', 'rejected', 'cancelled')),
        business_name TEXT NOT NULL,
        tax_code TEXT NOT NULL,
        business_address TEXT NOT NULL,
        representative TEXT NOT NULL,
        contact_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        email TEXT NOT NULL,
        website TEXT,
        products TEXT NOT NULL,
        monthly_kg INTEGER CHECK (monthly_kg IS NULL OR monthly_kg >= 0),
        monthly_value INTEGER CHECK (monthly_value IS NULL OR monthly_value >= 0),
        requested_limit INTEGER NOT NULL CHECK (requested_limit > 0),
        requested_term_days INTEGER NOT NULL CHECK (requested_term_days > 0),
        note TEXT,
        consent_at INTEGER NOT NULL,
        approved_limit INTEGER CHECK (approved_limit IS NULL OR approved_limit > 0),
        approved_term_days INTEGER CHECK (approved_term_days IS NULL OR approved_term_days > 0),
        review_note TEXT,
        admin_note TEXT,
        reviewed_by TEXT,
        reviewed_at INTEGER,
        approved_by TEXT,
        approved_at INTEGER,
        submitted_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_credit_apps_status ON credit_applications(status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_credit_apps_user ON credit_applications(user_id, created_at DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_credit_apps_one_open ON credit_applications(user_id)
        WHERE status IN ('new', 'pending', 'reviewing', 'needs_info');
      CREATE TABLE IF NOT EXISTS credit_files (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
        application_id TEXT REFERENCES credit_applications(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        content_type TEXT NOT NULL,
        size INTEGER NOT NULL CHECK (size > 0),
        storage_key TEXT,
        sha256 TEXT,
        status TEXT NOT NULL DEFAULT 'uploading' CHECK (status IN ('uploading', 'ready', 'removed')),
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_credit_files_app ON credit_files(application_id);
      CREATE INDEX IF NOT EXISTS idx_credit_files_user ON credit_files(user_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS upload_chunks (
        file_id TEXT NOT NULL REFERENCES credit_files(id) ON DELETE CASCADE,
        idx INTEGER NOT NULL CHECK (idx >= 0),
        data BYTEA NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (file_id, idx)
      );
      CREATE TABLE IF NOT EXISTS credit_profiles (
        user_id TEXT PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
        application_id TEXT REFERENCES credit_applications(id) ON DELETE SET NULL,
        credit_limit INTEGER NOT NULL CHECK (credit_limit > 0),
        term_days INTEGER NOT NULL CHECK (term_days > 0),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
        approved_by TEXT NOT NULL,
        approved_at INTEGER NOT NULL,
        status_note TEXT,
        updated_by TEXT,
        updated_at INTEGER NOT NULL
      );
      ${newModuleSeedSql('cong-no')}`,
  },
  {
    id: 64,
    // v64 — Ảnh đại diện tài khoản: link nội bộ /api/media/avatars/<uuid>.<ext> (ảnh đã cắt vuông ở trình duyệt).
    sql: `ALTER TABLE app_users ADD COLUMN IF NOT EXISTS avatar_url TEXT;`,
  },
  {
    id: 65,
    // v65 — Công nợ phải thu (GĐ6). Đơn thanh toán 'credit' chỉ ghi nhận công nợ KHI Việt Cam xác nhận đơn
    // (receivables, mỗi đơn tối đa 1 khoản). Khoản thu do kế toán nhập tay (receivable_payments, huỷ được
    // kèm lý do — không xoá). credit_reconciliations: biên bản đối chiếu công nợ tại một thời điểm.
    sql: `CREATE TABLE IF NOT EXISTS receivables (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
        order_id TEXT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE RESTRICT,
        order_code TEXT NOT NULL,
        amount INTEGER NOT NULL CHECK (amount >= 0),
        paid_amount INTEGER NOT NULL DEFAULT 0,
        term_days INTEGER NOT NULL CHECK (term_days > 0),
        recorded_at INTEGER NOT NULL,
        due_at INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'cancelled')),
        recorded_by TEXT NOT NULL,
        last_payment_id TEXT,
        updated_at INTEGER NOT NULL,
        CONSTRAINT receivables_paid_range CHECK (paid_amount >= 0 AND paid_amount <= amount)
      );
      CREATE INDEX IF NOT EXISTS idx_receivables_user ON receivables(user_id, status);
      CREATE INDEX IF NOT EXISTS idx_receivables_due ON receivables(status, due_at);
      CREATE TABLE IF NOT EXISTS receivable_payments (
        id TEXT PRIMARY KEY,
        receivable_id TEXT NOT NULL REFERENCES receivables(id) ON DELETE RESTRICT,
        user_id TEXT NOT NULL,
        amount INTEGER NOT NULL CHECK (amount > 0),
        method TEXT NOT NULL CHECK (method IN ('bank', 'cash', 'other')),
        reference TEXT,
        note TEXT,
        paid_at INTEGER NOT NULL,
        recorded_by TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        voided_at INTEGER,
        voided_by TEXT,
        void_reason TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_receivable_payments_rec ON receivable_payments(receivable_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_receivable_payments_user ON receivable_payments(user_id, created_at);
      CREATE TABLE IF NOT EXISTS credit_reconciliations (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
        as_of INTEGER NOT NULL,
        credit_limit INTEGER NOT NULL,
        outstanding INTEGER NOT NULL,
        overdue INTEGER NOT NULL,
        open_count INTEGER NOT NULL,
        note TEXT,
        confirmed_by TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_credit_recon_user ON credit_reconciliations(user_id, created_at);`,
  },
  {
    id: 66,
    // v66 — Tài khoản ngân hàng nhận thanh toán + VietQR + webhook SePay.
    //  - bank_accounts: Admin quản lý (Cài đặt → Thanh toán). Chỉ 1 tài khoản mặc định (chỉ mục duy nhất có điều kiện);
    //    tài khoản mặc định phải đang hoạt động. sepay_linked: Super Admin xác nhận đã cấu hình trên SePay Dashboard.
    //  - orders.pay_*: ảnh chụp tài khoản nhận tiền tại lúc đặt đơn (lịch sử không đổi khi Admin sửa tài khoản).
    //  - bank_transactions: giao dịch SePay gửi về; (provider, provider_txn_id) duy nhất → mỗi giao dịch xử lý 1 lần.
    //    Lưu số tài khoản / tên chủ TK nhận tiền tại thời điểm phát sinh. Không lưu khoá bí mật trong database.
    sql: `CREATE TABLE IF NOT EXISTS bank_accounts (
        id TEXT PRIMARY KEY,
        bank_code TEXT NOT NULL,
        bank_bin TEXT NOT NULL,
        bank_name TEXT NOT NULL,
        bank_full_name TEXT,
        account_number TEXT NOT NULL,
        account_holder TEXT NOT NULL,
        branch TEXT,
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
        display_order INTEGER NOT NULL DEFAULT 0,
        sepay_linked INTEGER NOT NULL DEFAULT 0 CHECK (sepay_linked IN (0, 1)),
        sepay_linked_by TEXT,
        sepay_linked_at INTEGER,
        created_by TEXT,
        updated_by TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        CONSTRAINT bank_accounts_default_active CHECK (is_default = 0 OR is_active = 1),
        CONSTRAINT bank_accounts_unique_number UNIQUE (bank_code, account_number)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_bank_accounts_one_default ON bank_accounts ((1)) WHERE is_default = 1;
      CREATE INDEX IF NOT EXISTS idx_bank_accounts_number ON bank_accounts (account_number);
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS pay_account_id TEXT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS pay_bank_code TEXT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS pay_bank_bin TEXT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS pay_bank_name TEXT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS pay_account_number TEXT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS pay_account_holder TEXT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS pay_branch TEXT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_txn_id TEXT;
      CREATE INDEX IF NOT EXISTS idx_orders_pay_account ON orders (pay_account_id);
      CREATE TABLE IF NOT EXISTS bank_transactions (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL DEFAULT 'sepay',
        provider_txn_id TEXT NOT NULL,
        bank_account_id TEXT,
        gateway TEXT,
        account_number TEXT,
        sub_account TEXT,
        account_holder TEXT,
        bank_name TEXT,
        transfer_type TEXT NOT NULL,
        amount INTEGER NOT NULL,
        content TEXT,
        reference_code TEXT,
        transaction_at INTEGER,
        payment_code TEXT,
        order_id TEXT,
        order_code TEXT,
        status TEXT NOT NULL CHECK (status IN ('matched', 'review', 'ignored', 'resolved')),
        reason TEXT,
        resolved_by TEXT,
        resolved_at INTEGER,
        resolve_note TEXT,
        raw TEXT,
        created_at INTEGER NOT NULL,
        CONSTRAINT bank_transactions_unique_txn UNIQUE (provider, provider_txn_id)
      );
      CREATE INDEX IF NOT EXISTS idx_bank_txn_status ON bank_transactions (status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_bank_txn_order ON bank_transactions (order_id);
      CREATE INDEX IF NOT EXISTS idx_bank_txn_account ON bank_transactions (bank_account_id);`,
  },
  {
    id: 67,
    // v67 — Bảo hiểm kép + kích hoạt khi mua ngoài (cửa hàng/đại lý): QR trên bao bì → /kich-hoat → đăng nhập + CCCD.
    //  - benefit_mode: 'all' = mỗi suất hưởng TẤT CẢ quyền lợi (MIC + Bảo Minh); 'choose' = chọn 1.
    //  - quality_title / quality_items: bảo hiểm chất lượng gạo (tự động theo lô, khách không kích hoạt).
    //  - insurance_policies.source: 'order' (cấp theo đơn web, mỗi túi 1 suất) | 'packaging' (tự kích hoạt khi mua ngoài).
    //  - id_hash: SHA-256 của số CCCD đã chuẩn hoá — để giới hạn MỖI CCCD TỐI ĐA 1 SUẤT ĐANG HIỆU LỰC khi tự kích hoạt.
    //    Chỉ mục duy nhất một phần chặn hai lần kích hoạt đồng thời cho cùng một CCCD.
    //  - consent_*: bằng chứng khách đồng ý chia sẻ thông tin cho đơn vị bảo hiểm.
    sql: `ALTER TABLE insurance_programs ADD COLUMN IF NOT EXISTS benefit_mode TEXT NOT NULL DEFAULT 'all';
      ALTER TABLE insurance_programs ADD COLUMN IF NOT EXISTS quality_title TEXT;
      ALTER TABLE insurance_programs ADD COLUMN IF NOT EXISTS quality_items TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'order';
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS user_id TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS beneficiary_relation TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS id_hash TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS consent_at INTEGER;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS consent_version TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS consent_ip TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS consent_ua TEXT;
      CREATE INDEX IF NOT EXISTS idx_policies_idhash ON insurance_policies (id_hash, status);
      CREATE INDEX IF NOT EXISTS idx_policies_user ON insurance_policies (user_id, issued_at DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_policies_pkg_active ON insurance_policies (id_hash)
        WHERE source = 'packaging' AND status = 'activated';`,
  },
  {
    id: 68,
    // v68 — Thông báo cho khu quản trị (khách đăng ký, đặt hàng, thanh toán, báo giá, hồ sơ đại lý / công nợ, bảo hiểm…).
    //  - admin_notifications.module: phân hệ được xem thông báo (lọc theo quyền của nhân viên).
    //  - admin_notification_state.seen_at: mốc 'đã xem đến' của từng nhân viên → số chưa đọc = thông báo mới hơn mốc này.
    sql: `CREATE TABLE IF NOT EXISTS admin_notifications (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        module TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT,
        link TEXT,
        ref TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_admin_notif_created ON admin_notifications (created_at DESC);
      CREATE TABLE IF NOT EXISTS admin_notification_state (
        user_id TEXT PRIMARY KEY,
        seen_at INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );`,
  },
  {
    id: 69,
    // v69 — Link đăng ký bảo hiểm của đơn vị bảo hiểm (vd. trang MIC). Có link → nút "Kích hoạt bảo hiểm",
    //  trang /kich-hoat và màn hình sau thanh toán đưa khách thẳng tới link này (kèm mã QR), không qua form.
    sql: `ALTER TABLE insurance_programs ADD COLUMN IF NOT EXISTS register_url TEXT;`,
  },
  {
    id: 70,
    // v70 — Cài đặt chung dạng khoá → JSON. Khoá 'shipping': phí giao hàng (Admin → Vận chuyển → Phí giao hàng).
    //  Khởi tạo đúng mức đang áp dụng trước đây (30.000₫ tiêu chuẩn, 45.000₫ giao nhanh, miễn phí từ 500.000₫).
    sql: `CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        updated_by TEXT
      );
      INSERT INTO app_settings (key, value, updated_at, updated_by)
      VALUES ('shipping', '{"freeThreshold":500000,"standard":{"enabled":true,"label":"Giao tiêu chuẩn","desc":"2–4 ngày · toàn quốc","fee":30000},"express":{"enabled":true,"label":"Giao nhanh nội thành","desc":"Trong 24h · Hà Nội & TP.HCM","fee":45000}}',
        EXTRACT(EPOCH FROM NOW())::INTEGER, 'migration')
      ON CONFLICT (key) DO NOTHING;`,
  },
  {
    id: 71,
    // v71 — Khoá 'credit_insurance': quyền lợi bảo hiểm Bảo Minh cho khách có hạn mức công nợ ĐƯỢC DUYỆT từ ngưỡng
    //  (chủ dự án chốt 17/12/2026: ngưỡng 200.000.000₫; gói "Bảo hiểm Chăm sóc sức khỏe" A 500tr / B 1 tỷ / C 300tr).
    //  Chỉnh trong Admin → Công nợ → Quyền lợi bảo hiểm.
    sql: `INSERT INTO app_settings (key, value, updated_at, updated_by)
      VALUES ('credit_insurance', '{"enabled":true,"minLimit":200000000,"insurer":"Bảo Minh","programName":"Bảo hiểm Chăm sóc sức khỏe","benefits":[{"code":"A","title":"Tử vong do ốm đau, bệnh tật, thai sản","amount":500000000},{"code":"B","title":"Tử vong, thương tật thân thể do tai nạn","amount":1000000000},{"code":"C","title":"Nằm viện, phẫu thuật do ốm đau, bệnh tật, thai sản","amount":300000000}],"note":"Áp dụng khi hạn mức công nợ được Việt Cam phê duyệt đạt mức tối thiểu. Quyền lợi theo quy tắc, điều kiện của Bảo Minh; Việt Cam liên hệ hướng dẫn thủ tục sau khi duyệt."}',
        EXTRACT(EPOCH FROM NOW())::INTEGER, 'migration')
      ON CONFLICT (key) DO NOTHING;`,
  },
  {
    id: 72,
    // v72 — Bỏ hẳn Bảo hiểm MIC (21/12/2026): chương trình chỉ còn Bảo hiểm Chăm sóc sức khỏe của Bảo Minh
    //  (A 20tr / B 50tr / C 10tr, tổng 80tr — theo poster và mẫu giấy chứng nhận của Bảo Minh Bến Nghé).
    //  - Chương trình: đối tác, thể lệ, tổng quyền lợi; bỏ link đăng ký trang MIC (micpro.mic.vn) → khách kích hoạt
    //    bằng CCCD ngay trên site và nhận giấy chứng nhận Bảo Minh.
    //  - Bài viết đã đăng còn nhắc MIC: thay đúng các câu đó (REPLACE — câu không còn thì bỏ qua, không đụng phần khác).
    sql: `UPDATE insurance_programs SET partner = 'Bảo Minh' WHERE partner ILIKE '%MIC%';
      UPDATE insurance_programs SET register_url = NULL WHERE register_url ILIKE '%mic.vn%';
      UPDATE insurance_programs SET benefit_amount = 80000000,
        terms = 'Khi mua 01 túi gạo Việt Cam 2kg hoặc 5kg, khách hàng được hưởng quyền lợi Bảo hiểm Chăm sóc sức khỏe của Bảo Minh trong thời hạn 01 tháng, tổng quyền lợi lên đến 80.000.000 đồng: (A) tử vong do ốm đau, bệnh tật, thai sản 20.000.000 đồng; (B) tử vong, thương tật thân thể do tai nạn 50.000.000 đồng; (C) nằm viện, phẫu thuật do ốm đau, bệnh tật, thai sản 10.000.000 đồng. Mỗi túi gạo tương ứng một suất bảo hiểm.'
        WHERE terms LIKE '%MIC%';
      UPDATE posts SET body = REPLACE(body,
        '(Bảo hiểm MIC 30 triệu đồng và Bảo hiểm Bảo Minh 80 triệu đồng)',
        '(Bảo hiểm Chăm sóc sức khỏe Bảo Minh, tổng quyền lợi lên đến 80 triệu đồng)')
        WHERE body LIKE '%Bảo hiểm MIC 30 triệu đồng%';
      UPDATE posts SET body = REPLACE(body,
        'được hưởng đồng thời <strong>Bảo hiểm MIC An Tâm</strong> và <strong>Bảo hiểm Sức khỏe Bảo Minh</strong> trong thời hạn 01 tháng',
        'được hưởng <strong>Bảo hiểm Chăm sóc sức khỏe Bảo Minh</strong> (tổng quyền lợi lên đến 80.000.000 đồng) trong thời hạn 01 tháng')
        WHERE body LIKE '%<strong>Bảo hiểm MIC An Tâm</strong> và%';
      UPDATE posts SET
        body = REPLACE(REPLACE(body,
          '<li>Giấy chứng nhận đối tác chiến lược với Bảo hiểm MIC Đông Sài Gòn và Bảo Minh Bến Nghé.</li>',
          '<li>Giấy chứng nhận đối tác chiến lược với Bảo Minh Bến Nghé.</li>'),
          'gồm Bảo hiểm MIC An Tâm và Bảo hiểm Sức khỏe Bảo Minh',
          'là Bảo hiểm Chăm sóc sức khỏe của Bảo Minh (tổng quyền lợi lên đến 80 triệu đồng)')
        WHERE body LIKE '%MIC Đông Sài Gòn%' OR body LIKE '%gồm Bảo hiểm MIC An Tâm%';
      UPDATE posts SET
        title = 'Mua gạo tặng bảo hiểm: hướng dẫn nhận quyền lợi Bảo Minh',
        excerpt = 'Mỗi túi gạo Việt Cam 2kg hoặc 5kg đủ điều kiện được hưởng Bảo hiểm Chăm sóc sức khỏe Bảo Minh trong 01 tháng, tổng quyền lợi lên đến 80 triệu đồng. Đây là cách nhận quyền lợi khi mua trên website và khi mua tại cửa hàng.',
        meta_title = 'Mua gạo tặng bảo hiểm Bảo Minh: cách nhận quyền lợi | Việt Cam',
        tags = REPLACE(tags, '"mic",', ''),
        body = REPLACE(REPLACE(REPLACE(body,
          'mỗi túi tương ứng một suất, hưởng đồng thời <strong>Bảo hiểm MIC An Tâm</strong> (quyền lợi đến 30.000.000 đồng) và <strong>Bảo hiểm Sức khỏe Bảo Minh</strong> (quyền lợi đến 80.000.000 đồng).',
          'mỗi túi tương ứng một suất <strong>Bảo hiểm Chăm sóc sức khỏe Bảo Minh</strong>, tổng quyền lợi đến 80.000.000 đồng: tử vong do ốm đau, bệnh tật, thai sản 20.000.000 đồng; tử vong, thương tật thân thể do tai nạn 50.000.000 đồng; nằm viện, phẫu thuật do ốm đau, bệnh tật, thai sản 10.000.000 đồng.'),
          'Đây là hai quyền lợi bảo hiểm riêng biệt của hai đơn vị bảo hiểm, áp dụng theo điều kiện của từng đơn vị.',
          'Quyền lợi áp dụng theo quy tắc Bảo hiểm Sức khỏe toàn diện của Bảo Minh.'),
          '<p>Bảo hiểm MIC và Bảo Minh. Giấy chứng nhận đối tác',
          '<p>Công ty Bảo Minh Bến Nghé (Tổng Công ty Cổ phần Bảo Minh). Sau khi kích hoạt, bạn xem và tải giấy chứng nhận bảo hiểm (PDF hoặc Word) tại Tài khoản → Bảo hiểm của tôi. Giấy chứng nhận đối tác')
        WHERE title = 'Mua gạo tặng bảo hiểm: hướng dẫn nhận quyền lợi MIC và Bảo Minh';`,
  },
  {
    id: 73,
    // v73 — Quy cách bán (chủ dự án chốt 21/12/2026): chỉ GẠO TÍM THAN có túi 2kg, mọi loại gạo khác chỉ túi 5kg.
    //  - TẮT (không xoá) các sản phẩm 2kg còn lại — bật lại được trong Admin → Sản phẩm nếu sau này có hàng.
    //  - Bài viết: bỏ link "túi 2kg" trỏ tới các sản phẩm vừa tắt; câu "Mỗi túi từ 2kg" → "Mỗi túi".
    //  - Banner trang chủ còn câu "Túi 1kg, 2kg, 5kg, 10kg, 25kg"; xoá cache trang chủ / danh mục để hiện ngay.
    sql: `UPDATE products SET active = 0 WHERE weight_kg = 2 AND id <> 'gao-tim-than-2kg' AND slug <> 'gao-tim-than-2kg';
      UPDATE posts SET body = REPLACE(REPLACE(
          regexp_replace(body, '(, | và | hoặc )<a href="/san-pham/ut-hanh-[a-z0-9-]+-2kg">túi 2kg</a>', '', 'g'),
          'Mỗi túi từ 2kg đều kèm', 'Mỗi túi đều kèm'),
          'Mỗi túi từ 2kg được tặng', 'Mỗi túi được tặng')
        WHERE body ~ '/san-pham/ut-hanh-[a-z0-9-]+-2kg';
      UPDATE banners SET sub = REPLACE(sub,
        'Túi 1kg, 2kg, 5kg, 10kg, 25kg — chọn đúng lượng dùng cho gia đình.',
        'Gạo đóng túi 5kg, riêng gạo tím than túi 2kg — vừa lượng dùng cho gia đình.')
        WHERE sub LIKE '%Túi 1kg, 2kg, 5kg, 10kg, 25kg%';
      DELETE FROM _kv WHERE key IN ('cache:home', 'cache:categories');`,
  },
  {
    id: 74,
    // v74 — Đăng ký bảo hiểm khi mua hàng (21/12/2026): khách điền người được bảo hiểm ngay ở trang thanh toán, đủ các ô
    //  của Giấy chứng nhận Bảo Minh. Thêm giới tính / SĐT / email RIÊNG của người được bảo hiểm (trước lấy của người mua).
    //  Admin: 3 phân hệ "Chương trình bảo hiểm", "QR & suất bảo hiểm", "Phí bảo hiểm" gộp thành "Đăng ký bảo hiểm"
    //  (bao-hiem) — chép quyền cũ (mức cao nhất) sang phân hệ mới, kể cả vai trò tự tạo.
    sql: `ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS beneficiary_gender TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS beneficiary_phone TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS beneficiary_email TEXT;
      CREATE INDEX IF NOT EXISTS idx_policies_order_id ON insurance_policies (order_id);
      INSERT INTO role_permissions (role_key, module_key, level)
        SELECT role_key, 'bao-hiem', MAX(level) FROM role_permissions
        WHERE module_key IN ('chuong-trinh', 'qr', 'phi-bao-hiem') GROUP BY role_key
      ON CONFLICT DO NOTHING;
      UPDATE admin_notifications SET module = 'bao-hiem', link = '/admin/bao-hiem' WHERE module IN ('qr', 'chuong-trinh', 'phi-bao-hiem');`,
  },
  {
    id: 75,
    // v75 — Kích hoạt từ QR bao bì phải có bằng chứng mua (22/12/2026): bao bì dùng chung một mã QR nên hệ thống không
    //  biết túi nào đã dùng. Khách chụp ảnh túi gạo / hoá đơn + ghi nơi mua; suất ở trạng thái 'issued' (chờ duyệt) đến khi
    //  admin duyệt. proof_sha256 để phát hiện cùng một ảnh dùng cho nhiều suất. Chỉ mục duy nhất mở rộng sang suất chờ duyệt:
    //  mỗi CCCD tối đa 1 suất bao bì đang chờ duyệt HOẶC đang hiệu lực.
    sql: `ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS proof_key TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS proof_sha256 TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS purchase_place TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS review_note TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS reviewed_at INTEGER;
      CREATE INDEX IF NOT EXISTS idx_policies_proof ON insurance_policies (proof_sha256);
      DROP INDEX IF EXISTS idx_policies_pkg_active;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_policies_pkg_open ON insurance_policies (id_hash)
        WHERE source = 'packaging' AND status IN ('issued', 'activated');`,
  },
  {
    id: 76,
    // v76 — Đăng ký bảo hiểm theo "Bản yêu cầu bảo hiểm" của Bảo Minh (22/12/2026):
    //  - application: JSON đầy đủ của bản yêu cầu (Bên mua bảo hiểm, NĐBH, người thụ hưởng, seri đọc từ ảnh…).
    //  - serial: số seri in trên bao bì (chuẩn hoá A-Z0-9) — mỗi seri chỉ đăng ký 1 lần (suất đã huỷ không tính).
    //  - phone_verified_at: lúc khách xác nhận OTP gửi về số điện thoại của Bên mua bảo hiểm.
    //  - insurance_otps: mã OTP (chỉ lưu băm) + băm nội dung bản yêu cầu khách đã xem trước.
    //  - Bỏ giới hạn mỗi CCCD 1 suất bao bì đang mở: một khách mua nhiều túi thì đăng ký nhiều suất.
    sql: `ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS application TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS serial TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS phone_verified_at INTEGER;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_policies_serial ON insurance_policies (serial)
        WHERE serial IS NOT NULL AND status <> 'cancelled';
      DROP INDEX IF EXISTS idx_policies_pkg_open;
      CREATE TABLE IF NOT EXISTS insurance_otps (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        phone TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        payload_hash TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        used_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_insurance_otps_user ON insurance_otps (user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_insurance_otps_phone ON insurance_otps (phone, created_at DESC);`,
  },
  {
    id: 77,
    // v77 — Phân hệ "Tích hợp API" (/admin/tich-hop): khoá API + model AI đọc ảnh CCCD / số seri (app_settings 'ai',
    //  khoá mã hoá). Quản trị: sửa; Ban quản lý: chỉ xem (khoá luôn hiển thị dạng che).
    sql: `${newModuleSeedSql('tich-hop')}`,
  },
  {
    id: 78,
    // v78 — Mã OTP đăng ký bảo hiểm gửi được qua EMAIL (Gmail) khi chưa có brandname SMS: lưu kênh + nơi nhận mã.
    sql: `ALTER TABLE insurance_otps ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'sms';
      ALTER TABLE insurance_otps ADD COLUMN IF NOT EXISTS sent_to TEXT;
      CREATE INDEX IF NOT EXISTS idx_insurance_otps_sent_to ON insurance_otps (sent_to, created_at DESC);`,
  },
  {
    id: 79,
    // v79 — Yêu cầu xuất hoá đơn GTGT theo đơn: người mua trên hoá đơn + số thuế chụp lại lúc yêu cầu.
    //  goods_rate / ship_rate NULL = không phải kê khai, tính nộp thuế (bán gạo cho doanh nghiệp, hợp tác xã).
    sql: `CREATE TABLE IF NOT EXISTS order_invoices (
        order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
        order_code TEXT NOT NULL,
        buyer_type TEXT NOT NULL CHECK (buyer_type IN ('individual', 'household', 'company')),
        buyer_name TEXT NOT NULL,
        tax_code TEXT,
        address TEXT NOT NULL,
        email TEXT NOT NULL,
        goods_gross INTEGER NOT NULL,
        goods_rate INTEGER,
        goods_net INTEGER NOT NULL,
        ship_gross INTEGER NOT NULL,
        ship_rate INTEGER,
        ship_net INTEGER NOT NULL,
        vat INTEGER NOT NULL,
        total INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'issued')),
        invoice_no TEXT,
        lookup_url TEXT,
        issued_at INTEGER,
        issued_by TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_order_invoices_status ON order_invoices (status, created_at DESC);`,
  },
  {
    id: 80,
    // v80 — (25/12/2026) Gạo tím than: mỗi túi 2kg = 1 suất; các loại gạo khác: cứ đủ min_order_kg (10kg) = 1 suất.
    //  Khách chọn 1 trong 2 bảo hiểm khi đăng ký: Bảo Minh hoặc MIC An Tâm (insurance_policies.insurer; NULL = chưa chọn).
    //  Đăng ký từ bao bì túi 5kg cần 2 số seri → serial2 + ảnh thứ hai. Sửa câu chữ quy tắc cũ ở chương trình, banner, bài viết.
    sql: `ALTER TABLE insurance_programs ADD COLUMN IF NOT EXISTS min_order_kg REAL NOT NULL DEFAULT 0;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS insurer TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS rice_type TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS serial2 TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS proof_key2 TEXT;
      ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS proof_sha256_2 TEXT;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_policies_serial2 ON insurance_policies (serial2)
        WHERE serial2 IS NOT NULL AND status <> 'cancelled';
      UPDATE insurance_policies SET insurer = 'baominh' WHERE insurer IS NULL AND beneficiary_id IS NOT NULL AND beneficiary_id <> '';
      UPDATE insurance_programs SET min_order_kg = 10,
        terms = 'Gạo tím than: mỗi túi 2kg được tặng 01 suất bảo hiểm. Các loại gạo Việt Cam khác: cứ mua đủ 10kg (2 túi 5kg, trộn loại được) được tặng 01 suất bảo hiểm. Thời hạn 01 tháng. Mỗi suất dành cho một người, khi đăng ký khách chọn 01 trong 02 bảo hiểm. Bảo hiểm Sức khỏe toàn diện Bảo Minh, tổng quyền lợi đến 80.000.000 đồng: (A) tử vong do ốm đau, bệnh tật, thai sản 20.000.000 đồng; (B) tử vong, thương tật thân thể do tai nạn 50.000.000 đồng; (C) nằm viện, phẫu thuật do ốm đau, bệnh tật, thai sản 10.000.000 đồng. Hoặc Bảo hiểm MIC An Tâm: tử vong, thương tật toàn bộ vĩnh viễn do tai nạn 30.000.000 đồng; thương tật bộ phận vĩnh viễn do tai nạn trả theo tỷ lệ thương tật; thương tật toàn bộ vĩnh viễn không do tai nạn 30.000.000 đồng.'
        WHERE id = 'prog-vietcam-pa30';
      UPDATE insurance_programs SET benefit_mode = 'choose',
        benefits = (benefits::jsonb || '[{"icon":"shield-plus","title":"MIC AN TÂM","amount":30000000,"note":"Bảo hiểm tai nạn, thương tật","logo":"/images/doi-tac/mic.png"}]'::jsonb)::text
        WHERE id = 'prog-vietcam-pa30' AND benefits IS NOT NULL AND benefits LIKE '[%' AND benefits ILIKE '%BẢO MINH%' AND benefits NOT ILIKE '%MIC AN TÂM%';
      UPDATE banners SET title = 'Mua từ 10kg gạo — tặng bảo hiểm 1 tháng',
        sub = 'Mua đủ 10kg gạo Việt Cam (riêng gạo tím than chỉ cần 1 túi 2kg) được tặng 01 suất bảo hiểm trong 01 tháng.'
        WHERE id = 'hero-3' AND title = 'Mua túi gạo 2kg, 5kg — tặng bảo hiểm 1 tháng';
      ${insuranceRuleTextSql()}`,
  },
  {
    id: 81,
    // v81 — (25/12/2026) Tạm ẩn MIC An Tâm (chờ MIC xác nhận; bật lại: src/lib/insurance-rule.js MIC_ENABLED + thêm lại gói).
    //  Thời hạn bảo hiểm của suất theo đơn tính từ khi khách đăng ký xong và đơn đã xác nhận: suất đang chạy ngày mà
    //  chưa đăng ký ai → đưa về 'issued', chưa tính ngày.
    sql: `UPDATE insurance_programs SET benefit_mode = 'all',
        benefits = (SELECT jsonb_agg(b ORDER BY n) FROM jsonb_array_elements(benefits::jsonb) WITH ORDINALITY AS t(b, n) WHERE b->>'title' NOT ILIKE '%MIC%')::text
        WHERE id = 'prog-vietcam-pa30' AND benefits LIKE '[%' AND benefits ILIKE '%MIC AN TÂM%' AND benefits ILIKE '%BẢO MINH%';
      UPDATE insurance_programs SET terms = REPLACE(REPLACE(regexp_replace(terms, ' Hoặc Bảo hiểm MIC An Tâm:.*$', ''),
          ', khi đăng ký khách chọn 01 trong 02 bảo hiểm', ''),
          'Thời hạn 01 tháng.', 'Thời hạn 01 tháng, tính từ khi khách đăng ký xong và đơn hàng đã được xác nhận.')
        WHERE id = 'prog-vietcam-pa30';
      UPDATE insurance_policies SET status = 'issued', activated_at = NULL, expires_at = NULL
        WHERE source = 'order' AND status = 'activated' AND (beneficiary_id IS NULL OR beneficiary_id = '');
      UPDATE posts SET body = REPLACE(REPLACE(body,
          'Bảo hiểm có hiệu lực khi Việt Cam xác nhận đơn; sau đó bạn bổ sung CCCD của người được bảo hiểm ngay trên trang đơn hàng.',
          'Bạn đăng ký người được bảo hiểm ngay trên trang đơn hàng; bảo hiểm có thời hạn 01 tháng, tính từ khi đăng ký xong và đơn đã được xác nhận.'),
          'các suất bảo hiểm có hiệu lực, thời hạn tính từ lúc xác nhận.',
          'các suất đã đăng ký có hiệu lực. Đăng ký sau khi đơn đã xác nhận thì thời hạn 01 tháng tính từ lúc bạn đăng ký xong.')
        WHERE slug IN ('huong-dan-mua-gao-viet-cam-online', 'huong-dan-nhan-bao-hiem-khi-mua-gao-viet-cam');
      DELETE FROM _kv WHERE key IN ('cache:home', 'cache:categories');`,
  },
  {
    id: 82,
    // v82 — (30/12/2026) Banner trang chủ: thời gian giao toàn quốc theo Chính sách về giá (2–4 ngày). Chỉ thay đúng câu cũ.
    sql: `UPDATE banners SET sub = REPLACE(sub, 'giao 1–3 ngày toàn quốc', 'giao 2–4 ngày toàn quốc')
        WHERE sub LIKE '%giao 1–3 ngày toàn quốc%';
      DELETE FROM _kv WHERE key IN ('cache:home', 'cache:categories');`,
  },
  {
    id: 83,
    // v83 — (31/12/2026) Trung tâm quản lý hồ sơ tài sản & đầu tư (nội bộ, /admin/ho-so-tai-san).
    //  - asset_records: mục trong 4 thư mục (thửa đất, lô hàng, hạng mục dự án); asset_history: mốc giá trị / số lượng / tiến độ.
    //  - asset_files: PDF / ảnh trong kho RIÊNG TƯ; asset_chunks: phần đang tải; asset_dossiers: bộ hồ sơ đã xuất cho ngân hàng.
    //  - Quyền: chỉ super_admin (xem SUPER_ONLY_MODULES).
    sql: `CREATE TABLE IF NOT EXISTS asset_records (
        id TEXT PRIMARY KEY,
        folder TEXT NOT NULL,
        title TEXT NOT NULL,
        status TEXT NOT NULL,
        location TEXT, owner TEXT, note TEXT,
        unit TEXT,
        value BIGINT CHECK (value >= 0),
        quantity NUMERIC(16,3) CHECK (quantity >= 0),
        spent BIGINT CHECK (spent >= 0),
        progress INTEGER CHECK (progress BETWEEN 0 AND 100),
        valued_on TEXT, start_on TEXT, due_on TEXT,
        details TEXT NOT NULL DEFAULT '{}',
        version INTEGER NOT NULL DEFAULT 1,
        created_by TEXT, updated_by TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS asset_history (
        id TEXT PRIMARY KEY,
        record_id TEXT NOT NULL REFERENCES asset_records(id),
        value BIGINT, quantity NUMERIC(16,3), unit TEXT, spent BIGINT, progress INTEGER,
        status TEXT NOT NULL, note TEXT, created_by TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_asset_history_record ON asset_history(record_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS asset_files (
        id TEXT PRIMARY KEY,
        folder TEXT NOT NULL,
        record_id TEXT REFERENCES asset_records(id),
        doc_type TEXT NOT NULL,
        name TEXT NOT NULL,
        content_type TEXT NOT NULL,
        size INTEGER NOT NULL CHECK (size > 0),
        status TEXT NOT NULL CHECK (status IN ('uploading', 'ready', 'removed')),
        storage_key TEXT, sha256 TEXT, uploaded_by TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_asset_files_record ON asset_files(record_id);
      CREATE TABLE IF NOT EXISTS asset_chunks (
        file_id TEXT NOT NULL REFERENCES asset_files(id) ON DELETE CASCADE,
        idx INTEGER NOT NULL,
        data BYTEA NOT NULL,
        PRIMARY KEY (file_id, idx)
      );
      CREATE TABLE IF NOT EXISTS asset_dossiers (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        bank TEXT NOT NULL,
        content TEXT NOT NULL,
        created_by TEXT,
        created_at INTEGER NOT NULL
      );
      ${newModuleSeedSql('ho-so-tai-san')}`,
  },
  {
    id: 84,
    // v84 — (31/12/2026) Gỡ Hợp tác xã Nông nghiệp Xanh Việt Nam khỏi bài viết (trang Chứng nhận gỡ trong code). Chỉ thay đúng câu cũ.
    sql: removeCoopTextSql(),
  },
  {
    id: 85,
    // v85 — (31/12/2026) Website Việt Cam Đầu Tư: dự án, đối tác công khai và thông tin nhà đầu tư để lại.
    // Tách hẳn asset_records (hồ sơ nội bộ). Hai dự án trong kho nội bộ chỉ tạo BẢN NHÁP có tên, chờ nhập nội dung rồi mới đăng.
    // Mục đã đăng sẵn chỉ dùng thông tin đang công khai ở /gioi-thieu và /chung-nhan.
    sql: investSql(),
  },
  {
    id: 86,
    // v86 — (31/12/2026) Website đầu tư: giấy tờ công khai (lấy từ trang /chung-nhan của web gạo) + nội dung trang chủ sửa được.
    // Ba phiếu CASE-SMQ ghi tên Hợp tác xã Nông nghiệp Xanh Việt Nam (đã gỡ ở v84) → để bản nháp, người quản trị quyết định.
    sql: investDocsSql(),
  },
  {
    id: 87,
    // v87 — (31/12/2026) Website đầu tư: tin tức. Ba bài đầu chỉ tóm tắt giấy tờ đã công khai ở v86, không thêm thông tin mới.
    sql: investNewsSql(),
  },
  {
    id: 88,
    // v88 — (31/12/2026) Web gạo chỉ dùng vtvvietcam.vn; vietcam360.vn thành website đầu tư. Đổi tên miền ghi trong bài viết và mô tả sản phẩm.
    sql: `UPDATE posts SET title = replace(title, 'vietcam360.vn', 'vtvvietcam.vn'), body = replace(body, 'vietcam360.vn', 'vtvvietcam.vn'), meta_description = replace(meta_description, 'vietcam360.vn', 'vtvvietcam.vn')
        WHERE title LIKE '%vietcam360.vn%' OR body LIKE '%vietcam360.vn%' OR meta_description LIKE '%vietcam360.vn%';
      UPDATE products SET description = replace(description, 'vietcam360.vn', 'vtvvietcam.vn') WHERE description LIKE '%vietcam360.vn%';`,
  },
  {
    id: 89,
    // v89 — (31/12/2026) Bỏ tên gọi "Việt Cam 360 / VietCam 360" khỏi bài viết. Chỉ thay đúng câu cũ, bài đã sửa tay thì giữ nguyên.
    sql: removeName360Sql(),
  },
  {
    id: 90,
    // v90 — (02/01/2027) Khách tự huỷ đơn chờ xác nhận: lưu thời điểm + người huỷ ('customer' hoặc email nhân viên).
    sql: `ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancelled_at INTEGER;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancelled_by TEXT;`,
  },
  {
    id: 91,
    // v91 — (02/01/2027) Khách yêu cầu huỷ đơn đã thanh toán và hoàn tiền (lib/refunds.js). Mỗi đơn tối đa một yêu cầu đang mở.
    sql: `CREATE TABLE IF NOT EXISTS refund_requests (
        id TEXT PRIMARY KEY, order_id TEXT NOT NULL, order_code TEXT NOT NULL, user_id TEXT NOT NULL, amount INTEGER NOT NULL,
        reason TEXT NOT NULL, note TEXT, bank_code TEXT NOT NULL, bank_bin TEXT NOT NULL, bank_name TEXT NOT NULL,
        account_number TEXT NOT NULL, account_holder TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','refunded','withdrawn')),
        decided_at INTEGER, decided_by TEXT, decision_note TEXT, refunded_at INTEGER, refunded_by TEXT, refund_ref TEXT,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_refund_open ON refund_requests (order_id) WHERE status IN ('pending','approved');
      CREATE INDEX IF NOT EXISTS idx_refund_order ON refund_requests (order_id, created_at DESC);`,
  },
];

function removeName360Sql() {
  const swaps = [
    ['title', ' (VietCam 360)', ''],
    ['meta_title', ' (VietCam 360)', ''],
    ['meta_description', ' (VietCam 360)', ''],
    ['excerpt', 'Gạo Việt Cam, Việt Cam hay VietCam 360 đều là một thương hiệu.', 'Gạo Việt Cam, Việt Cam hay VietCam đều là một thương hiệu.'],
    ['body', '<strong>VietCam 360</strong>', '<strong>VietCam</strong>'],
    ['body', '<h2>Việt Cam, VietCam, Việt Cam 360: có phải là một?</h2>', '<h2>Việt Cam và VietCam có phải là một?</h2>'],
    ['body', '“VietCam” là cách viết không dấu, còn <strong>Việt Cam 360</strong> là tên của hệ sinh thái mà công ty xây dựng, với thông điệp', '“VietCam” là cách viết không dấu. Công ty xây dựng hệ sinh thái gạo với thông điệp'],
    ['body', '“Việt Cam 360 – Kết nối', '“Việt Cam – Kết nối'],
    ['tags', '["việt cam 360",', '["việt cam",'],
    ['tags', ',"vietcam 360"]', ']'],
  ];
  return swaps.map(([col, from, to]) => `UPDATE posts SET ${col} = replace(${col}, ${sqlText(from)}, ${sqlText(to)}) WHERE position(${sqlText(from)} in ${col}) > 0;`).join('\n');
}

function investNewsSql() {
  const now = 'CAST(EXTRACT(EPOCH FROM now()) AS INTEGER)';
  const posts = [
    ['bao-minh-ben-nghe-doi-tac-chien-luoc', 'Bảo Minh Bến Nghé xác nhận Việt Cam là đối tác chiến lược', 'Hai bên hợp tác triển khai các sản phẩm bảo hiểm của Bảo Minh Bến Nghé, theo giấy chứng nhận ngày 30/11/2026.',
      'Ngày 30/11/2026, Công ty Bảo Minh Bến Nghé, thuộc Tổng Công ty Cổ phần Bảo Minh, cấp giấy chứng nhận Việt Cam là đối tác chiến lược.\n## Nội dung hợp tác\nHai bên cùng triển khai các sản phẩm bảo hiểm của Bảo Minh Bến Nghé. Danh sách sản phẩm nằm trong Phụ lục 1 kèm theo giấy chứng nhận, theo Hợp đồng hợp tác số 03/2026/HĐHT/BMBNg-VietCam.\n## Xem giấy chứng nhận\nBản scan đủ 4 trang được đăng ở mục Giấy tờ của website này.', '/images/dau-tu/tphcm.jpg'],
    ['mitsubishi-truong-chinh-doi-tac-chien-luoc', 'Mitsubishi Ô tô Trường Chinh xác nhận hợp tác chiến lược với Việt Cam', 'Công ty Cổ phần Ô tô Trường Chinh xác nhận Việt Cam là đối tác chiến lược, cùng triển khai các sản phẩm ô tô.',
      'Ngày 04/12/2026, Công ty Cổ phần Ô tô Trường Chinh cấp giấy xác nhận Việt Cam là đối tác chiến lược.\nTheo giấy xác nhận, hai bên hợp tác triển khai các sản phẩm ô tô cùng Mitsubishi Ô tô Trường Chinh.\nBản scan giấy xác nhận được đăng ở mục Giấy tờ của website này.', '/images/chung-nhan/oto-1.jpg'],
    ['ket-qua-thu-nghiem-gao-st25-tai-eurofins', 'Kết quả thử nghiệm hai mẫu gạo ST25 tại Eurofins Sắc Ký Hải Đăng', 'Hai mẫu gạo ST25 Lúa Tôm và ST25 Dak Lak không phát hiện cadimi, chì, aflatoxin và ochratoxin A.',
      'Eurofins Sắc Ký Hải Đăng trả kết quả thử nghiệm sơ bộ ngày 15/01/2026 cho hai mẫu gạo ST25.\n## Gạo ST25 Lúa Tôm\n- Không phát hiện cadimi, chì, aflatoxin, ochratoxin A và côn trùng.\n- Arsen 0,06 mg/kg.\n- Azoxystrobin và imidacloprid ở mức vết, dưới 0,01 mg/kg.\n## Gạo ST25 Dak Lak\n- Không phát hiện cadimi, chì, aflatoxin, ochratoxin A và côn trùng.\n- Arsen 0,14 mg/kg.\n- Pirimiphos-methyl, isoprothiolane và tricyclazole ở mức vết, dưới 0,01 mg/kg.\n## Lưu ý\nKết quả chỉ áp dụng cho mẫu đã gửi thử nghiệm. Bản scan đầy đủ được đăng ở mục Giấy tờ.', '/images/dau-tu/hat-gao.jpg'],
  ];
  return `CREATE TABLE IF NOT EXISTS invest_news (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        summary TEXT, body TEXT, cover TEXT,
        posted_on TEXT NOT NULL,
        published INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      ${posts.map(([slug, title, summary, body, cover], i) => `INSERT INTO invest_news (id, slug, title, summary, body, cover, posted_on, published, sort_order, created_at, updated_at)
        VALUES (${[slug, slug, title, summary, body, cover, '2026-12-31'].map(sqlText).join(', ')}, 1, ${i + 1}, ${now}, ${now}) ON CONFLICT DO NOTHING;`).join('\n      ')}`;
}

function investDocsSql() {
  const now = 'CAST(EXTRACT(EPOCH FROM now()) AS INTEGER)';
  const groups = { 'giay-phep': 'license', 'doi-tac': 'partner', 'nha-may-san-xuat': 'license', 'kiem-nghiem-ut-hanh': 'quality', 'kiem-nghiem': 'quality' };
  const partnerOf = { 'bao-minh-ben-nghe': 'bao-minh-ben-nghe', 'mitsubishi-truong-chinh': 'mitsubishi-truong-chinh', 'ut-hanh-attp': 'cong-thanh-ut-hanh' };
  const all = INFO_PAGES['chung-nhan'].groups;
  const rows = Object.keys(groups).flatMap((id) => {
    const group = all.find((g) => g.id === id);
    return (group ? group.docs : []).map((d) => [
      d.id, d.title, d.kind, groups[id], d.issuer, d.date, d.summary, JSON.stringify(d.pages.map((p) => certImage(p))), partnerOf[d.id] || '', groups[id] === 'partner' ? '' : id === 'giay-phep' ? '' : 'chuoi-lua-gao-viet-cam', id === 'kiem-nghiem' ? 0 : 1,
    ]);
  });
  return `CREATE TABLE IF NOT EXISTS invest_docs (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        kind TEXT, category TEXT NOT NULL, issuer TEXT, issued_on TEXT, summary TEXT,
        pages TEXT NOT NULL DEFAULT '[]',
        partner_id TEXT, project_id TEXT,
        published INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS invest_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_by TEXT, updated_at INTEGER NOT NULL);
      ${rows.map((r, i) => `INSERT INTO invest_docs (id, title, kind, category, issuer, issued_on, summary, pages, partner_id, project_id, published, sort_order, created_at, updated_at)
        VALUES (${r.slice(0, 10).map(sqlText).join(', ')}, ${r[10]}, ${i + 1}, ${now}, ${now}) ON CONFLICT DO NOTHING;`).join('\n      ')}
      UPDATE invest_partners SET link = '' WHERE link = 'https://www.vietcam360.vn/chung-nhan';`;
}

function investSql() {
  const now = 'CAST(EXTRACT(EPOCH FROM now()) AS INTEGER)';
  const project = (id, order, v) => `INSERT INTO invest_projects (id, slug, title, category, phase, location, summary, body, cover, gallery, facts, milestones, calling, published, sort_order, created_at, updated_at)
      VALUES (${[id, id, v.title, v.category, v.phase, v.location || '', v.summary || '', v.body || '', v.cover || '', '[]', JSON.stringify(v.facts || []), '[]'].map(sqlText).join(', ')}, 0, ${v.published ? 1 : 0}, ${order}, ${now}, ${now})
      ON CONFLICT DO NOTHING;`;
  const partner = (id, order, name, field, role, logo, link) => `INSERT INTO invest_partners (id, name, field, role, logo, link, published, sort_order, created_at, updated_at)
      VALUES (${[id, name, field, role, logo, link].map(sqlText).join(', ')}, 1, ${order}, ${now}, ${now}) ON CONFLICT DO NOTHING;`;
  return `CREATE TABLE IF NOT EXISTS invest_projects (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        phase TEXT NOT NULL,
        location TEXT, summary TEXT, body TEXT, cover TEXT,
        gallery TEXT NOT NULL DEFAULT '[]',
        facts TEXT NOT NULL DEFAULT '[]',
        milestones TEXT NOT NULL DEFAULT '[]',
        progress INTEGER CHECK (progress BETWEEN 0 AND 100),
        calling INTEGER NOT NULL DEFAULT 0,
        offer TEXT,
        published INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS invest_partners (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        field TEXT, role TEXT, logo TEXT, link TEXT,
        published INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS invest_leads (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        phone TEXT NOT NULL,
        email TEXT, company TEXT,
        investor_type TEXT NOT NULL,
        project_id TEXT, project_title TEXT,
        message TEXT,
        status TEXT NOT NULL DEFAULT 'new',
        note TEXT, updated_by TEXT,
        consent_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_invest_leads_created ON invest_leads(created_at DESC);
      ${project('khu-cong-nghiep-long-phung', 1, { title: 'Khu công nghiệp Long Phụng', category: 'industrial', phase: 'planning' })}
      ${project('nha-may-che-bien', 2, { title: 'Nhà máy chế biến', category: 'factory', phase: 'planning' })}
      ${project('chuoi-lua-gao-viet-cam', 3, {
        title: 'Chuỗi sản xuất và kinh doanh lúa gạo Việt Cam', category: 'agri', phase: 'operating', published: true, cover: '/images/hero-2.jpg',
        location: 'Nhà máy tại phường Khánh Hậu, tỉnh Tây Ninh',
        summary: 'Việt Cam hợp tác cùng Công Thành Út Hạnh từ vùng nguyên liệu, thu mua, chế biến, đóng gói đến tiêu thụ trong nước và xuất khẩu.',
        body: '## Mô hình hợp tác\nViệt Cam tổ chức vùng nguyên liệu, thu mua lúa theo kế hoạch, phát triển thương hiệu và hệ thống phân phối.\nCông Thành Út Hạnh tiếp nhận, sấy, xay xát, chế biến, đóng gói và bảo quản gạo tại nhà máy.\n## Sản phẩm\nGạo ST25, gạo thơm, gạo lứt, gạo nếp và các dòng gạo theo nhu cầu của gia đình, đại lý, siêu thị và doanh nghiệp.',
        facts: [
          { label: 'Đơn vị sản xuất', value: 'Công ty TNHH MTV Công Thành Út Hạnh' },
          { label: 'Thị trường', value: 'Trong nước và xuất khẩu' },
          { label: 'An toàn thực phẩm', value: 'Giấy chứng nhận số 76/2025/NNPTNT-LAN, hiệu lực đến 19/05/2028' },
        ],
      })}
      ${partner('cong-thanh-ut-hanh', 1, 'Công Thành Út Hạnh', 'Sản xuất lúa gạo', 'Đối tác sản xuất: sấy, xay xát, chế biến và đóng gói gạo Việt Cam.', '', 'https://congthanhuthanh.com/')}
      ${partner('bao-minh-ben-nghe', 2, 'Bảo Minh Bến Nghé', 'Bảo hiểm', 'Đối tác chiến lược, hợp tác triển khai các sản phẩm bảo hiểm.', '/images/doi-tac/bao-minh.svg', 'https://www.vietcam360.vn/chung-nhan')}
      ${partner('mitsubishi-truong-chinh', 3, 'Mitsubishi Ô tô Trường Chinh', 'Ô tô', 'Đối tác chiến lược, hợp tác triển khai các sản phẩm ô tô.', '', 'https://www.vietcam360.vn/chung-nhan')}
      ${newModuleSeedSql('dau-tu')}`;
}

function removeCoopTextSql() {
  return [
    ['Các mẫu do Hợp tác xã Nông nghiệp Xanh Việt Nam (phường Ngã Năm, thành phố Cần Thơ) gửi, đựng trong túi nhựa kín, ép chân không.', 'Các mẫu được đựng trong túi nhựa kín, ép chân không.'],
    ['giấy chứng nhận an toàn thực phẩm của nhà máy đóng gói Công Thành Út Hạnh và giấy chứng nhận của hợp tác xã trồng lúa.', 'giấy chứng nhận an toàn thực phẩm của nhà máy đóng gói Công Thành Út Hạnh.'],
    ['giấy chứng nhận đối tác bảo hiểm, giấy tờ hợp tác xã trồng lúa và phiếu kết quả', 'giấy chứng nhận đối tác bảo hiểm và phiếu kết quả'],
    ['<li><strong>Vùng trồng:</strong> các mẫu gạo kiểm nghiệm do <strong>Hợp tác xã Nông nghiệp Xanh Việt Nam</strong> (phường Ngã Năm, thành phố Cần Thơ) gửi; ngành nghề chính của hợp tác xã là trồng lúa.</li>', ''],
    ['<li>Giấy chứng nhận đăng ký của hợp tác xã trồng lúa.</li>', ''],
  ].map(([from, to]) => `UPDATE posts SET body = REPLACE(body, ${sqlText(from)}, ${sqlText(to)}) WHERE POSITION(${sqlText(from)} IN body) > 0;`).join('\n')
    + " DELETE FROM _kv WHERE key IN ('cache:home', 'cache:categories');";
}

/** v80: thay câu "mỗi túi 2kg / 5kg = 1 suất" trong bài viết bằng quy tắc 10kg — chỉ thay đúng câu cũ, phần khác giữ nguyên. */
function insuranceRuleTextSql() {
  const pairs = [
    ['khi mua 01 túi gạo Việt Cam 2kg hoặc 5kg, khách hàng được hưởng', 'khi mua từ 10kg gạo Việt Cam (2 túi 5kg; riêng gạo tím than chỉ cần 01 túi 2kg), khách hàng được hưởng'],
    ['Đơn có túi gạo Việt Cam 2kg hoặc 5kg được tặng suất bảo hiểm', 'Đơn từ 10kg gạo Việt Cam (2 túi 5kg; riêng gạo tím than chỉ cần 01 túi 2kg) được tặng suất bảo hiểm'],
    ['Túi 5kg thuộc chương trình <a href="/bao-hiem">mua gạo tặng bảo hiểm</a>', 'Mua từ 10kg (2 túi 5kg) được tham gia chương trình <a href="/bao-hiem">mua gạo tặng bảo hiểm</a>'],
    ['Khách mua túi gạo Việt Cam 2kg hoặc 5kg được nhận', 'Khách mua từ 10kg gạo Việt Cam (2 túi 5kg; riêng gạo tím than chỉ cần 01 túi 2kg) được nhận'],
    ['Mỗi túi gạo tương ứng một suất.', 'Cứ đủ 10kg tương ứng một suất; riêng gạo tím than mỗi túi 2kg là một suất.'],
    ['Mỗi túi đều kèm quyền lợi bảo hiểm, xem', 'Mua từ 10kg (2 túi 5kg) được tặng quyền lợi bảo hiểm, xem'],
    ['Mỗi túi gạo Việt Cam đủ điều kiện kèm 01 suất Bảo hiểm', 'Mua từ 10kg gạo Việt Cam (riêng gạo tím than: mỗi túi 2kg) được tặng 01 suất Bảo hiểm'],
    ['mỗi túi gạo đủ điều kiện được kèm <strong>01 suất', 'cứ đủ 10kg (2 túi 5kg; riêng gạo tím than là mỗi túi 2kg) bạn được tặng <strong>01 suất'],
    ['Mỗi túi = 01 suất bảo hiểm.</li>', 'Cứ đủ 10kg (2 túi 5kg) = 01 suất bảo hiểm; riêng gạo tím than mỗi túi 2kg = 01 suất.</li>'],
    ['<h2>Cả hai cỡ túi đều có quyền lợi bảo hiểm</h2>', '<h2>Mua bao nhiêu thì được tặng bảo hiểm?</h2>'],
    ['<strong>mỗi túi gạo Việt Cam từ 2kg</strong> được tặng 01 suất bảo hiểm Bảo Minh', '<strong>mỗi túi gạo tím than 2kg, hoặc cứ đủ 10kg (2 túi 5kg) các loại gạo khác</strong>, được tặng 01 suất bảo hiểm Bảo Minh'],
    ['Mỗi túi gạo Việt Cam từ 2kg được tặng <strong>', 'Mua từ 10kg gạo Việt Cam (2 túi 5kg; riêng gạo tím than chỉ cần 01 túi 2kg) được tặng <strong>'],
    ['Mỗi túi được tặng 01 suất bảo hiểm Bảo Minh', 'Mua từ 10kg (2 túi 5kg) được tặng 01 suất bảo hiểm Bảo Minh'],
    ['mỗi túi gạo Việt Cam 2kg hoặc 5kg đủ điều kiện được hưởng', 'khách mua từ 10kg gạo Việt Cam (2 túi 5kg; riêng gạo tím than chỉ cần 01 túi 2kg) được hưởng'],
    ['Mỗi túi gạo Việt Cam đủ điều kiện (túi 5kg, riêng gạo tím than túi 2kg) được tặng', 'Mua từ 10kg gạo Việt Cam (2 túi 5kg; riêng gạo tím than chỉ cần 01 túi 2kg) được tặng'],
    ['mỗi túi tương ứng một suất <strong>', 'cứ đủ 10kg (riêng gạo tím than: mỗi túi 2kg) tương ứng một suất <strong>'],
    ['mỗi túi đủ điều kiện là một suất, mỗi suất là một người', 'cứ đủ 10kg (riêng gạo tím than: mỗi túi 2kg) là một suất, mỗi suất là một người'],
    ['Ví dụ: mua 3 túi 5kg, bạn có thể điền 1 suất cho mình và 2 suất cho bố mẹ.', 'Ví dụ: mua 4 túi 5kg (20kg) được 2 suất, bạn có thể đăng ký 1 suất cho mình và 1 suất cho mẹ.'],
    ['giúp Việt Cam xác nhận mỗi túi chỉ được dùng cho 01 suất bảo hiểm', 'giúp Việt Cam xác nhận mỗi túi chỉ được dùng để đăng ký 01 lần'],
    ['Khi giỏ hàng có túi gạo đủ điều kiện', 'Khi giỏ hàng đủ điều kiện (từ 10kg, hoặc có gạo tím than)'],
    ['Mỗi túi tương ứng một suất, mỗi suất là một người', 'Cứ đủ 10kg (riêng gạo tím than: mỗi túi 2kg) tương ứng một suất, mỗi suất là một người'],
    ['Cả hai loại đều đóng túi 5kg, mỗi túi được tặng 01 suất bảo hiểm Bảo Minh.', 'Cả hai loại đều đóng túi 5kg, mua từ 10kg (2 túi, trộn loại được) được tặng 01 suất bảo hiểm Bảo Minh.'],
    ['mỗi túi đủ điều kiện được tặng 01 suất bảo hiểm Bảo Minh.', 'mua từ 10kg (riêng gạo tím than: từ 01 túi 2kg) được tặng 01 suất bảo hiểm Bảo Minh.'],
    ['Mỗi túi gạo Việt Cam còn kèm <a href="/bao-hiem">', 'Mua từ 10kg gạo Việt Cam còn được tặng <a href="/bao-hiem">'],
    ['mỗi túi gạo Việt Cam kèm một suất <a', 'mua từ 10kg gạo Việt Cam được tặng một suất <a'],
    ['Mỗi túi gạo Việt Cam đủ điều kiện (túi 5kg, riêng gạo tím than là túi 2kg) được tặng', 'Mua từ 10kg gạo Việt Cam (2 túi 5kg; riêng gạo tím than chỉ cần 01 túi 2kg) được tặng'],
  ];
  return pairs.map(([from, to]) => {
    const f = sqlText(from);
    const t = sqlText(to);
    return `UPDATE posts SET excerpt = REPLACE(excerpt, ${f}, ${t}), body = REPLACE(body, ${f}, ${t})
        WHERE POSITION(${f} IN COALESCE(body, '')) > 0 OR POSITION(${f} IN COALESCE(excerpt, '')) > 0;`;
  }).join('\n      ') + "\n      DELETE FROM _kv WHERE key IN ('cache:home', 'cache:categories');";
}

/** Nạp quyền mặc định của MỘT phân hệ mới cho các vai trò hệ thống đã có (không đụng vai trò tự tạo). */
function newModuleSeedSql(moduleKey) {
  const rows = STAFF_ROLES
    .map((role) => [role, permissionsFor(role)[moduleKey]])
    .filter(([, level]) => level === 'r' || level === 'w')
    .map(([role, level]) => `SELECT ${sqlText(role)}, ${sqlText(moduleKey)}, ${sqlText(level)}`);
  if (!rows.length) return '';
  return `INSERT INTO role_permissions (role_key, module_key, level)
      SELECT x.* FROM (${rows.join(' UNION ALL ')}) AS x(role_key, module_key, level)
      WHERE EXISTS (SELECT 1 FROM roles r WHERE r.key = x.role_key)
      ON CONFLICT DO NOTHING;`;
}

function sqlText(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

function rbacSeedSql() {
  const roleRows = [...STAFF_ROLES, ...CUSTOMER_ROLES].map((key, index) => {
    const kind = STAFF_ROLES.includes(key) ? 'staff' : 'customer';
    return `(${sqlText(key)}, ${sqlText(ROLE_LABELS[key] || key)}, '${kind}', 1, ${index})`;
  });
  const permRows = [];
  for (const key of STAFF_ROLES) {
    const perms = permissionsFor(key);
    for (const module of MODULE_KEYS) {
      if (perms[module]) permRows.push(`(${sqlText(key)}, ${sqlText(module)}, '${perms[module]}')`);
    }
  }
  const allRoles = [...STAFF_ROLES, ...CUSTOMER_ROLES].map(sqlText).join(',');
  return `CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
      audience TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      last_used_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      revoked_at INTEGER,
      revoked_reason TEXT,
      ip TEXT,
      user_agent TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id, revoked_at);
    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES user_sessions(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_refresh_session ON refresh_tokens(session_id);
    ALTER TABLE app_users ADD COLUMN IF NOT EXISTS failed_logins INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE app_users ADD COLUMN IF NOT EXISTS locked_until INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE app_users ADD COLUMN IF NOT EXISTS last_login_at INTEGER;
    CREATE TABLE IF NOT EXISTS roles (
      key TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('staff', 'customer')),
      description TEXT,
      is_system INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 100,
      created_at INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS role_permissions (
      role_key TEXT NOT NULL REFERENCES roles(key) ON DELETE CASCADE,
      module_key TEXT NOT NULL,
      level TEXT NOT NULL CHECK (level IN ('r', 'w')),
      PRIMARY KEY (role_key, module_key)
    );
    CREATE TABLE IF NOT EXISTS user_roles (
      user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
      role_key TEXT NOT NULL REFERENCES roles(key) ON DELETE RESTRICT,
      granted_by TEXT,
      granted_at INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, role_key)
    );
    CREATE INDEX IF NOT EXISTS idx_user_roles_role ON user_roles(role_key);
    INSERT INTO roles (key, label, kind, is_system, sort_order) VALUES ${roleRows.join(', ')}
      ON CONFLICT (key) DO NOTHING;
    INSERT INTO role_permissions (role_key, module_key, level) VALUES ${permRows.join(', ')}
      ON CONFLICT (role_key, module_key) DO NOTHING;
    INSERT INTO user_roles (user_id, role_key, granted_at)
      SELECT id, 'customer', created_at FROM app_users ON CONFLICT DO NOTHING;
    INSERT INTO user_roles (user_id, role_key, granted_at)
      SELECT id, role, created_at FROM app_users WHERE role IN (${allRoles}) ON CONFLICT DO NOTHING;
    INSERT INTO user_roles (user_id, role_key, granted_at)
      SELECT id, 'super_admin', created_at FROM app_users WHERE role = 'admin' ON CONFLICT DO NOTHING;
    UPDATE app_users SET role = 'super_admin' WHERE role = 'admin';`;
}

export async function migrate(env) {
  // Share ONE in-flight promise so concurrent cold-start requests (e.g. /api/home and
  // /api/products fired together by the first page load) wait for the schema instead of
  // racing ahead against tables that do not exist yet.
  if (!_migratePromise) {
    _migratePromise = runMigrations(env).catch((error) => {
      _migratePromise = null;
      throw error;
    });
  }
  return _migratePromise;
}

async function runMigrations(env) {
  await env.DB.exec(
    'CREATE TABLE IF NOT EXISTS _nx_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)',
  );
  const { results } = await env.DB.prepare('SELECT version FROM _nx_migrations').all();
  const done = new Set((results || []).map((r) => Number(r.version)));
  let applied = false;

  const pending = [
    ...MIGRATIONS.map((sql, index) => ({ id: index + 1, sql })),
    ...EXTRA_MIGRATIONS,
  ];

  // Một số migration xoá cache trong _kv; trên database trống bảng này chưa có → tạo bảng hạ tầng trước.
  if (env._sql && pending.some((m) => !done.has(m.id))) await ensurePlatformTables(env._sql);

  for (const migration of pending) {
    if (done.has(migration.id)) continue;
    try {
      await env.DB.exec(migration.sql);
    } catch (e) {
      const msg = String((e && e.message) || '');
      if (!/already exists|duplicate column name|UNIQUE constraint failed/i.test(msg)) throw e;
    }
    await env.DB.prepare('INSERT INTO _nx_migrations (version, applied_at) VALUES (?,?) ON CONFLICT (version) DO NOTHING')
      .bind(migration.id, Math.floor(Date.now() / 1000))
      .run();
    applied = true;
  }

  // Supabase mở mọi bảng trong schema public qua REST API (khoá publishable là công khai).
  // Bật Row Level Security không kèm policy = chặn toàn bộ truy cập qua REST; server vẫn đọc/ghi
  // bình thường vì kết nối bằng role chủ bảng (bỏ qua RLS). Chạy mỗi lần khởi động: chỉ một câu,
  // và tự bao cả bảng do migration mới tạo ra.
  await env.DB.exec(`DO $$
    DECLARE t record;
    BEGIN
      FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
      END LOOP;
    END $$`);

  // Có migration vừa chạy (vd. đổi tint danh mục) → bỏ cache đọc để UI không phục vụ bản cũ.
  if (applied) {
    try {
      await env.KV.delete('cache:home');
      await env.KV.delete('cache:categories');
    } catch (_) { /* cache là best-effort */ }
  }
}
