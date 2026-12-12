// Kiểm thử nhanh toàn bộ API trên một DB thật (Postgres local hoặc Supabase staging).
//   npm run test:smoke                 → chạy với http://localhost:3333
//   BASE_URL=https://... npm run test:smoke
// Tạo dữ liệu mẫu có tiền tố "smoke-" rồi XOÁ ở cuối. KHÔNG chạy trên DB production thật.

import postgres from 'postgres';

const BASE = (process.env.BASE_URL || 'http://localhost:3333').replace(/\/+$/, '');
const sql = postgres(process.env.DATABASE_URL, { prepare: false, onnotice: () => {} });
const run = Date.now().toString(36);
const results = [];
let token = '';

async function call(label, method, path, body, { expect = [200, 201], auth = true, form } = {}) {
  const headers = {};
  if (auth && token) headers.Authorization = 'Bearer ' + token;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(BASE + '/api' + path, { method, headers, body: payload });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch (_) { data = text; }
  const ok = expect.includes(res.status);
  results.push({ ok, label, status: res.status, note: ok ? '' : String((data && data.error) || text).slice(0, 140) });
  return data;
}

function check(label, condition, note = '') {
  results.push({ ok: Boolean(condition), label, status: '-', note: condition ? '' : note });
}

try {
  // ---------- khách ----------
  await call('categories', 'GET', '/categories');
  await call('home', 'GET', '/home');
  const email = 'smoke-' + run + '@test.local';
  const signup = await call('signup', 'POST', '/auth/signup', { email, password: 'smokepass123', name: 'Smoke Test', phone: '0900000000' });
  token = signup.token;
  await call('me', 'GET', '/auth/me');
  await sql`UPDATE app_users SET role = 'admin' WHERE email = ${email}`;
  const login = await call('login', 'POST', '/auth/login', { email, password: 'smokepass123' });
  token = login.token || token;
  await call('login sai mật khẩu → 401', 'POST', '/auth/login', { email, password: 'wrong' }, { expect: [401], auth: false });

  // ---------- admin: sản phẩm ----------
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
  const form = new FormData();
  form.append('file', new Blob([png], { type: 'image/png' }), 'smoke.png');
  const upload = await call('admin upload ảnh', 'POST', '/admin/upload', undefined, { form });
  if (upload && upload.url) {
    const img = await fetch(BASE + upload.url);
    check('đọc lại ảnh đã upload', img.ok && (img.headers.get('content-type') || '').includes('image/png'), 'status ' + img.status);
  }

  const created = await call('admin tạo sản phẩm', 'POST', '/admin/products', {
    id: 'smoke-' + run, name: 'Gạo Smoke ' + run, categorySlug: 'gao-dac-san', price: 185000, priceOld: 210000,
    stock: 50, short: 'Túi 5kg', description: 'Sản phẩm kiểm thử', thumb: (upload && upload.url) || '',
  });
  const productId = (created.product && created.product.id) || created.id || 'smoke-' + run;
  await call('admin danh sách sản phẩm (tìm kiếm)', 'GET', '/admin/products?q=smoke');
  await call('admin sửa sản phẩm', 'PATCH', '/admin/products/' + productId, { stock: 60, flashPrice: 170000 });
  await call('admin nhập kho', 'POST', '/admin/inventory', { productId, kind: 'import', qty: 10, note: 'smoke' });
  await call('admin tồn kho', 'GET', '/admin/inventory');
  await call('admin lịch sử kho', 'GET', '/admin/inventory/movements');

  // ---------- khách: xem & mua ----------
  await call('danh sách sản phẩm', 'GET', '/products?category=gao-dac-san&q=smoke');
  await call('chi tiết sản phẩm', 'GET', '/products/' + productId);
  await call('đánh giá sản phẩm', 'POST', '/products/' + productId + '/reviews', { rating: 5, content: 'Gạo ngon, cơm dẻo thơm (smoke)' });
  await call('phí ship', 'GET', '/shipping?subtotal=500000');
  await call('kiểm tra voucher không tồn tại', 'POST', '/vouchers/check', { code: 'KHONGCO', subtotal: 500000 }, { expect: [200, 400, 404, 422] });
  const order = await call('đặt hàng', 'POST', '/orders', {
    items: [{ id: productId, qty: 2 }], name: 'Smoke Test', phone: '0900000000', email,
    province: 'TP. Hồ Chí Minh', district: 'Quận 1', ward: 'Bến Nghé', detail: '1 Lê Lợi',
    shipping: 'standard', payment: 'cod', idempotencyKey: 'smoke-' + run,
  });
  const orderCode = (order.order && order.order.code) || order.code;
  check('đơn hàng có mã', Boolean(orderCode), JSON.stringify(order).slice(0, 140));
  const again = await call('đặt lại cùng idempotencyKey', 'POST', '/orders', {
    items: [{ id: productId, qty: 2 }], name: 'Smoke Test', phone: '0900000000', email,
    province: 'TP. Hồ Chí Minh', district: 'Quận 1', ward: 'Bến Nghé', detail: '1 Lê Lợi',
    shipping: 'standard', payment: 'cod', idempotencyKey: 'smoke-' + run,
  });
  check('không tạo đơn trùng', ((again.order && again.order.code) || again.code) === orderCode);
  await call('đơn của tôi', 'GET', '/orders');
  await call('chi tiết đơn', 'GET', '/orders/' + orderCode);

  // ---------- affiliate ----------
  await call('tham gia affiliate', 'POST', '/affiliate/join', { tier: 'ctv', social: 'facebook.com/smoke' });
  const aff = await call('affiliate của tôi', 'GET', '/affiliate/me');
  const ref = aff && aff.user && aff.user.ref_code;
  await call('ghi nhận click ref', 'POST', '/affiliate/click', { ref: ref || 'KHONGCO' }, { expect: [200, 201, 204, 400, 404] });

  // ---------- admin: bán hàng ----------
  await call('admin danh sách đơn', 'GET', '/admin/orders?status=pending');
  await call('admin xác nhận đơn', 'PATCH', '/admin/orders/' + orderCode, { status: 'confirmed' });
  await call('admin khách hàng', 'GET', '/admin/customers');
  await call('admin tạo vận đơn', 'POST', '/admin/shipments', { orderCode, carrier: 'GHN', trackingCode: 'SMOKE' + run, fee: 30000, status: 'pending' });
  await call('admin danh sách vận đơn', 'GET', '/admin/shipments');
  await call('admin đơn chờ giao', 'GET', '/admin/shipments/pending');

  // ---------- admin: bảo hiểm ----------
  await call('admin chương trình BH', 'GET', '/admin/programs');
  const issued = await call('admin cấp suất BH', 'POST', '/admin/programs/prog-vietcam-pa30/issue', {});
  check('cấp được suất BH', issued && (issued.created > 0 || issued.ok), JSON.stringify(issued).slice(0, 140));
  const policies = await call('admin danh sách suất BH', 'GET', '/admin/policies');
  const policy = policies && (policies.policies || policies.items || [])[0];
  if (policy) {
    await call('admin chi tiết suất BH', 'GET', '/admin/policies/' + encodeURIComponent(policy.code));
    await call('admin tạo lại QR', 'POST', '/admin/policies/' + encodeURIComponent(policy.code) + '/qr', {});
    await call('tra cứu suất BH', 'GET', '/insurance/lookup?code=' + encodeURIComponent(policy.code));
    await call('kích hoạt suất BH', 'POST', '/insurance/activate', {
      code: policy.code, name: 'Người Thụ Hưởng', idNumber: '079000000001', phone: '0900000000',
    });
  } else check('có suất BH để thử', false, 'không có suất nào');
  await call('admin phí BH', 'GET', '/admin/premiums');
  await call('admin tạo đại lý', 'POST', '/admin/agents', { name: 'Đại lý Smoke', code: 'SMK' + run.slice(-4).toUpperCase(), phone: '0900000001' });
  await call('admin danh sách đại lý', 'GET', '/admin/agents');

  // ---------- admin: marketing, báo cáo ----------
  await call('admin tạo chiến dịch', 'POST', '/admin/campaigns', { name: 'Smoke ' + run, channel: 'facebook', budget: 1000000 });
  await call('admin chiến dịch', 'GET', '/admin/campaigns');
  await call('admin voucher', 'GET', '/admin/vouchers');
  await call('admin nội dung', 'GET', '/admin/content');
  await call('admin tổng quan', 'GET', '/admin/overview');
  await call('admin báo cáo', 'GET', '/admin/reports');
  await call('admin tạo đối soát', 'POST', '/admin/reconciliations', { channel: 'cod', partnerAmount: 370000, note: 'smoke' });
  await call('admin danh sách đối soát', 'GET', '/admin/reconciliations');
  const dump = await call('admin export dữ liệu', 'GET', '/admin/export');
  check('export có bảng orders', dump && dump.tables && Array.isArray(dump.tables.orders));
  check('export không lộ password_hash', dump && dump.tables && !(dump.tables.app_users || []).some((u) => 'password_hash' in u));

  // ---------- giới hạn tần suất ----------
  let blocked = false;
  for (let i = 0; i < 12 && !blocked; i++) {
    const r = await fetch(BASE + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'smoke-ratelimit-' + run + '@test.local', password: 'x' }),
    });
    blocked = r.status === 429;
  }
  check('chặn đăng nhập sai quá nhiều lần (429)', blocked);
} catch (error) {
  results.push({ ok: false, label: 'LỖI SCRIPT', status: '-', note: String(error.stack || error).slice(0, 300) });
} finally {
  // dọn dữ liệu kiểm thử
  try {
    const users = await sql`SELECT id FROM app_users WHERE email LIKE ${'smoke-' + run + '%'}`;
    const ids = users.map((u) => u.id);
    const orders = ids.length ? await sql`SELECT id, code FROM orders WHERE user_id IN ${sql(ids)}` : [];
    const codes = orders.map((o) => o.code);
    if (codes.length) {
      await sql`DELETE FROM insurance_policies WHERE order_code IN ${sql(codes)}`;
      await sql`DELETE FROM shipments WHERE order_code IN ${sql(codes)}`.catch(() => {});
      await sql`DELETE FROM order_items WHERE order_id IN ${sql(orders.map((o) => o.id))}`;
      await sql`DELETE FROM orders WHERE code IN ${sql(codes)}`;
    }
    await sql`DELETE FROM reviews WHERE product_id = ${'smoke-' + run}`;
    await sql`DELETE FROM inventory_movements WHERE product_id = ${'smoke-' + run}`;
    await sql`DELETE FROM products WHERE id = ${'smoke-' + run}`;
    await sql`DELETE FROM agents WHERE name = 'Đại lý Smoke'`;
    await sql`DELETE FROM marketing_campaigns WHERE name = ${'Smoke ' + run}`;
    await sql`DELETE FROM reconciliations WHERE note = 'smoke'`;
    if (ids.length) await sql`DELETE FROM app_users WHERE id IN ${sql(ids)}`;
    await sql`DELETE FROM _rate_limits WHERE key LIKE ${'%smoke-%'}`;
    await sql`DELETE FROM _kv`;
  } catch (error) {
    console.warn('[smoke] dọn dữ liệu lỗi: ' + error.message);
  }
  await sql.end();
}

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log((r.ok ? '  ✓ ' : '  ✗ ') + r.label + (r.status !== '-' ? ' [' + r.status + ']' : '') + (r.note ? '  → ' + r.note : ''));
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' đạt');
process.exit(failed.length ? 1 : 0);
