// Kiểm thử nhanh toàn bộ API trên một DB thật (Postgres local hoặc Supabase staging).
//   npm run test:smoke                 → chạy với http://localhost:3333
//   BASE_URL=https://... npm run test:smoke
// Tạo dữ liệu mẫu có tiền tố "smoke-" rồi XOÁ ở cuối. KHÔNG chạy trên DB production thật.

import postgres from 'postgres';

const BASE = (process.env.BASE_URL || 'http://localhost:3333').replace(/\/+$/, '');
// Chốt an toàn: bộ kiểm thử tạo rồi xoá dữ liệu — chỉ chạy trên DB máy cục bộ (Docker).
// Muốn chạy trên DB khác (staging) phải đặt rõ SMOKE_ALLOW_REMOTE=1.
{
  let dbHost = '';
  try { dbHost = new URL(process.env.DATABASE_URL || '').hostname; } catch (_) { dbHost = ''; }
  const LOCAL = /^(localhost|127\.0\.0\.1|::1|host\.docker\.internal)$/;
  let baseHost = '';
  try { baseHost = new URL(BASE).hostname; } catch (_) { baseHost = ''; }
  const local = LOCAL.test(dbHost) && LOCAL.test(baseHost);
  if (!local && process.env.SMOKE_ALLOW_REMOTE !== '1') {
    console.error('[smoke] DỪNG: DB (' + (dbHost || 'chưa đặt') + ') hoặc BASE_URL (' + (baseHost || '?') + ') không phải máy cục bộ. Bộ kiểm thử ghi và xoá dữ liệu — không chạy trên DB thật.');
    process.exit(2);
  }
}
const sql = postgres(process.env.DATABASE_URL, { prepare: false, onnotice: () => {} });
const run = Date.now().toString(36);
const runStartSec = Math.floor(Date.now() / 1000) - 1;
const results = [];
let token = '';
// Dọn dữ liệu tài khoản ngân hàng kiểm thử (khối finally).
const pay_accounts = [];
let pay_prevDefault = null;
// Khôi phục chương trình bảo hiểm sau bài "mã kích hoạt trên bao bì".
let bh_prev = null;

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

/** Gọi API đăng nhập/refresh trả về cả cookie refresh (HttpOnly) để kiểm tra luồng xoay vòng. */
async function rawAuth(path, { body, cookie, csrf = true, bearer } = {}) {
  const headers = { 'Content-Type': 'application/json', Origin: BASE };
  if (csrf) headers['X-VC-CSRF'] = '1';
  if (cookie) headers.Cookie = cookie;
  if (bearer) headers.Authorization = 'Bearer ' + bearer;
  const res = await fetch(BASE + '/api' + path, { method: 'POST', headers, body: JSON.stringify(body || {}) });
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const raw = setCookies.map((c) => c.split(';')[0]).find((c) => /^vc_a?rt=./.test(c)) || '';
  let data = null;
  try { data = await res.json(); } catch (_) { /* rỗng */ }
  return { status: res.status, data, cookie: raw, setCookies };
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
  token = signup.accessToken;
  check('đăng ký trả access token (JWT)', typeof token === 'string' && token.split('.').length === 3);
  await call('me', 'GET', '/auth/me');
  await call('tài khoản khách đăng nhập khu quản trị → 403', 'POST', '/auth/login', { email, password: 'smokepass123', audience: 'admin' }, { expect: [403], auth: false });
  await call('token mua hàng không vào được API quản trị → 401', 'GET', '/admin/overview', undefined, { expect: [401] });
  // GĐ11 — quét toàn bộ API quản trị: chưa đăng nhập → 401; token khách → 401 (không phải phiên quản trị).
  const ADMIN_HEADS = ['agents', 'audit', 'bank-accounts', 'bank-transactions', 'banners', 'campaigns', 'content', 'credit-accounts', 'credit-insurance-settings',
    'credit-applications', 'credit-profiles', 'customer-prices', 'customers', 'export', 'flash-sales', 'inventory', 'orders', 'overview',
    'partner-applications', 'policies', 'post-categories', 'posts', 'premiums', 'price-lists', 'products', 'programs', 'receivables',
    'reconciliations', 'reports', 'roles', 'shipments', 'staff', 'upload', 'users', 'vouchers', 'wholesale-prices'];
  const sweep = { anonGet: [], anonPost: [], customerGet: [], customerPost: [] };
  for (const head of ADMIN_HEADS) {
    const probe = async (method, bearer) => {
      const headers = { 'Content-Type': 'application/json' };
      if (bearer) headers.Authorization = 'Bearer ' + bearer;
      const res = await fetch(BASE + '/api/admin/' + head, { method, headers, body: method === 'GET' ? undefined : '{}' });
      return res.status;
    };
    const [a, b, c, d] = await Promise.all([probe('GET'), probe('POST'), probe('GET', token), probe('POST', token)]);
    if (a !== 401) sweep.anonGet.push(head + ':' + a);
    if (b !== 401) sweep.anonPost.push(head + ':' + b);
    if (c !== 401 && c !== 403) sweep.customerGet.push(head + ':' + c);
    if (d !== 401 && d !== 403) sweep.customerPost.push(head + ':' + d);
  }
  check('bảo mật: ' + ADMIN_HEADS.length + ' API quản trị — chưa đăng nhập GET → 401', !sweep.anonGet.length, sweep.anonGet.join(','));
  check('bảo mật: ' + ADMIN_HEADS.length + ' API quản trị — chưa đăng nhập POST → 401', !sweep.anonPost.length, sweep.anonPost.join(','));
  check('bảo mật: ' + ADMIN_HEADS.length + ' API quản trị — token khách GET bị chặn', !sweep.customerGet.length, sweep.customerGet.join(','));
  check('bảo mật: ' + ADMIN_HEADS.length + ' API quản trị — token khách POST bị chặn', !sweep.customerPost.length, sweep.customerPost.join(','));
  const anonMe = await call('bảo mật: /auth/me khi chưa đăng nhập', 'GET', '/auth/me', undefined, { auth: false });
  check('bảo mật: chưa đăng nhập → không có người dùng, không phải quản trị', anonMe && anonMe.user === null && anonMe.isAdmin === false, JSON.stringify(anonMe));
  {
    const forged = token.split('.').slice(0, 2).join('.') + '.chuky-gia';
    const res = await fetch(BASE + '/api/admin/overview', { headers: { Authorization: 'Bearer ' + forged } });
    check('bảo mật: token sửa chữ ký → 401', res.status === 401, String(res.status));
  }
  const [{ id: adminUserId }] = await sql`SELECT id FROM app_users WHERE email = ${email}`;
  await sql`INSERT INTO user_roles (user_id, role_key, granted_at) VALUES (${adminUserId}, 'super_admin', ${Math.floor(Date.now() / 1000)}) ON CONFLICT DO NOTHING`;
  await sql`UPDATE app_users SET role = 'super_admin' WHERE id = ${adminUserId}`;
  const login = await call('login khu quản trị', 'POST', '/auth/login', { email, password: 'smokepass123', audience: 'admin' });
  token = login.accessToken || token;
  await call('login sai mật khẩu → 401', 'POST', '/auth/login', { email, password: 'wrong' }, { expect: [401], auth: false });

  // ---------- quyền lợi bảo hiểm theo hạn mức công nợ (app_settings 'credit_insurance') ----------
  {
    const pub = await call('BH công nợ: API công khai', 'GET', '/credit-insurance', undefined, { auth: false });
    check('BH công nợ: có ngưỡng và quyền lợi', pub && pub.insurance && pub.insurance.minLimit > 0 && pub.insurance.benefits.length > 0 && pub.insurance.topAmount > 0, JSON.stringify(pub).slice(0, 200));
    const cur = await call('BH công nợ: admin đọc cấu hình', 'GET', '/admin/credit-insurance-settings');
    await call('BH công nợ: ngưỡng 0 → 422', 'PUT', '/admin/credit-insurance-settings', { ...cur.settings, minLimit: 0 }, { expect: [422] });
    await call('BH công nợ: thiếu quyền lợi → 422', 'PUT', '/admin/credit-insurance-settings', { ...cur.settings, benefits: [] }, { expect: [422] });
    await call('BH công nợ: lưu lại cấu hình cũ', 'PUT', '/admin/credit-insurance-settings', cur.settings);
    const after = await call('BH công nợ: đọc lại', 'GET', '/admin/credit-insurance-settings');
    check('BH công nợ: lưu không đổi dữ liệu', JSON.stringify(after.settings) === JSON.stringify(cur.settings), JSON.stringify(after.settings).slice(0, 200));
  }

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
    stock: 50, weightKg: 5, short: 'Túi 5kg', description: 'Sản phẩm kiểm thử', thumb: (upload && upload.url) || '',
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
  {
    const fake = await call('bảo mật: khách gửi kèm trạng thái đã thanh toán', 'POST', '/orders', {
      items: [{ id: productId, qty: 1, price: 1 }], name: 'Smoke Test', phone: '0900000000', email,
      province: 'TP. Hồ Chí Minh', district: 'Quận 1', ward: 'Bến Nghé', detail: '1 Lê Lợi',
      shipping: 'standard', payment: 'cod', paymentStatus: 'paid', payment_status: 'paid', status: 'completed', total: 1, subtotal: 1,
      idempotencyKey: 'smoke-fake-' + run,
    });
    const fakeCode = (fake.order && fake.order.code) || fake.code;
    const [fo] = fakeCode ? await sql`SELECT payment_status, status, subtotal FROM orders WHERE code = ${fakeCode}` : [{}];
    check('bảo mật: bỏ qua trạng thái thanh toán / giá / tổng tiền do client gửi', fo.payment_status !== 'paid' && fo.status === 'pending' && Number(fo.subtotal) > 1, JSON.stringify(fo));
    if (fakeCode) await call('huỷ đơn thử trạng thái giả', 'POST', '/orders/' + fakeCode + '/cancel', {}, { expect: [200, 201, 404, 405, 409] });
  }
  for (const q of ["' OR 1=1 --", '"; DROP TABLE orders; --', '<script>alert(1)</script>', '%_%\\']) {
    await call('bảo mật: tìm kiếm chuỗi lạ không lỗi server (' + q.slice(0, 12) + ')', 'GET', '/products?q=' + encodeURIComponent(q));
  }
  const again = await call('đặt lại cùng idempotencyKey', 'POST', '/orders', {
    items: [{ id: productId, qty: 2 }], name: 'Smoke Test', phone: '0900000000', email,
    province: 'TP. Hồ Chí Minh', district: 'Quận 1', ward: 'Bến Nghé', detail: '1 Lê Lợi',
    shipping: 'standard', payment: 'cod', idempotencyKey: 'smoke-' + run,
  });
  check('không tạo đơn trùng', ((again.order && again.order.code) || again.code) === orderCode);
  await call('đơn của tôi', 'GET', '/orders');
  await call('chi tiết đơn', 'GET', '/orders/' + orderCode);

  // ---------- Flash Sale ----------
  const addr = { name: 'Smoke Test', phone: '0900000000', email, province: 'TP. Hồ Chí Minh', district: 'Quận 1', ward: 'Bến Nghé', detail: '1 Lê Lợi', shipping: 'standard', payment: 'cod' };
  const nowMs = Date.now();
  await call('flash: giá ≥ giá bán bị từ chối', 'POST', '/admin/flash-sales', {
    name: 'Smoke flash ' + run, startsAt: nowMs - 60000, endsAt: nowMs + 3600000,
    items: [{ productId, flashPrice: 185000, quota: 3, perOrderLimit: 2 }],
  }, { expect: [400] });
  const fs = await call('flash: tạo chương trình đang chạy', 'POST', '/admin/flash-sales', {
    name: 'Smoke flash ' + run, startsAt: nowMs - 60000, endsAt: nowMs + 3600000,
    items: [{ productId, flashPrice: 160000, quota: 3, perOrderLimit: 2 }],
  });
  const fsId = fs && fs.sale && fs.sale.id;
  check('flash: trạng thái đang chạy', fs && fs.sale && fs.sale.status === 'running', JSON.stringify(fs).slice(0, 140));
  await call('flash: trùng khung giờ bị từ chối', 'POST', '/admin/flash-sales', {
    name: 'Smoke flash trùng ' + run, startsAt: nowMs, endsAt: nowMs + 7200000,
    items: [{ productId, flashPrice: 150000, quota: 1 }],
  }, { expect: [400] });
  const fDetail = await call('flash: chi tiết sản phẩm', 'GET', '/products/' + productId);
  check('flash: giá flash áp dụng', fDetail && fDetail.product && fDetail.product.finalPrice === 160000 && fDetail.product.isFlash, JSON.stringify(fDetail && fDetail.product && fDetail.product.flash));
  const fList = await call('flash: danh sách flash=1', 'GET', '/products?flash=1&q=smoke');
  check('flash: có trong danh sách flash', fList && (fList.items || []).some((p) => p.id === productId));
  const fQuote = await call('flash: báo giá giỏ có hàng flash', 'POST', '/pricing/quote', { items: [{ id: productId, qty: 1 }] });
  check('flash: báo giá đánh dấu hasFlash', fQuote && fQuote.hasFlash === true, JSON.stringify(fQuote).slice(0, 140));
  await call('flash: kiểm tra mã giảm giá kèm hàng flash → 422', 'POST', '/vouchers/check', { code: 'VC10', subtotal: 160000, items: [{ id: productId }] }, { expect: [422] });
  await call('flash: đặt hàng flash kèm mã giảm giá → 422', 'POST', '/orders', { ...addr, voucher: 'VC10', items: [{ id: productId, qty: 1 }], idempotencyKey: 'smoke-flv-' + run }, { expect: [422] });
  await call('flash: vượt giới hạn mỗi đơn → 422', 'POST', '/orders', { ...addr, items: [{ id: productId, qty: 3 }], idempotencyKey: 'smoke-fl1-' + run }, { expect: [422] });
  const fOrder = await call('flash: đặt 2 suất', 'POST', '/orders', { ...addr, items: [{ id: productId, qty: 2 }], idempotencyKey: 'smoke-fl2-' + run });
  const fCode = fOrder && fOrder.order && fOrder.order.code;
  check('flash: đơn tính giá flash', fOrder && fOrder.order && fOrder.order.subtotal === 320000, JSON.stringify(fOrder).slice(0, 140));
  await call('flash: còn 1 suất, đặt 2 → 409', 'POST', '/orders', { ...addr, items: [{ id: productId, qty: 2 }], idempotencyKey: 'smoke-fl3-' + run }, { expect: [409] });
  let fsList = await call('flash: admin danh sách', 'GET', '/admin/flash-sales');
  let mine = fsList && (fsList.sales || []).find((x) => x.id === fsId);
  check('flash: đếm đã bán 2', mine && mine.sold === 2, JSON.stringify(mine && mine.items));
  await call('flash: không xoá được khi đã bán', 'DELETE', '/admin/flash-sales/' + fsId, undefined, { expect: [409] });
  if (fCode) await call('flash: huỷ đơn', 'PATCH', '/admin/orders/' + fCode, { status: 'cancelled' });
  fsList = await call('flash: admin danh sách sau huỷ', 'GET', '/admin/flash-sales');
  mine = fsList && (fsList.sales || []).find((x) => x.id === fsId);
  check('flash: huỷ đơn trả lại suất', mine && mine.sold === 0, JSON.stringify(mine && mine.items));
  await call('flash: tạm dừng', 'POST', '/admin/flash-sales/' + fsId + '/status', { action: 'pause' });
  const paused = await call('flash: chi tiết khi tạm dừng', 'GET', '/products/' + productId);
  check('flash: tạm dừng → giá thường', paused && paused.product && paused.product.finalPrice === 185000 && !paused.product.isFlash);
  await call('flash: chạy lại', 'POST', '/admin/flash-sales/' + fsId + '/status', { action: 'resume' });
  await call('flash: kết thúc', 'POST', '/admin/flash-sales/' + fsId + '/status', { action: 'end' });
  const ended = await call('flash: chi tiết sau kết thúc', 'GET', '/products/' + productId);
  check('flash: kết thúc → giá thường', ended && ended.product && ended.product.finalPrice === 185000);
  await call('flash: sửa chương trình đã kết thúc → 409', 'PUT', '/admin/flash-sales/' + fsId, {
    name: 'x', startsAt: nowMs, endsAt: nowMs + 1000, items: [],
  }, { expect: [409] });
  await call('flash: xoá chương trình', 'DELETE', '/admin/flash-sales/' + fsId);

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
  const poster = await call('poster BH công khai', 'GET', '/insurance/program', undefined, { auth: false });
  const pp = poster && poster.program;
  check('poster có danh sách quyền lợi', pp && Array.isArray(pp.benefits) && pp.benefits.length > 0 && pp.benefits.every((b) => b.title && b.amount >= 0));
  check('poster không lộ ngân sách/hạn mức', pp && !('budgetTotal' in pp) && !('quotaTotal' in pp));
  const listed = await call('admin đọc quyền lợi chương trình', 'GET', '/admin/programs');
  const base = listed && (listed.programs || []).find((p) => p.id === 'prog-vietcam-pa30');
  check('admin trả về benefits', base && Array.isArray(base.benefits));
  if (base) {
    const original = base.benefits;
    await call('admin sửa quyền lợi (lọc icon lạ)', 'PATCH', '/admin/programs/prog-vietcam-pa30', {
      benefits: [{ icon: '<script>', title: 'Smoke gói', amount: '1000', note: 'x' }, { title: '' }],
    });
    const after = await call('poster sau khi sửa', 'GET', '/insurance/program', undefined, { auth: false });
    const b = after && after.program && after.program.benefits;
    check('benefits được làm sạch', b && b.length === 1 && b[0].icon === 'script' && b[0].amount === 1000, JSON.stringify(b));
    await call('admin khôi phục quyền lợi', 'PATCH', '/admin/programs/prog-vietcam-pa30', { benefits: original });
  }
  const issued = await call('admin cấp suất BH', 'POST', '/admin/programs/prog-vietcam-pa30/issue', {});
  check('cấp được suất BH', issued && (issued.created > 0 || issued.ok), JSON.stringify(issued).slice(0, 140));
  const policies = await call('admin danh sách suất BH', 'GET', '/admin/policies');
  const policy = policies && (policies.policies || policies.items || [])[0];
  if (policy) {
    await call('admin chi tiết suất BH', 'GET', '/admin/policies/' + encodeURIComponent(policy.code));
    await call('admin tạo lại QR', 'POST', '/admin/policies/' + encodeURIComponent(policy.code) + '/qr', {});
    await call('tra cứu suất BH', 'GET', '/insurance/lookup?code=' + encodeURIComponent(policy.code));
    // Suất của đơn web đăng ký bằng Bản yêu cầu + OTP (khối "bảo hiểm" ở dưới), không kích hoạt trực tiếp bằng mã.
    await call('suất BH của đơn web không kích hoạt bằng mã → 404', 'POST', '/insurance/activate', {
      code: policy.code, name: 'Người Thụ Hưởng', idNumber: '079000000001', phone: '0900000000',
    }, { expect: [404] });
  } else check('có suất BH để thử', false, 'không có suất nào');
  await call('admin phí BH', 'GET', '/admin/premiums');
  await call('admin tạo đại lý', 'POST', '/admin/agents', { name: 'Đại lý Smoke', code: 'SMK' + run.slice(-4).toUpperCase(), phone: '0900000001' });
  await call('admin danh sách đại lý', 'GET', '/admin/agents');

  // ---------- trang Đại lý công khai ----------
  await call('đại lý: thiếu địa chỉ khi bật công khai → 400', 'POST', '/admin/agents', {
    name: 'Đại lý Smoke Web', code: 'SMW' + run.slice(-4).toUpperCase(), phone: '0900000002', isPublic: true,
  }, { expect: [400] });
  await call('đại lý: ảnh javascript: bị chặn', 'POST', '/admin/agents', {
    name: 'Đại lý Smoke Web', code: 'SMW' + run.slice(-4).toUpperCase(), isPublic: true, address: '1 Lê Lợi', province: 'TP. Hồ Chí Minh', photo: 'javascript:alert(1)',
  }, { expect: [400] });
  const webDealer = await call('đại lý: tạo đại lý công khai', 'POST', '/admin/agents', {
    name: 'Đại lý Smoke Web', code: 'SMW' + run.slice(-4).toUpperCase(), phone: '0900000002', isPublic: true,
    address: '1 Lê Lợi', district: 'Phường Bến Nghé', province: 'TP. Hồ Chí Minh', hours: '7:00 – 20:00',
    commissionRate: 12, creditLimit: 5000000, note: 'ghi chú nội bộ smoke',
  });
  const pubList = await call('đại lý: API công khai', 'GET', '/dealers', undefined, { auth: false });
  const pubMine = pubList && (pubList.dealers || []).find((d) => d.code === 'SMW' + run.slice(-4).toUpperCase());
  check('đại lý: hiện trên trang công khai', !!pubMine && pubMine.slug === 'dai-ly-smoke-web', JSON.stringify(pubMine));
  check('đại lý: không lộ chiết khấu / hạn mức / ghi chú', pubMine && !('commissionRate' in pubMine) && !('creditLimit' in pubMine) && !('note' in pubMine) && !JSON.stringify(pubList).includes('ghi chú nội bộ'));
  check('đại lý: có lọc theo tỉnh', pubList && (pubList.provinces || []).some((p) => p.name === 'TP. Hồ Chí Minh'));
  const ssrDealers = await fetch(BASE + '/dai-ly').then((r) => r.text());
  check('đại lý: trang /dai-ly dựng sẵn có đại lý', ssrDealers.includes('Đại lý Smoke Web') && ssrDealers.includes('"Store"'));
  if (webDealer && webDealer.id) {
    await call('đại lý: ẩn khỏi web', 'PATCH', '/admin/agents/' + webDealer.id, { isPublic: false });
    const after = await call('đại lý: API sau khi ẩn', 'GET', '/dealers', undefined, { auth: false });
    check('đại lý: đã ẩn khỏi trang công khai', after && !(after.dealers || []).some((d) => d.code === 'SMW' + run.slice(-4).toUpperCase()));
  }

  // ---------- admin: marketing, báo cáo ----------
  await call('admin tạo chiến dịch', 'POST', '/admin/campaigns', { name: 'Smoke ' + run, channel: 'facebook', budget: 1000000 });
  await call('admin chiến dịch', 'GET', '/admin/campaigns');
  await call('admin voucher', 'GET', '/admin/vouchers');
  await call('admin nội dung', 'GET', '/admin/content');
  const ov = await call('admin tổng quan', 'GET', '/admin/overview');
  check('tổng quan: có số liệu kinh doanh 30 ngày', ov && ov.business && ov.business.days === 30 && ov.business.revenue === ov.business.revenueRetail + ov.business.revenueWholesale, JSON.stringify(ov && ov.business));
  const ov7 = await call('admin tổng quan 7 ngày', 'GET', '/admin/overview?days=7');
  check('tổng quan: kỳ 7 ngày', ov7 && ov7.business && ov7.business.days === 7 && ov7.business.revenue <= ov.business.revenue);
  const ovBad = await call('admin tổng quan kỳ lạ → mặc định 30', 'GET', '/admin/overview?days=9999');
  check('tổng quan: kỳ không hợp lệ về 30', ovBad && ovBad.business && ovBad.business.days === 30);
  await call('admin báo cáo', 'GET', '/admin/reports');
  await call('admin tạo đối soát', 'POST', '/admin/reconciliations', { channel: 'cod', partnerAmount: 370000, note: 'smoke' });
  await call('admin danh sách đối soát', 'GET', '/admin/reconciliations');
  const dump = await call('admin export dữ liệu', 'GET', '/admin/export');
  check('export có bảng orders', dump && dump.tables && Array.isArray(dump.tables.orders));
  check('export không lộ password_hash', dump && dump.tables && !(dump.tables.app_users || []).some((u) => 'password_hash' in u));

  // ---------- banner trang chủ ----------
  const homeBanners = await call('trang chủ có banner', 'GET', '/home', undefined, { auth: false });
  check('banner mặc định đã nạp (≥1 slide, ≤2 thẻ nhỏ)', homeBanners.banners && homeBanners.banners.hero.length >= 1 && homeBanners.banners.side.length <= 2);
  await call('chặn link javascript: trong banner', 'POST', '/admin/banners', {
    placement: 'hero', title: 'Smoke ' + run, image: 'https://example.com/a.jpg', cta1Label: 'X', cta1Href: 'javascript:alert(1)',
  }, { expect: [400] });
  await call('slide lớn bắt buộc có ảnh', 'POST', '/admin/banners', { placement: 'hero', title: 'Smoke ' + run }, { expect: [400] });
  const newBanner = await call('thêm banner', 'POST', '/admin/banners', {
    placement: 'hero', title: 'Smoke banner ' + run, sub: 'test', image: 'https://example.com/a.jpg',
    cta1Label: 'Xem', cta1Href: '/danh-muc/gao-nep', active: true,
  });
  const bannerId = newBanner.banner && newBanner.banner.id;
  let homeNow = await call('trang chủ sau khi thêm banner', 'GET', '/home', undefined, { auth: false });
  check('banner mới hiện trên trang chủ', homeNow.banners.hero.some((b) => b.id === bannerId));
  await call('tắt banner', 'PATCH', '/admin/banners/' + bannerId, { active: false });
  homeNow = await call('trang chủ sau khi tắt banner', 'GET', '/home', undefined, { auth: false });
  check('banner đã tắt không hiện', !homeNow.banners.hero.some((b) => b.id === bannerId));
  await call('hẹn giờ banner trong tương lai', 'PATCH', '/admin/banners/' + bannerId, { active: true, startsAt: Math.floor(Date.now() / 1000) + 86400 });
  homeNow = await call('trang chủ trước giờ hẹn', 'GET', '/home', undefined, { auth: false });
  check('banner hẹn giờ chưa hiện trước giờ', !homeNow.banners.hero.some((b) => b.id === bannerId));
  await call('xoá banner', 'DELETE', '/admin/banners/' + bannerId);

  // ---------- thanh toán ----------
  // Doanh thu chỉ tính đơn đã thu tiền: chưa thu → chờ thu, đã thu → doanh thu, hoàn tiền → không tính ở đâu.
  const money_snap = async (label) => {
    const o = await call('doanh thu tổng quan: ' + label, 'GET', '/admin/overview');
    const r = await call('doanh thu báo cáo: ' + label, 'GET', '/admin/reports');
    const l = await call('doanh thu đơn hàng: ' + label, 'GET', '/admin/orders?q=' + orderCode);
    const sum = (rows) => rows.reduce((n, x) => n + x.revenue, 0);
    return {
      paid: [o.business.revenue, o.revenue, sum(o.series), r.summary.revenue, sum(r.daily)],
      wait: [o.business.awaiting, o.awaiting, r.summary.awaiting],
      lines: [sum(r.byCategory), sum(r.byProduct)],
      list: [l.summary.revenue, l.summary.unpaid],
      total: l.orders[0].total,
    };
  };
  const setPay = (status) => call('doanh thu: đặt ' + status, 'PATCH', '/admin/orders/' + orderCode + '/payment', { status });
  const rev0 = await money_snap('chưa thu');
  await setPay('paid');
  const rev1 = await money_snap('đã thu');
  await setPay('refunded');
  const rev2 = await money_snap('hoàn tiền');
  await setPay('unpaid');
  const revT = rev0.total;
  const delta = (x, y) => x.map((v, i) => v - y[i]);
  const all = (xs, v) => xs.every((x) => x === v);
  check('doanh thu: đơn chưa thu không tính, nằm ở "chờ thu"', rev0.list[0] === 0 && rev0.list[1] === revT, JSON.stringify(rev0));
  check('doanh thu: xác nhận đã thu → cộng vào doanh thu, trừ khỏi chờ thu', revT > 0 && all(delta(rev1.paid, rev0.paid), revT) && all(delta(rev1.wait, rev0.wait), -revT) && rev1.list[0] === revT && rev1.list[1] === 0, JSON.stringify([rev0, rev1]));
  check('doanh thu: danh mục / sản phẩm tăng khi đã thu', delta(rev1.lines, rev0.lines).every((d) => d > 0), JSON.stringify([rev0.lines, rev1.lines]));
  check('doanh thu: hoàn tiền → trừ khỏi doanh thu, không vào chờ thu', all(delta(rev2.paid, rev0.paid), 0) && all(delta(rev2.wait, rev0.wait), -revT) && all(delta(rev2.lines, rev0.lines), 0) && rev2.list[0] === 0 && rev2.list[1] === 0, JSON.stringify([rev0, rev2]));

  await call('kế toán xác nhận đã thu', 'PATCH', '/admin/orders/' + orderCode + '/payment', { status: 'paid', ref: 'SMOKE-CK' });
  const paidList = await call('lọc đơn đã thu', 'GET', '/admin/orders?payment=paid&q=' + orderCode);
  check('đơn hiện trong bộ lọc "Đã thu"', (paidList.orders || []).some((o) => o.code === orderCode && o.paymentRef === 'SMOKE-CK'));
  await call('bỏ xác nhận thanh toán', 'PATCH', '/admin/orders/' + orderCode + '/payment', { status: 'unpaid' });
  await call('hoàn tiền khi chưa thu bị chặn', 'PATCH', '/admin/orders/' + orderCode + '/payment', { status: 'refunded' }, { expect: [409] });

  // ---------- kho: bán ghi sổ, huỷ nhập lại ----------
  const saleRows = await sql`SELECT qty FROM inventory_movements WHERE kind = 'sale' AND note = ${'Bán theo đơn ' + orderCode}`;
  check('bán hàng ghi sổ kho', saleRows.length === 1 && Number(saleRows[0].qty) === -2, JSON.stringify(saleRows));
  const [{ stock: before }] = await sql`SELECT stock FROM products WHERE id = ${productId}`;
  const cancel = await call('huỷ đơn', 'PATCH', '/admin/orders/' + orderCode, { status: 'cancelled' });
  const [{ stock: after }] = await sql`SELECT stock FROM products WHERE id = ${productId}`;
  check('huỷ đơn nhập lại kho', Number(after) === Number(before) + 2 && cancel.restocked === 2, before + ' → ' + after);
  const cancelRows = await sql`SELECT qty FROM inventory_movements WHERE kind = 'cancel' AND product_id = ${productId} AND note LIKE ${'%' + orderCode + '%'}`;
  check('huỷ đơn ghi sổ kho', cancelRows.length === 1 && Number(cancelRows[0].qty) === 2);
  await call('mở lại đơn đã huỷ bị chặn', 'PATCH', '/admin/orders/' + orderCode, { status: 'confirmed' }, { expect: [409] });
  const voided = await sql`SELECT COUNT(*)::int AS n FROM insurance_policies WHERE order_code = ${orderCode} AND status = 'issued'`;
  check('suất BH chưa kích hoạt của đơn huỷ bị huỷ theo', voided[0].n === 0);

  // ---------- chống bán vượt tồn ----------
  await call('kiểm kê còn 1 túi', 'POST', '/admin/inventory', { productId, kind: 'adjust', qty: 1, note: 'smoke' });
  const buyOne = (key) => fetch(BASE + '/api/orders', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({
      items: [{ id: productId, qty: 1 }], name: 'Smoke Test', phone: '0900000000', email,
      province: 'TP. Hồ Chí Minh', district: 'Quận 1', ward: 'Bến Nghé', detail: '1 Lê Lợi',
      shipping: 'standard', payment: 'cod', idempotencyKey: key,
    }),
  }).then((r) => r.status);
  const race = await Promise.all([buyOne('smoke-race1-' + run), buyOne('smoke-race2-' + run), buyOne('smoke-race3-' + run)]);
  const [{ stock: raceStock }] = await sql`SELECT stock FROM products WHERE id = ${productId}`;
  check('3 khách mua túi cuối cùng lúc → chỉ 1 đơn', race.filter((s) => s === 201).length === 1 && Number(raceStock) === 0, race.join(',') + ' stock=' + raceStock);

  // ---------- phân quyền theo bộ phận ----------
  const adminToken = token;
  const me = await call('admin /auth/me', 'GET', '/auth/me');
  check('admin có quyền nhân viên', me.permissions && me.permissions['nhan-vien'] === 'w');
  const staffEmail = 'smoke-' + run + '-kho@test.local';
  const newStaff = await call('tạo tài khoản kho', 'POST', '/admin/staff', { email: staffEmail, name: 'Kho Smoke', phone: '0900000002', roles: ['warehouse'] });
  check('tạo nhân viên trả mật khẩu 1 lần', newStaff.password && newStaff.password.length >= 10);
  await call('tạo trùng email nhân viên → 409', 'POST', '/admin/staff', { email: staffEmail, name: 'X', roles: ['sales'] }, { expect: [409] });
  await call('admin tự khoá chính mình bị chặn', 'PATCH', '/admin/staff/' + me.user.id, { status: 'locked' }, { expect: [409] });

  const staffLogin = await call('nhân viên kho đăng nhập', 'POST', '/auth/login', { email: staffEmail, password: newStaff.password, audience: 'admin' }, { auth: false });
  staffLogin.token = staffLogin.accessToken;
  token = staffLogin.token;
  const staffMe = await call('kho /auth/me', 'GET', '/auth/me');
  check('kho: quyền tồn kho = thao tác, đơn hàng = chỉ xem', staffMe.isAdmin && staffMe.permissions['ton-kho'] === 'w' && staffMe.permissions['don-hang'] === 'r' && !staffMe.permissions['nhan-vien']);
  await call('kho xem tồn kho', 'GET', '/admin/inventory');
  await call('kho nhập kho', 'POST', '/admin/inventory', { productId, kind: 'import', qty: 5, note: 'smoke kho' });
  await call('kho xem đơn hàng', 'GET', '/admin/orders');
  {
    // Thông báo: kho chỉ thấy thông báo của phân hệ mình được xem (đơn hàng), không thấy khách hàng mới / báo giá.
    const kn = await call('kho xem thông báo', 'GET', '/admin/notifications');
    const kTypes = new Set((kn.items || []).map((n) => n.module));
    check('thông báo: kho thấy đơn hàng mới ' + orderCode, (kn.items || []).some((n) => n.type === 'order.new' && n.title.includes(orderCode)), JSON.stringify(kn).slice(0, 160));
    check('thông báo: kho KHÔNG thấy phân hệ không có quyền (khách hàng, báo giá, công nợ)', !kTypes.has('khach-hang') && !kTypes.has('bao-gia') && !kTypes.has('cong-no'), [...kTypes].join(','));
    await call('kho đánh dấu đã xem thông báo', 'POST', '/admin/notifications/seen', {});
    const kn2 = await call('kho xem lại thông báo', 'GET', '/admin/notifications');
    check('thông báo: sau khi đánh dấu đã xem → 0 chưa đọc', kn2.unread === 0, String(kn2.unread));
  }
  await call('kho đổi trạng thái đơn → 403', 'PATCH', '/admin/orders/' + orderCode, { status: 'completed' }, { expect: [403] });
  await call('kho xác nhận thanh toán → 403', 'PATCH', '/admin/orders/' + orderCode + '/payment', { status: 'paid' }, { expect: [403] });
  await call('kho xem nhân viên → 403', 'GET', '/admin/staff', undefined, { expect: [403] });
  await call('kho tải sao lưu → 403', 'GET', '/admin/export', undefined, { expect: [403] });
  await call('kho sửa banner → 403', 'POST', '/admin/banners', { placement: 'side', title: 'x' }, { expect: [403] });

  token = adminToken;
  {
    const an = await call('admin xem thông báo', 'GET', '/admin/notifications');
    const items = an.items || [];
    check('thông báo: admin thấy khách đăng ký, đơn hàng, đánh giá', ['customer.new', 'order.new', 'review.new'].every((t) => items.some((n) => n.type === t)), items.map((n) => n.type).join(','));
    check('thông báo: đặt lại cùng idempotencyKey không tạo thông báo trùng', items.filter((n) => n.type === 'order.new' && n.title.includes(orderCode)).length === 1);
    check('thông báo: có số chưa đọc', an.unread > 0, String(an.unread));
    const since = await call('admin hỏi thông báo mới theo mốc', 'GET', '/admin/notifications?after=' + (Math.floor(Date.now() / 1000) + 3600));
    check('thông báo: hỏi theo mốc tương lai → rỗng', (since.items || []).length === 0);
    const anon = await fetch(BASE + '/api/admin/notifications');
    check('thông báo: chưa đăng nhập → 401', anon.status === 401, String(anon.status));
  }
  const denied = await call('admin xem nhật ký bị từ chối', 'GET', '/admin/audit?denied=1&q=' + encodeURIComponent(staffEmail));
  check('nhật ký ghi thao tác bị từ chối của kho', (denied.logs || []).length >= 3, JSON.stringify(denied).slice(0, 140));
  const okLogs = await call('admin xem nhật ký', 'GET', '/admin/audit?q=' + encodeURIComponent(staffEmail));
  check('nhật ký ghi đăng nhập + nhập kho', (okLogs.logs || []).some((l) => l.module === 'auth') && (okLogs.logs || []).some((l) => l.module === 'inventory' && l.status === 200));
  let tamperBlocked = false;
  try { await sql`UPDATE audit_logs SET summary = 'sửa' WHERE actor_email = ${staffEmail}`; } catch (_) { tamperBlocked = true; }
  check('không sửa được nhật ký (kể cả bằng SQL)', tamperBlocked);

  const staffId = newStaff.staff && newStaff.staff.id;
  await call('khoá tài khoản kho', 'PATCH', '/admin/staff/' + staffId, { status: 'locked' });
  token = staffLogin.token;
  await call('token cũ của tài khoản bị khoá hết hiệu lực', 'GET', '/admin/inventory', undefined, { expect: [401] });
  await call('tài khoản bị khoá không đăng nhập được', 'POST', '/auth/login', { email: staffEmail, password: newStaff.password }, { expect: [403], auth: false });
  token = adminToken;

  // ---------- JWT + refresh token xoay vòng ----------
  const custEmail = 'smoke-' + run + '-kh@test.local';
  await call('tạo khách thứ hai', 'POST', '/auth/signup', { email: custEmail, password: 'smokepass123', name: 'Khach Smoke', phone: '0900000003' }, { auth: false });
  const shopLogin = await rawAuth('/auth/login', { body: { email: custEmail, password: 'smokepass123' } });
  const cookieLine = (shopLogin.setCookies || []).find((c) => c.startsWith('vc_rt=')) || '';
  check('đăng nhập đặt cookie refresh HttpOnly + SameSite=Strict', /HttpOnly/i.test(cookieLine) && /SameSite=Strict/i.test(cookieLine) && /Path=\/api\/auth/i.test(cookieLine), cookieLine.slice(0, 120));
  check('phản hồi đăng nhập không chứa refresh token', shopLogin.data && !JSON.stringify(shopLogin.data).includes(shopLogin.cookie.split('=')[1] || '@@'));
  const noCsrf = await rawAuth('/auth/refresh', { cookie: shopLogin.cookie, csrf: false });
  check('refresh thiếu header CSRF → 403', noCsrf.status === 403, 'status ' + noCsrf.status);
  const r1 = await rawAuth('/auth/refresh', { cookie: shopLogin.cookie });
  check('refresh cấp access token mới + xoay cookie', r1.status === 200 && r1.data && r1.data.accessToken && r1.cookie && r1.cookie !== shopLogin.cookie, 'status ' + r1.status);
  const graceReuse = await rawAuth('/auth/refresh', { cookie: shopLogin.cookie });
  check('dùng lại refresh cũ ngay sau khi xoay (2 tab) → 409 thử lại', graceReuse.status === 409, 'status ' + graceReuse.status);
  const sessionsList = await (await fetch(BASE + '/api/auth/sessions', { headers: { Authorization: 'Bearer ' + r1.data.accessToken } })).json();
  check('xem danh sách phiên đăng nhập', Array.isArray(sessionsList.sessions) && sessionsList.sessions.some((x) => x.current));
  // Giả lập kẻ gian dùng lại refresh cũ sau thời gian ân hạn → cả phiên bị thu hồi.
  await sql`UPDATE refresh_tokens SET used_at = used_at - 3600 WHERE used_at IS NOT NULL AND session_id IN (SELECT s.id FROM user_sessions s JOIN app_users u ON u.id = s.user_id WHERE u.email = ${custEmail})`;
  const reuse = await rawAuth('/auth/refresh', { cookie: shopLogin.cookie });
  check('dùng lại refresh cũ sau ân hạn → 401', reuse.status === 401, 'status ' + reuse.status);
  const afterReuse = await rawAuth('/auth/refresh', { cookie: r1.cookie });
  check('phát hiện dùng lại → refresh mới nhất cũng bị thu hồi', afterReuse.status === 401, 'status ' + afterReuse.status);
  const meAfter = await fetch(BASE + '/api/auth/sessions', { headers: { Authorization: 'Bearer ' + r1.data.accessToken } });
  check('phát hiện dùng lại → access token của phiên hết hiệu lực', meAfter.status === 401, 'status ' + meAfter.status);
  const reuseAudit = await sql`SELECT COUNT(*)::int AS n FROM audit_logs WHERE actor_email = ${custEmail} AND summary ILIKE ${'%dùng lại%'}`;
  check('nhật ký ghi sự kiện dùng lại refresh token', reuseAudit[0].n >= 1);

  const l2 = await rawAuth('/auth/login', { body: { email: custEmail, password: 'smokepass123' } });
  const l3 = await rawAuth('/auth/login', { body: { email: custEmail, password: 'smokepass123' } });
  const others = await rawAuth('/auth/sessions/revoke-others', { bearer: l3.data.accessToken });
  check('đăng xuất các thiết bị khác', others.status === 200 && others.data && others.data.revoked >= 1, JSON.stringify(others.data));
  const l2Refresh = await rawAuth('/auth/refresh', { cookie: l2.cookie });
  check('thiết bị khác không refresh được nữa', l2Refresh.status === 401, 'status ' + l2Refresh.status);
  const out = await rawAuth('/auth/logout', { cookie: l3.cookie, bearer: l3.data.accessToken });
  check('đăng xuất xoá cookie', out.status === 200 && (out.setCookies || []).some((c) => /^vc_rt=;/.test(c) || /vc_rt=;/.test(c) || /Max-Age=0/i.test(c)));
  const afterLogout = await fetch(BASE + '/api/auth/sessions', { headers: { Authorization: 'Bearer ' + l3.data.accessToken } });
  check('sau đăng xuất access token hết hiệu lực', afterLogout.status === 401, 'status ' + afterLogout.status);

  // ---------- RBAC trong database ----------
  const roleList = await call('admin xem vai trò', 'GET', '/admin/roles');
  check('có đủ vai trò khách sỉ / đại lý / NPP (chưa ai được cấp)', ['wholesale', 'agent', 'distributor'].every((k) => (roleList.roles || []).some((r) => r.key === k && r.kind === 'customer')));
  const custom = await call('tạo vai trò tự đặt', 'POST', '/admin/roles', { label: 'Smoke CSKH ' + run, description: 'smoke', permissions: { 'don-hang': 'r', 'khach-hang': 'w' } });
  await call('sửa bộ quyền vai trò tự đặt', 'PUT', '/admin/roles/' + custom.key, { permissions: { 'don-hang': 'w', 'khach-hang': 'w' } });
  await call('không sửa được Quản trị cấp cao', 'PUT', '/admin/roles/super_admin', { label: 'x' }, { expect: [409] });
  // Quản trị cấp cao sửa được bộ quyền của Quản trị hệ thống — lưu lại đúng bộ đang có để không ảnh hưởng các bài sau.
  // Thêm một phân hệ cũ đã bỏ, giống database thật: trước đây làm nút Lưu báo "Phân hệ không hợp lệ".
  await sql`INSERT INTO role_permissions (role_key, module_key, level) VALUES ('admin', 'chuong-trinh', 'w') ON CONFLICT DO NOTHING`;
  const adminPerms = Object.fromEntries((await sql`SELECT module_key, level FROM role_permissions WHERE role_key = 'admin'`).map((r) => [r.module_key, r.level]));
  await call('Quản trị cấp cao sửa bộ quyền Quản trị hệ thống', 'PUT', '/admin/roles/admin', { permissions: adminPerms });
  await call('mức quyền sai bị từ chối', 'PUT', '/admin/roles/' + custom.key, { permissions: { 'don-hang': 'x' } }, { expect: [400] });
  const multiEmail = 'smoke-' + run + '-ketoan@test.local';
  const multi = await call('tạo nhân viên kiêm 2 vai trò', 'POST', '/admin/staff', { email: multiEmail, name: 'Ke toan kho', roles: ['accountant', custom.key] });
  const multiLogin = await call('nhân viên kiêm nhiệm đăng nhập', 'POST', '/auth/login', { email: multiEmail, password: multi.password, audience: 'admin' }, { auth: false });
  token = multiLogin.accessToken;
  const multiMe = await call('kiêm nhiệm /auth/me', 'GET', '/auth/me');
  check('quyền = tổng hợp các vai trò (thanh toán + đơn hàng sửa)', multiMe.permissions && multiMe.permissions['thanh-toan'] === 'w' && multiMe.permissions['don-hang'] === 'w' && (multiMe.user.roles || []).length >= 2, JSON.stringify(multiMe.permissions || {}).slice(0, 140));
  await call('nhân viên không phải quản trị sửa vai trò → 403', 'PUT', '/admin/roles/' + custom.key, { label: 'hack' }, { expect: [403] });
  await call('nhân viên không tự cấp vai trò quản trị → 403', 'PATCH', '/admin/staff/' + multi.staff.id, { roles: ['admin'] }, { expect: [403] });
  token = adminToken;
  await call('xoá vai trò đang có người dùng bị chặn', 'DELETE', '/admin/roles/' + custom.key, undefined, { expect: [409] });
  const revoked = await call('thu hồi phiên của nhân viên', 'POST', '/admin/staff/' + multi.staff.id + '/revoke-sessions', {});
  check('thu hồi ≥1 phiên', revoked.revoked >= 1);
  token = multiLogin.accessToken;
  await call('token của nhân viên bị thu hồi → 401', 'GET', '/auth/sessions', undefined, { expect: [401] });
  token = adminToken;
  await call('gỡ vai trò nhân viên kiêm nhiệm', 'PATCH', '/admin/staff/' + multi.staff.id, { roles: [] });
  await call('xoá vai trò tự đặt', 'DELETE', '/admin/roles/' + custom.key);
  await call('không xoá được vai trò hệ thống', 'DELETE', '/admin/roles/sales', undefined, { expect: [409] });

  // ---------- hồ sơ khách hàng & sổ địa chỉ (GĐ2) ----------
  const c3Email = 'smoke-' + run + '-hoso@test.local';
  const c3 = await call('tạo khách hồ sơ', 'POST', '/auth/signup', { email: c3Email, password: 'smokepass123', name: 'Ho So Smoke', phone: '0900000004' }, { auth: false });
  token = c3.accessToken;
  const prof = await call('xem hồ sơ của tôi', 'GET', '/account/profile');
  check('khách mới mặc định là cá nhân, chưa có địa chỉ', prof.profile && prof.profile.type === 'individual' && prof.addresses.length === 0);
  await call('doanh nghiệp thiếu tên DN → 400', 'PUT', '/account/profile', { name: 'Ho So Smoke', customerType: 'business' }, { expect: [400] });
  await call('MST sai định dạng → 400', 'PUT', '/account/profile', { name: 'Ho So Smoke', taxCode: '12345' }, { expect: [400] });
  await call('SĐT sai → 400', 'PUT', '/account/profile', { name: 'Ho So Smoke', phone: '12345' }, { expect: [400] });
  await call('khách tự đặt mình là đại lý bị bỏ qua', 'PUT', '/account/profile', { name: 'Ho So Smoke', customerType: 'agent', companyName: 'x' });
  const [{ customer_type: selfType }] = await sql`SELECT customer_type FROM app_users WHERE email = ${c3Email}`;
  const [{ n: agentRoles }] = await sql`SELECT COUNT(*)::int AS n FROM user_roles ur JOIN app_users u ON u.id = ur.user_id WHERE u.email = ${c3Email} AND ur.role_key = 'agent'`;
  check('không thể tự nâng thành đại lý', selfType === 'individual' && agentRoles === 0, selfType + ' / ' + agentRoles);
  const biz = await call('khai báo doanh nghiệp + MST', 'PUT', '/account/profile', { name: 'Ho So Smoke', phone: '0912 345 678', customerType: 'business', companyName: 'Cty Smoke', taxCode: '0311243171-001' });
  check('lưu loại khách doanh nghiệp + MST chi nhánh + chuẩn hoá SĐT', biz.profile && biz.profile.type === 'business' && biz.profile.taxCode === '0311243171-001' && biz.profile.phone === '0912345678');

  const addrIn = { recipient: 'Nguyen Van A', phone: '0901234567', province: 'TP. Hồ Chí Minh', district: 'Quận 1', ward: 'Bến Nghé', detail: '1 Lê Lợi' };
  const a1 = await call('thêm địa chỉ đầu tiên', 'POST', '/account/addresses', addrIn);
  check('địa chỉ đầu tiên tự thành mặc định', a1.addresses && a1.addresses.length === 1 && a1.addresses[0].isDefault);
  const a2 = await call('thêm địa chỉ thứ hai làm mặc định', 'POST', '/account/addresses', { ...addrIn, detail: '2 Nguyễn Huệ', label: 'Công ty', isDefault: true });
  const defaults = (a2.addresses || []).filter((x) => x.isDefault);
  check('chỉ 1 địa chỉ mặc định', defaults.length === 1 && defaults[0].detail === '2 Nguyễn Huệ');
  await call('địa chỉ thiếu phường → 400', 'POST', '/account/addresses', { ...addrIn, ward: '' }, { expect: [400] });
  const second = defaults[0];
  const afterDel = await call('xoá địa chỉ mặc định', 'DELETE', '/account/addresses/' + second.id);
  check('xoá mặc định → địa chỉ còn lại thành mặc định', afterDel.addresses && afterDel.addresses.length === 1 && afterDel.addresses[0].isDefault);
  const keepId = afterDel.addresses[0].id;
  token = adminToken;
  await call('khách khác không sửa được địa chỉ người khác → 404', 'PUT', '/account/addresses/' + keepId, addrIn, { expect: [404] });
  token = c3.accessToken;

  await call('đổi mật khẩu sai mật khẩu cũ → 400', 'POST', '/account/password', { currentPassword: 'khongphai1', newPassword: 'matkhaumoi123' }, { expect: [400] });
  const otherDevice = await rawAuth('/auth/login', { body: { email: c3Email, password: 'smokepass123' } });
  const pw = await call('đổi mật khẩu', 'POST', '/account/password', { currentPassword: 'smokepass123', newPassword: 'matkhaumoi123' });
  check('đổi mật khẩu đăng xuất thiết bị khác', pw.revokedSessions >= 1);
  const otherRefresh = await rawAuth('/auth/refresh', { cookie: otherDevice.cookie });
  check('thiết bị khác hết phiên sau đổi mật khẩu', otherRefresh.status === 401, 'status ' + otherRefresh.status);
  await call('phiên hiện tại vẫn dùng được', 'GET', '/account/profile');
  await call('mật khẩu cũ không còn đăng nhập được', 'POST', '/auth/login', { email: c3Email, password: 'smokepass123' }, { expect: [401], auth: false });

  // admin
  token = adminToken;
  const bizList = await call('admin lọc khách doanh nghiệp', 'GET', '/admin/customers?type=business&q=' + encodeURIComponent(c3Email));
  check('lọc doanh nghiệp thấy khách vừa khai', (bizList.customers || []).some((x) => x.email === c3Email && x.type === 'business' && x.taxCode === '0311243171-001'));
  const indList = await call('admin lọc khách cá nhân', 'GET', '/admin/customers?type=individual&q=' + encodeURIComponent(c3Email));
  check('khách doanh nghiệp không lẫn vào lọc cá nhân', !(indList.customers || []).some((x) => x.email === c3Email));
  const c3Id = (bizList.customers || [])[0] && bizList.customers[0].id;
  const detail = await call('admin xem hồ sơ chi tiết', 'GET', '/admin/customers/' + c3Id);
  check('hồ sơ chi tiết có sổ địa chỉ + lịch sử đơn', detail.customer && detail.addresses.length === 1 && Array.isArray(detail.orders));
  await call('admin ghi chú nội bộ', 'PATCH', '/admin/customers/' + c3Id, { adminNote: 'Khách VIP smoke' });
  const c3Login = await call('khách đăng nhập mật khẩu mới', 'POST', '/auth/login', { email: c3Email, password: 'matkhaumoi123' }, { auth: false });
  token = c3Login.accessToken;
  const c3View = await call('khách xem lại hồ sơ', 'GET', '/account/profile');
  check('khách không thấy ghi chú nội bộ', !JSON.stringify(c3View).includes('VIP smoke'));
  token = adminToken;
  const locked = await call('admin khoá tài khoản khách', 'PATCH', '/admin/customers/' + c3Id, { status: 'locked' });
  check('khoá khách → thu hồi phiên', locked.revokedSessions >= 1 && locked.customer.status === 'locked');
  token = c3Login.accessToken;
  await call('khách bị khoá: token cũ hết hiệu lực', 'GET', '/account/profile', undefined, { expect: [401] });
  await call('khách bị khoá không đăng nhập được', 'POST', '/auth/login', { email: c3Email, password: 'matkhaumoi123' }, { expect: [403], auth: false });
  token = adminToken;
  await call('admin mở khoá khách', 'PATCH', '/admin/customers/' + c3Id, { status: 'active' });
  await call('khách được mở khoá đăng nhập lại được', 'POST', '/auth/login', { email: c3Email, password: 'matkhaumoi123' }, { auth: false });
  const lockedList = await call('admin lọc đã khoá', 'GET', '/admin/customers?status=locked&q=' + encodeURIComponent(c3Email));
  check('lọc trạng thái đã khoá không còn khách vừa mở', !(lockedList.customers || []).length);
  await call('khoá nhân viên qua mục Khách hàng bị chặn', 'PATCH', '/admin/customers/' + staffId, { status: 'active' }, { expect: [409] });
  token = staffLogin.token;
  await call('nhân viên không có quyền sửa khách → 401/403', 'PATCH', '/admin/customers/' + c3Id, { adminNote: 'x' }, { expect: [401, 403] });
  token = adminToken;

  // ---------- hồ sơ đối tác: đăng ký, duyệt, từ chối, thu hồi (GĐ2 mục 3) ----------
  const pEmail = 'smoke-' + run + '-doitac@test.local';
  const pUser = await call('tạo khách nộp hồ sơ đối tác', 'POST', '/auth/signup', { email: pEmail, password: 'smokepass123', name: 'Doi Tac Smoke', phone: '0900000005' }, { auth: false });
  const appIn = {
    requestedType: 'agent', legalName: 'Hộ KD Smoke', storeName: 'Tạp hoá Smoke', representative: 'Doi Tac Smoke', phone: '0912 000 005',
    email: pEmail, businessAddress: '12 Lê Lợi, Bến Nghé', province: 'TP. Hồ Chí Minh', taxCode: '', businessArea: 'Quận 1', demand: 'Nhập ST25 túi 5kg mỗi tuần', monthlyKg: '500',
  };
  token = '';
  await call('chưa đăng nhập không nộp được hồ sơ', 'POST', '/partner-applications', appIn, { expect: [401] });
  token = pUser.accessToken;
  await call('hồ sơ thiếu nhu cầu → 400', 'POST', '/partner-applications', { ...appIn, demand: '' }, { expect: [400] });
  await call('hồ sơ MST sai → 400', 'POST', '/partner-applications', { ...appIn, taxCode: '123' }, { expect: [400] });
  await call('loại hình không hợp lệ → 400', 'POST', '/partner-applications', { ...appIn, requestedType: 'admin' }, { expect: [400] });
  const app1 = await call('nộp hồ sơ đại lý', 'POST', '/partner-applications', appIn, { expect: [201] });
  check('hồ sơ ở trạng thái chờ duyệt, SĐT chuẩn hoá', app1.application && app1.application.status === 'pending' && app1.application.phone === '0912000005');
  await call('nộp trùng khi đang chờ duyệt → 409', 'POST', '/partner-applications', { ...appIn, requestedType: 'wholesale' }, { expect: [409] });
  const [{ n: rolesBefore }] = await sql`SELECT COUNT(*)::int AS n FROM user_roles ur JOIN app_users u ON u.id = ur.user_id WHERE u.email = ${pEmail} AND ur.role_key IN ('agent','wholesale','distributor')`;
  check('chưa duyệt thì chưa có quyền đối tác', rolesBefore === 0);
  const cancelled = await call('khách rút hồ sơ', 'POST', '/partner-applications/' + app1.application.id + '/cancel', {});
  check('hồ sơ đã rút chuyển sang Đã huỷ', cancelled.applications[0].status === 'cancelled');
  const app2 = await call('nộp lại hồ sơ đại lý', 'POST', '/partner-applications', appIn, { expect: [201] });

  token = staffLogin.token;
  await call('nhân viên kho không xem được hồ sơ đối tác → 403', 'GET', '/admin/partner-applications', undefined, { expect: [401, 403] });
  token = adminToken;
  const pendingList = await call('admin xem hồ sơ chờ duyệt', 'GET', '/admin/partner-applications?status=pending&q=' + encodeURIComponent(app2.application.code));
  check('danh sách có hồ sơ vừa nộp + đếm theo trạng thái', (pendingList.applications || []).some((a) => a.code === app2.application.code) && pendingList.counts.pending >= 1);
  await call('từ chối không ghi lý do → 400', 'POST', '/admin/partner-applications/' + app2.application.id + '/reject', { reviewNote: '' }, { expect: [400] });
  await call('admin ghi chú nội bộ hồ sơ', 'PATCH', '/admin/partner-applications/' + app2.application.id, { adminNote: 'Ghi chu noi bo smoke' });
  const approvedRes = await call('admin duyệt hồ sơ, đổi sang nhà phân phối + tạo mục đại lý', 'POST', '/admin/partner-applications/' + app2.application.id + '/approve',
    { type: 'distributor', reviewNote: 'Chào mừng hợp tác', createListing: true });
  check('hồ sơ đã duyệt với hình thức admin chọn', approvedRes.application.status === 'approved' && approvedRes.application.approvedType === 'distributor');
  check('tạo mục đại lý ẨN liên kết với hồ sơ', approvedRes.listing && approvedRes.listing.isPublic === false);
  await call('duyệt lại hồ sơ đã duyệt → 409', 'POST', '/admin/partner-applications/' + app2.application.id + '/approve', {}, { expect: [409] });
  const [{ n: distRole }] = await sql`SELECT COUNT(*)::int AS n FROM user_roles ur JOIN app_users u ON u.id = ur.user_id WHERE u.email = ${pEmail} AND ur.role_key = 'distributor'`;
  check('tài khoản người nộp được cấp vai trò nhà phân phối', distRole === 1);
  const pDetail = await call('admin xem khách sau duyệt', 'GET', '/admin/customers?q=' + encodeURIComponent(pEmail));
  check('loại khách hiển thị Nhà phân phối', (pDetail.customers || [])[0] && pDetail.customers[0].type === 'distributor');
  const publicDealers = await call('trang Đại lý công khai', 'GET', '/dealers', undefined, { auth: false });
  check('mục đại lý mới tạo chưa hiện công khai', !(publicDealers.dealers || []).some((d) => d.name === 'Tạp hoá Smoke'));

  token = pUser.accessToken;
  const myApps = await call('khách xem hồ sơ của mình', 'GET', '/partner-applications/mine');
  const myApp2 = (myApps.applications || []).find((a) => a.code === app2.application.code) || {};
  check('khách thấy kết quả duyệt + phản hồi, không thấy ghi chú nội bộ',
    myApp2.status === 'approved' && myApp2.reviewNote === 'Chào mừng hợp tác' && !JSON.stringify(myApps).includes('noi bo smoke') && myApps.partnerRoles.some((r) => r.key === 'distributor'));
  await call('đã là nhà phân phối thì không nộp lại cùng loại → 409', 'POST', '/partner-applications', { ...appIn, requestedType: 'distributor' }, { expect: [409] });
  const app3 = await call('nộp thêm hồ sơ khách sỉ', 'POST', '/partner-applications', { ...appIn, requestedType: 'wholesale' }, { expect: [201] });

  token = adminToken;
  const rejected = await call('admin từ chối hồ sơ khách sỉ', 'POST', '/admin/partner-applications/' + app3.application.id + '/reject', { reviewNote: 'Chưa đủ thông tin sản lượng' });
  check('hồ sơ bị từ chối', rejected.application.status === 'rejected');
  await call('thu hồi không ghi lý do → 400', 'POST', '/admin/partner-applications/' + app2.application.id + '/revoke', { reviewNote: '' }, { expect: [400] });
  const revokedApp = await call('admin thu hồi quyền nhà phân phối', 'POST', '/admin/partner-applications/' + app2.application.id + '/revoke', { reviewNote: 'Ngừng hợp tác smoke' });
  check('thu hồi: hồ sơ Đã thu hồi, mục đại lý vẫn giữ (ẩn)', revokedApp.application.status === 'revoked' && revokedApp.listing && revokedApp.listing.isPublic === false);
  const [{ n: distAfter }] = await sql`SELECT COUNT(*)::int AS n FROM user_roles ur JOIN app_users u ON u.id = ur.user_id WHERE u.email = ${pEmail} AND ur.role_key = 'distributor'`;
  const [{ n: custAfter }] = await sql`SELECT COUNT(*)::int AS n FROM user_roles ur JOIN app_users u ON u.id = ur.user_id WHERE u.email = ${pEmail} AND ur.role_key = 'customer'`;
  check('thu hồi gỡ vai trò đối tác, vẫn giữ quyền mua hàng', distAfter === 0 && custAfter === 1);
  const audit = await sql`SELECT action FROM audit_logs WHERE target = ${app2.application.id} AND action IN ('Duyệt hồ sơ đối tác', 'Thu hồi quyền đối tác')`;
  check('duyệt / thu hồi được ghi nhật ký', audit.length >= 2, audit.length + ' dòng');

  // ---------- bảng giá sỉ & giá riêng (GĐ4 mục 2) ----------
  token = adminToken;
  const siProductId = 'smoke-' + run + '-si';
  await call('tạo sản phẩm cho bảng giá', 'POST', '/admin/products', {
    id: siProductId, name: 'Gạo Sỉ Smoke ' + run, categorySlug: 'gao-dac-san', price: 200000, stock: 1000, weightKg: 5, short: 'Túi 5kg', description: 'Kiểm thử giá sỉ', thumb: (upload && upload.url) || '/images/logo.png',
  });
  const orderBody = (items, extra = {}) => ({
    items, name: 'Si Smoke', phone: '0900000006', province: 'TP. Hồ Chí Minh', district: 'Quận 1', ward: 'Bến Nghé', detail: '1 Lê Lợi',
    shipping: 'standard', payment: 'cod', ...extra,
  });
  const siEmail = 'smoke-' + run + '-si@test.local';
  const siUser = await call('tạo khách sỉ', 'POST', '/auth/signup', { email: siEmail, password: 'smokepass123', name: 'Khach Si Smoke', phone: '0900000006' }, { auth: false });
  const [{ id: siUserId }] = await sql`SELECT id FROM app_users WHERE email = ${siEmail}`;
  const retEmail = 'smoke-' + run + '-le@test.local';
  const retUser = await call('tạo khách lẻ', 'POST', '/auth/signup', { email: retEmail, password: 'smokepass123', name: 'Khach Le Smoke', phone: '0900000007' }, { auth: false });

  // Giá sỉ công khai trên web
  const wsBefore = await sql`SELECT value, updated_at, updated_by FROM app_settings WHERE key = 'wholesale'`;
  const ws = await call('admin xem giá sỉ công khai', 'GET', '/admin/wholesale-prices');
  const wsBody = { ...ws.wholesale, items: [{ group: 'gao', name: 'Smoke gạo ' + run, price: 12345, tons: 1652.5, productId: siProductId }] };
  await call('giá sỉ công khai: số tấn âm → 422', 'PUT', '/admin/wholesale-prices', { ...wsBody, items: [{ ...wsBody.items[0], tons: -1 }] }, { expect: [422] });
  await call('giá sỉ công khai: giá 0 → 422', 'PUT', '/admin/wholesale-prices', { ...wsBody, items: [{ ...wsBody.items[0], price: 0 }] }, { expect: [422] });
  await call('giá sỉ công khai: ngày sai → 422', 'PUT', '/admin/wholesale-prices', { ...wsBody, date: '2027-02-31' }, { expect: [422] });
  await call('giá sỉ công khai: sản phẩm không tồn tại → 422', 'PUT', '/admin/wholesale-prices', { ...wsBody, items: [{ ...wsBody.items[0], productId: 'khong-co' }] }, { expect: [422] });
  await call('admin lưu giá sỉ công khai', 'PUT', '/admin/wholesale-prices', wsBody);
  const wsPublic = await call('khách xem giá sỉ công khai', 'GET', '/pricing/wholesale', undefined, { auth: false });
  check('giá sỉ công khai đúng giá vừa lưu', wsPublic.wholesale.items.length === 1 && wsPublic.wholesale.items[0].price === 12345 && wsPublic.wholesale.items[0].tons === 1652.5, JSON.stringify(wsPublic).slice(0, 200));
  // Đặt mua sỉ theo tấn
  const wsAdmin = token;
  const wsLine = 'Smoke gạo ' + run;
  const wsOrder = { lines: [{ line: wsLine, tons: 2.5, price: 12345 }], contactName: 'Khach Si Smoke', phone: '0900000007', province: 'Long An', district: 'Tân An', ward: 'Phường 1', detail: 'Kho số 1', payment: 'cod', idempotencyKey: 'smoke-' + run };
  const wsLeft = async () => (await (await fetch(BASE + '/api/pricing/wholesale')).json()).wholesale.items[0].tons;
  const wsInv = await call('kho: tồn kho có lúa, gạo theo tấn', 'GET', '/admin/inventory');
  check('kho: số tấn khớp bảng giá sỉ', JSON.stringify(wsInv.bulk.map((x) => [x.name, x.tons, x.price])) === JSON.stringify((await call('bảng giá sỉ để so', 'GET', '/admin/wholesale-prices')).wholesale.items.map((x) => [x.name, x.tons, x.price])));
  const wsPost = (label, patch, expect) => call('đặt sỉ: ' + label, 'POST', '/pricing/wholesale/order', { ...wsOrder, idempotencyKey: 'x-' + label + run, ...patch }, { expect: [expect] });
  await call('đặt sỉ chưa đăng nhập → 401', 'POST', '/pricing/wholesale/order', wsOrder, { auth: false, expect: [401] });
  token = retUser.accessToken;
  await wsPost('dưới mức tối thiểu → 409', { lines: [{ line: wsLine, tons: 0.5, price: 12345 }] }, 409);
  await wsPost('quá tồn → 409', { lines: [{ line: wsLine, tons: 1652.501, price: 12345 }] }, 409);
  await wsPost('giá cũ → 409', { lines: [{ line: wsLine, tons: 1, price: 1 }] }, 409);
  await wsPost('số tấn không phải số → 409', { lines: [{ line: wsLine, tons: 'abc', price: 12345 }] }, 409);
  await wsPost('hàng không có trong bảng → 409', { lines: [{ line: 'khong-co', tons: 1, price: 1 }] }, 409);
  await wsPost('một loại chọn hai lần → 400', { lines: [wsOrder.lines[0], wsOrder.lines[0]] }, 400);
  await wsPost('thiếu địa chỉ → 400', { detail: '' }, 400);
  await wsPost('chưa chọn thanh toán → 400', { payment: '' }, 400);
  await wsPost('không có hạn mức công nợ → bị chặn', { payment: 'credit' }, 403);
  const wsDone = await call('khách đặt sỉ 2,5 tấn', 'POST', '/pricing/wholesale/order', wsOrder);
  const wsAgain = await call('đặt sỉ bấm hai lần → cùng một đơn', 'POST', '/pricing/wholesale/order', wsOrder);
  check('bấm hai lần không tạo đơn mới', wsAgain.duplicate === true && wsAgain.code === wsDone.code);
  const wsView = await call('khách xem đơn sỉ', 'GET', '/orders/' + wsDone.code);
  check('đơn sỉ đúng tiền, đúng kg, không có bảo hiểm', wsView.order.total === 30862500 && wsView.order.orderType === 'b2b' && wsView.order.items[0].qty === 2500 && wsView.order.items[0].unit === 'kg'
    && !(wsView.order.insurance || []).length && !wsView.order.insuranceOffer, JSON.stringify(wsView).slice(0, 300));
  check('đơn chờ xác nhận chưa trừ tồn sỉ', (await wsLeft()) === 1652.5);
  token = wsAdmin;
  const wsList = await call('admin thấy đơn sỉ', 'GET', '/admin/orders?q=' + wsDone.code);
  check('admin thấy loại hàng và số tấn', wsList.orders[0].linesText === wsLine + ' × 2,5 tấn', wsList.orders[0].linesText);
  const wsOpened = await call('admin mở bảng giá trước khi xác nhận đơn', 'GET', '/admin/wholesale-prices');
  const wsSt = (status) => call('đơn sỉ → ' + status, 'PATCH', '/admin/orders/' + wsDone.code, { status });
  await wsSt('confirmed');
  check('xác nhận đơn → trừ 2,5 tấn', (await wsLeft()) === 1650);
  await call('admin lưu bảng giá mở từ trước khi có đơn', 'PUT', '/admin/wholesale-prices', { ...wsOpened.wholesale, items: [{ ...wsOpened.wholesale.items[0], price: 13000 }] });
  check('lưu đè không làm mất số đã trừ', (await wsLeft()) === 1650);
  const wsFresh = await call('admin mở lại bảng giá', 'GET', '/admin/wholesale-prices');
  await call('admin nhập tồn mới', 'PUT', '/admin/wholesale-prices', { ...wsFresh.wholesale, items: [{ ...wsFresh.wholesale.items[0], tons: 1000 }] });
  check('tồn mới đúng số vừa nhập', (await wsLeft()) === 1000);
  const wsPolicies = await sql`SELECT COUNT(*)::int AS n FROM insurance_policies WHERE order_code = ${wsDone.code}`;
  check('đơn sỉ không tự cấp suất bảo hiểm', wsPolicies[0].n === 0);
  await wsSt('cancelled');
  check('huỷ đơn đã xác nhận → cộng lại 2,5 tấn', (await wsLeft()) === 1002.5);
  await call('admin tắt giá sỉ công khai', 'PUT', '/admin/wholesale-prices', { ...wsBody, enabled: false });
  const wsOff = await call('tắt → web không trả giá', 'GET', '/pricing/wholesale', undefined, { auth: false });
  check('tắt giá sỉ → danh sách rỗng', wsOff.wholesale.enabled === false && wsOff.wholesale.items.length === 0, JSON.stringify(wsOff));
  await sql`DELETE FROM app_settings WHERE key = 'wholesale'`;
  if (wsBefore.length) await sql`INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ('wholesale', ${wsBefore[0].value}, ${wsBefore[0].updated_at}, ${wsBefore[0].updated_by})`;
  await call('bảng giá bật nhưng chưa chọn nhóm → 400', 'POST', '/admin/price-lists', { name: 'Smoke bảng giá ' + run, status: 'active', items: [{ productId: siProductId, minKg: 0, unitPrice: 190000 }] }, { expect: [400] });
  await call('bảng giá trùng ngưỡng → 400', 'POST', '/admin/price-lists', { name: 'Smoke bảng giá ' + run, groups: ['wholesale'], items: [{ productId: siProductId, minKg: 0, unitPrice: 190000 }, { productId: siProductId, minKg: 0, unitPrice: 180000 }] }, { expect: [400] });
  await call('bảng giá đơn giá 0 → 400', 'POST', '/admin/price-lists', { name: 'Smoke bảng giá ' + run, groups: ['wholesale'], items: [{ productId: siProductId, minKg: 0, unitPrice: 0 }] }, { expect: [400] });
  await call('bảng giá sản phẩm không tồn tại → 400', 'POST', '/admin/price-lists', { name: 'Smoke bảng giá ' + run, groups: ['wholesale'], items: [{ productId: 'khong-co', minKg: 0, unitPrice: 1000 }] }, { expect: [400] });
  const plBody = {
    name: 'Smoke bảng giá ' + run, groups: ['wholesale'], status: 'active',
    items: [{ productId: siProductId, minKg: 0, unitPrice: 190000 }, { productId: siProductId, minKg: 50, unitPrice: 175000 }],
  };
  const pl = await call('admin tạo bảng giá sỉ 2 bậc', 'POST', '/admin/price-lists', plBody);
  const plId = pl.priceList && pl.priceList.id;
  check('bảng giá đang áp dụng, 2 mức', pl.priceList && pl.priceList.effective === 'live' && pl.items.length === 2);
  token = staffLogin.token;
  await call('nhân viên kho không xem được bảng giá → 403', 'GET', '/admin/price-lists', undefined, { expect: [401, 403] });

  token = siUser.accessToken;
  const beforeRole = await call('khách chưa được duyệt: xem giá', 'GET', '/pricing/products?ids=' + siProductId);
  check('chưa thuộc nhóm khách sỉ thì không thấy bảng giá', beforeRole.partner === false && !beforeRole.products[siProductId]);
  await sql`INSERT INTO user_roles (user_id, role_key, granted_at) VALUES (${siUserId}, 'wholesale', 0) ON CONFLICT DO NOTHING`;
  const siPrices = await call('khách sỉ xem bậc giá', 'GET', '/pricing/products?ids=' + siProductId);
  check('khách sỉ thấy 2 bậc giá', siPrices.partner === true && siPrices.products[siProductId] && siPrices.products[siProductId].tiers.length === 2);
  const q1 = await call('báo giá 2 túi (10kg)', 'POST', '/pricing/quote', { items: [{ id: siProductId, qty: 2 }] });
  check('10kg → bậc 0kg 190.000', q1.lines[0].unitPrice === 190000 && q1.lines[0].source === 'price_list');
  const q2 = await call('báo giá 10 túi (50kg)', 'POST', '/pricing/quote', { items: [{ id: siProductId, qty: 10 }] });
  check('50kg → bậc 50kg 175.000', q2.lines[0].unitPrice === 175000 && q2.subtotal === 1750000);
  const q3 = await call('khách sỉ đặt được trên 99 túi', 'POST', '/pricing/quote', { items: [{ id: siProductId, qty: 150 }] });
  check('khách sỉ: giới hạn 9999 túi, 150 túi giữ nguyên', q3.maxQty === 9999 && q3.lines[0].qty === 150);
  await call('đơn giá sỉ kèm mã giảm giá → 422', 'POST', '/orders', orderBody([{ id: siProductId, qty: 10 }], { voucher: 'VC10' }), { expect: [422] });
  const price50 = 'smoke-' + run + '-o-si';
  const siOrder = await call('khách sỉ đặt 10 túi', 'POST', '/orders', orderBody([{ id: siProductId, qty: 10, price: 1 }], { idempotencyKey: price50 }));
  const [siItem] = await sql`SELECT i.price, i.price_source, i.retail_price, o.subtotal FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.code = ${siOrder.order.code}`;
  check('đơn lưu giá sỉ do server tính (bỏ qua giá client gửi)', Number(siItem.price) === 175000 && siItem.price_source === 'price_list' && Number(siItem.retail_price) === 200000 && Number(siItem.subtotal) === 1750000, JSON.stringify(siItem));

  token = retUser.accessToken;
  const rq = await call('khách lẻ báo giá cùng sản phẩm', 'POST', '/pricing/quote', { items: [{ id: siProductId, qty: 150 }] });
  check('khách lẻ: giá lẻ, tối đa 99 túi', rq.lines[0].unitPrice === 200000 && rq.lines[0].source === 'retail' && rq.lines[0].qty === 99 && rq.maxQty === 99);

  token = adminToken;
  await call('giá riêng cho tài khoản nhân viên bị chặn', 'POST', '/admin/customer-prices', { email: staffEmail, productId: siProductId, unitPrice: 160000 }, { expect: [409] });
  const cp = await call('admin đặt giá riêng cho khách sỉ', 'POST', '/admin/customer-prices', { email: siEmail, productId: siProductId, unitPrice: 165000, note: 'HĐ smoke' }, { expect: [201] });
  token = siUser.accessToken;
  const q4 = await call('báo giá có giá riêng', 'POST', '/pricing/quote', { items: [{ id: siProductId, qty: 2 }] });
  check('giá riêng được ưu tiên hơn bảng giá', q4.lines[0].unitPrice === 165000 && q4.lines[0].source === 'customer');
  token = adminToken;
  await call('admin kết thúc giá riêng', 'POST', '/admin/customer-prices/' + cp.customerPrice.id + '/end', {});
  await call('kết thúc lần 2 → 404', 'POST', '/admin/customer-prices/' + cp.customerPrice.id + '/end', {}, { expect: [404] });
  await call('admin tắt bảng giá', 'PUT', '/admin/price-lists/' + plId, { ...plBody, status: 'inactive' });
  token = siUser.accessToken;
  const q5 = await call('báo giá sau khi tắt bảng giá', 'POST', '/pricing/quote', { items: [{ id: siProductId, qty: 10 }] });
  check('hết giá riêng + bảng giá tắt → về giá lẻ', q5.lines[0].unitPrice === 200000 && q5.lines[0].source === 'retail');
  token = adminToken;
  await call('admin hẹn giờ bảng giá (tương lai)', 'PUT', '/admin/price-lists/' + plId, { ...plBody, startsAt: Math.floor(Date.now() / 1000) + 86400 });
  token = siUser.accessToken;
  const q6 = await call('báo giá khi bảng giá chưa tới ngày', 'POST', '/pricing/quote', { items: [{ id: siProductId, qty: 10 }] });
  check('bảng giá chưa tới ngày áp dụng thì chưa tính', q6.lines[0].source === 'retail');
  token = adminToken;
  const audit2 = await sql`SELECT action FROM audit_logs WHERE module = 'price-lists' AND target = ${plId}`;
  check('sửa bảng giá được ghi nhật ký', audit2.length >= 2, audit2.length + ' dòng');

  // ---------- đơn B2B & yêu cầu báo giá (GĐ4 mục 3) ----------
  const [siOrderRow] = await sql`SELECT order_type FROM orders WHERE code = ${siOrder.order.code}`;
  check('đơn có giá sỉ được gắn loại b2b', siOrderRow.order_type === 'b2b' && siOrder.order.orderType === 'b2b', JSON.stringify(siOrderRow));
  const rfqBase = {
    contactName: 'Le Smoke', phone: '0900000007', email: retEmail, companyName: 'Bếp ăn Smoke', province: 'TP. Hồ Chí Minh', district: 'Quận 12', ward: 'Tân Thới Hiệp', detail: '12 Đường Smoke', note: 'Cần giao trước 7h',
  };
  token = retUser.accessToken;
  await call('RFQ không có sản phẩm → 400', 'POST', '/quotations', { ...rfqBase, items: [] }, { expect: [400] });
  await call('RFQ SĐT sai → 400', 'POST', '/quotations', { ...rfqBase, phone: '12', items: [{ id: siProductId, qty: 100 }] }, { expect: [400] });
  await call('RFQ ngày cần hàng ở quá khứ → 400', 'POST', '/quotations', { ...rfqBase, desiredDate: '2020-01-01', items: [{ id: siProductId, qty: 100 }] }, { expect: [400] });
  await call('RFQ sản phẩm không tồn tại → 409', 'POST', '/quotations', { ...rfqBase, items: [{ id: 'khong-co', qty: 5 }] }, { expect: [409] });
  await call('RFQ chưa đăng nhập → 401', 'POST', '/quotations', { ...rfqBase, items: [{ id: siProductId, qty: 5 }] }, { expect: [401], auth: false });
  const rfq = await call('khách lẻ gửi yêu cầu báo giá 120 túi', 'POST', '/quotations', { ...rfqBase, items: [{ id: siProductId, qty: 120, price: 1 }] }, { expect: [201] });
  const rq1 = rfq.quotation || {};
  check('RFQ: mã BQ, chờ tiếp nhận, chưa có giá', /^BQ/.test(rq1.code || '') && rq1.status === 'requested' && rq1.total === null && rq1.items[0].unitPrice === null && rq1.items[0].qty === 120, JSON.stringify(rq1).slice(0, 200));
  const myRfqs = await call('khách xem danh sách báo giá', 'GET', '/quotations');
  check('RFQ có trong danh sách của khách', (myRfqs.quotations || []).some((x) => x.code === rq1.code));
  await call('đồng ý khi chưa có báo giá → 409', 'POST', '/quotations/' + rq1.code + '/accept', { revision: 0, payment: 'cod' }, { expect: [409] });
  token = siUser.accessToken;
  await call('khách khác xem RFQ → 404', 'GET', '/quotations/' + rq1.code, undefined, { expect: [404] });
  await call('khách khác đồng ý RFQ → 404', 'POST', '/quotations/' + rq1.code + '/accept', { revision: 0, payment: 'cod' }, { expect: [404] });
  token = staffLogin.token;
  await call('nhân viên kho không xem được báo giá → 403', 'GET', '/admin/quotations', undefined, { expect: [401, 403] });

  token = adminToken;
  const aList = await call('admin xem RFQ chờ tiếp nhận', 'GET', '/admin/quotations?status=requested');
  check('admin thấy RFQ mới', (aList.quotations || []).some((x) => x.code === rq1.code) && aList.counts.requested >= 1);
  const aDetail = await call('admin xem chi tiết RFQ', 'GET', '/admin/quotations/' + rq1.id);
  check('admin thấy giá gợi ý (giá lẻ 200.000) + giá lẻ', aDetail.quotation.items[0].suggestedPrice === 200000 && aDetail.quotation.items[0].retailPrice === 200000, JSON.stringify(aDetail.quotation && aDetail.quotation.items));
  await call('admin tiếp nhận RFQ', 'POST', '/admin/quotations/' + rq1.id + '/claim', {});
  await call('tiếp nhận lần 2 → 409', 'POST', '/admin/quotations/' + rq1.id + '/claim', {}, { expect: [409] });
  const itemsDraft = [{ productId: siProductId, qty: 120, unitPrice: '' }];
  const draft = await call('admin lưu nháp (chưa đơn giá)', 'PUT', '/admin/quotations/' + rq1.id, { items: itemsDraft, discount: 0, shippingFee: 0 });
  check('nháp: trạng thái đang lập báo giá', draft.quotation && draft.quotation.status === 'processing' && draft.quotation.revision === 0);
  token = retUser.accessToken;
  const seeDraft = await call('khách xem khi nhân viên đang lập', 'GET', '/quotations/' + rq1.code);
  check('khách không thấy số liệu bản nháp', seeDraft.quotation.status === 'processing' && seeDraft.quotation.total === null && seeDraft.quotation.items[0].unitPrice === null);
  token = adminToken;
  const validUntil = Math.floor(Date.now() / 1000) + 7 * 86400;
  const sendBody = { items: [{ productId: siProductId, qty: 120, unitPrice: 180000 }], discount: 100000, shippingFee: 250000, validUntil, terms: 'Giao 2 đợt', adminNote: 'nội bộ', send: true };
  await call('gửi báo giá thiếu đơn giá → 400', 'PUT', '/admin/quotations/' + rq1.id, { ...sendBody, items: itemsDraft }, { expect: [400] });
  await call('chiết khấu lớn hơn tạm tính → 400', 'PUT', '/admin/quotations/' + rq1.id, { ...sendBody, discount: 999999999 }, { expect: [400] });
  await call('hạn hiệu lực ở quá khứ → 400', 'PUT', '/admin/quotations/' + rq1.id, { ...sendBody, validUntil: 1000 }, { expect: [400] });
  await call('hạn hiệu lực quá 90 ngày → 400', 'PUT', '/admin/quotations/' + rq1.id, { ...sendBody, validUntil: validUntil + 120 * 86400 }, { expect: [400] });
  const sent = await call('admin gửi báo giá', 'PUT', '/admin/quotations/' + rq1.id, sendBody);
  const sq = sent.quotation || {};
  check('báo giá: tạm tính 21.600.000, CK 100.000, ship 250.000, tổng 21.750.000', sq.status === 'quoted' && sq.subtotal === 21600000 && sq.discount === 100000 && sq.shippingFee === 250000 && sq.total === 21750000 && sq.revision === 1, JSON.stringify(sq).slice(0, 200));
  await call('báo giá đã gửi không lưu nháp được → 409', 'PUT', '/admin/quotations/' + rq1.id, { ...sendBody, send: false }, { expect: [409] });
  token = retUser.accessToken;
  const seeQuote = await call('khách xem báo giá', 'GET', '/quotations/' + rq1.code);
  const cq = seeQuote.quotation || {};
  check('khách thấy đơn giá, tổng, hạn, điều khoản; không thấy ghi chú nội bộ', cq.total === 21750000 && cq.items[0].unitPrice === 180000 && cq.validUntil === validUntil && cq.terms === 'Giao 2 đợt' && cq.adminNote === undefined && cq.items[0].suggestedPrice === undefined);
  const [{ stock: stockBefore }] = await sql`SELECT stock FROM products WHERE id = ${siProductId}`;
  await call('đồng ý sai phiên bản → 409', 'POST', '/quotations/' + rq1.code + '/accept', { revision: 0, payment: 'cod' }, { expect: [409] });
  await call('đồng ý thiếu phương thức thanh toán → 400', 'POST', '/quotations/' + rq1.code + '/accept', { revision: 1 }, { expect: [400] });
  // Chuyển khoản chỉ nhận khi có tài khoản nhận tiền đang bật.
  const [{ n: activeBanks }] = await sql`SELECT COUNT(*)::int AS n FROM bank_accounts WHERE is_active = 1`;
  if (!activeBanks) {
    await call('chưa có tài khoản nhận tiền: đồng ý báo giá bằng chuyển khoản → 422', 'POST', '/quotations/' + rq1.code + '/accept', { revision: 1, payment: 'bank' }, { expect: [422] });
  }
  const quoteBank = '70' + String(Date.now()).slice(-9);
  pay_accounts.push(quoteBank);
  await sql`INSERT INTO bank_accounts (id, bank_code, bank_bin, bank_name, account_number, account_holder, is_active, is_default, created_at, updated_at)
    VALUES (${'smoke-' + run + '-bank'}, 'MB', '970422', 'MB Bank', ${quoteBank}, 'SMOKE BAO GIA', 1, 0, ${runStartSec}, ${runStartSec})`;
  const accepted = await call('khách đồng ý báo giá', 'POST', '/quotations/' + rq1.code + '/accept', { revision: 1, payment: 'bank', note: 'Gọi trước khi giao' }, { expect: [201] });
  check('đồng ý → đã chuyển đơn hàng', accepted.quotation && accepted.quotation.status === 'ordered' && accepted.orderCode && accepted.quotation.orderCode === accepted.orderCode);
  const [qo] = await sql`SELECT o.order_type, o.total, o.subtotal, o.discount, o.shipping_fee, o.payment_method, o.status, o.quotation_id, i.price, i.qty, i.price_source, i.retail_price FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.code = ${accepted.orderCode || ''}`;
  check('đơn từ báo giá: đúng số tiền, loại quote, giá theo báo giá', qo && qo.order_type === 'quote' && Number(qo.total) === 21750000 && Number(qo.discount) === 100000 && Number(qo.shipping_fee) === 250000 && Number(qo.price) === 180000 && Number(qo.qty) === 120 && qo.price_source === 'quote' && Number(qo.retail_price) === 200000 && qo.status === 'pending' && qo.payment_method === 'bank' && qo.quotation_id === rq1.id, JSON.stringify(qo));
  const [{ stock: stockAfter }] = await sql`SELECT stock FROM products WHERE id = ${siProductId}`;
  check('đồng ý báo giá trừ kho 120 túi', Number(stockBefore) - Number(stockAfter) === 120, stockBefore + ' → ' + stockAfter);
  await call('đồng ý lần 2 → 409', 'POST', '/quotations/' + rq1.code + '/accept', { revision: 1, payment: 'bank' }, { expect: [409] });
  await sql`DELETE FROM bank_accounts WHERE account_number = ${quoteBank}`;
  token = adminToken;
  await call('sửa báo giá đã chuyển đơn → 409', 'PUT', '/admin/quotations/' + rq1.id, sendBody, { expect: [409] });
  const quoteOrders = await call('admin lọc đơn theo báo giá', 'GET', '/admin/orders?type=quote');
  const b2bOrders = await call('admin lọc đơn sỉ', 'GET', '/admin/orders?type=b2b');
  check('lọc loại đơn: quote / b2b', (quoteOrders.orders || []).some((o) => o.code === accepted.orderCode && o.orderType === 'quote') && (b2bOrders.orders || []).some((o) => o.code === siOrder.order.code) && !(b2bOrders.orders || []).some((o) => o.code === accepted.orderCode));

  token = retUser.accessToken;
  const rfq2 = await call('RFQ thứ 2', 'POST', '/quotations', { ...rfqBase, items: [{ id: siProductId, qty: 10 }] }, { expect: [201] });
  token = adminToken;
  await call('gửi báo giá RFQ 2 (không cần tiếp nhận trước)', 'PUT', '/admin/quotations/' + rfq2.quotation.id, { ...sendBody, items: [{ productId: siProductId, qty: 10, unitPrice: 190000 }], discount: 0 });
  await sql`UPDATE quotations SET valid_until = ${Math.floor(Date.now() / 1000) - 60} WHERE id = ${rfq2.quotation.id}`;
  token = retUser.accessToken;
  const exp = await call('khách xem báo giá hết hạn', 'GET', '/quotations/' + rfq2.quotation.code);
  check('báo giá quá hạn hiển thị hết hiệu lực', exp.quotation.status === 'expired');
  await call('đồng ý báo giá hết hạn → 409', 'POST', '/quotations/' + rfq2.quotation.code + '/accept', { revision: 1, payment: 'cod' }, { expect: [409] });
  const declined = await call('khách từ chối báo giá', 'POST', '/quotations/' + rfq2.quotation.code + '/decline', { reason: 'Giá cao' });
  check('từ chối → khách từ chối', declined.quotation.status === 'declined' && declined.quotation.responseNote === 'Giá cao');
  const rfq3 = await call('RFQ thứ 3', 'POST', '/quotations', { ...rfqBase, items: [{ id: siProductId, qty: 3 }] }, { expect: [201] });
  const rfqCancelled = await call('khách huỷ yêu cầu chưa báo giá', 'POST', '/quotations/' + rfq3.quotation.code + '/cancel', {});
  check('khách huỷ → đã huỷ', rfqCancelled.quotation.status === 'cancelled');
  await call('huỷ lần 2 → 409', 'POST', '/quotations/' + rfq3.quotation.code + '/cancel', {}, { expect: [409] });
  const rfq4 = await call('RFQ thứ 4', 'POST', '/quotations', { ...rfqBase, items: [{ id: siProductId, qty: 4 }] }, { expect: [201] });
  token = adminToken;
  await call('admin huỷ không ghi lý do → 400', 'POST', '/admin/quotations/' + rfq4.quotation.id + '/cancel', { reason: 'x' }, { expect: [400] });
  const aCancel = await call('admin huỷ có lý do', 'POST', '/admin/quotations/' + rfq4.quotation.id + '/cancel', { reason: 'Hết hàng mùa vụ' });
  check('admin huỷ → khách thấy lý do', aCancel.quotation.status === 'cancelled' && /Hết hàng mùa vụ/.test(aCancel.quotation.responseNote));
  const qAudit = await sql`SELECT summary FROM audit_logs WHERE module = 'quotations' AND target = ${rq1.id}`;
  check('lập / gửi báo giá được ghi nhật ký', qAudit.length >= 3 && qAudit.some((r) => /Lập \/ gửi báo giá/.test(r.summary)) && qAudit.some((r) => /Tiếp nhận/.test(r.summary)), JSON.stringify(qAudit));

  // ---------- đăng ký mua hàng công nợ (GĐ5) ----------
  const [{ id: retUserId }] = await sql`SELECT id FROM app_users WHERE email = ${retEmail}`;
  const rawPut = async (path, bytes, bearer) => {
    const res = await fetch(BASE + '/api' + path, { method: 'PUT', headers: { Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/octet-stream' }, body: bytes });
    let data = null;
    try { data = await res.json(); } catch (_) { /* rỗng */ }
    return { status: res.status, data };
  };
  const uploadFile = async (label, name, type, bytes, bearer, { complete = true } = {}) => {
    token = bearer;
    const start = await call(label + ': bắt đầu', 'POST', '/credit-files', { name, type, size: bytes.length }, { expect: [201] });
    const fid = start.file && start.file.id;
    for (let i = 0; i < (start.chunks || 0); i += 1) {
      const part = bytes.subarray(i * start.chunkSize, Math.min(bytes.length, (i + 1) * start.chunkSize));
      const r = await rawPut('/credit-files/' + fid + '/chunks/' + i, part, bearer);
      results.push({ ok: r.status === 200, label: label + ': phần ' + (i + 1) + '/' + start.chunks, status: r.status, note: r.status === 200 ? '' : JSON.stringify(r.data) });
    }
    if (complete) await call(label + ': hoàn tất', 'POST', '/credit-files/' + fid + '/complete', {});
    return { id: fid, chunks: start.chunks };
  };
  const pdfBytes = Buffer.concat([Buffer.from('%PDF-1.4\n% smoke\n'), Buffer.alloc(2000, 65)]);
  const pngBytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(3 * 1024 * 1024 + 5000, 7)]);
  token = retUser.accessToken;
  await call('tệp công nợ sai định dạng → 400', 'POST', '/credit-files', { name: 'a.exe', type: 'application/x-msdownload', size: 100 }, { expect: [400] });
  await call('tệp công nợ quá 10MB → 400', 'POST', '/credit-files', { name: 'a.pdf', type: 'application/pdf', size: 10 * 1024 * 1024 + 1 }, { expect: [400] });
  const pdfFile = await uploadFile('tải PDF', 'Giấy phép KD.pdf', 'application/pdf', pdfBytes, retUser.accessToken);
  const pngFile = await uploadFile('tải PNG 3MB+ (2 phần)', 'CCCD.png', 'image/png', pngBytes, retUser.accessToken);
  check('PNG > 3MB được chia 2 phần', pngFile.chunks === 2);
  const fake = await uploadFile('tệp giả PDF', 'gia.pdf', 'application/pdf', Buffer.from('MZ day khong phai pdf hehe'), retUser.accessToken, { complete: false });
  await call('tệp nội dung sai định dạng → 415', 'POST', '/credit-files/' + fake.id + '/complete', {}, { expect: [415] });
  const half = await call('tệp tải dở: bắt đầu', 'POST', '/credit-files', { name: 'x.pdf', type: 'application/pdf', size: 4 * 1024 * 1024 }, { expect: [201] });
  const badChunk = await rawPut('/credit-files/' + half.file.id + '/chunks/0', Buffer.alloc(100), retUser.accessToken);
  check('phần tệp sai kích thước → 400', badChunk.status === 400, 'status ' + badChunk.status);
  await call('hoàn tất khi chưa đủ phần → 409', 'POST', '/credit-files/' + half.file.id + '/complete', {}, { expect: [409] });
  const mediaLeak = await fetch(BASE + '/api/media/credit/' + retUserId + '/' + pdfFile.id + '.pdf');
  check('tài liệu công nợ không lộ qua /api/media công khai', mediaLeak.status === 404, 'status ' + mediaLeak.status);

  const creditBody = {
    businessName: 'Công ty TNHH Bếp Ăn Smoke', taxCode: '0312345678', businessAddress: '12 Đường Smoke, Quận 12, TP. Hồ Chí Minh',
    representative: 'Le Smoke', contactName: 'Le Smoke', phone: '0900000007', email: retEmail, website: 'bepan-smoke.vn',
    products: 'Gạo ST25 túi 5kg', monthlyKg: '2000', monthlyValue: '80.000.000', requestedLimit: '100.000.000', requestedTermDays: '30',
    note: 'Thanh toán cuối tháng', consent: true, fileIds: [pdfFile.id, pngFile.id],
  };
  await call('hồ sơ công nợ chưa tick xác nhận → 400', 'POST', '/credit-applications', { ...creditBody, consent: false }, { expect: [400] });
  await call('hồ sơ công nợ MST sai → 400', 'POST', '/credit-applications', { ...creditBody, taxCode: '123' }, { expect: [400] });
  await call('hồ sơ công nợ thiếu hạn mức mong muốn → 400', 'POST', '/credit-applications', { ...creditBody, requestedLimit: '' }, { expect: [400] });
  token = siUser.accessToken;
  await call('khách khác dùng tệp của người khác → 400', 'POST', '/credit-applications', { ...creditBody, email: siEmail }, { expect: [400] });
  await call('khách khác tải tệp → 404', 'GET', '/credit-files/' + pdfFile.id, undefined, { expect: [404] });
  // Nhân viên kho ở trên đã bị khoá trong bài kiểm thử trước → tạo một nhân viên kho khác.
  token = adminToken;
  const kho2Email = 'smoke-' + run + '-kho2@test.local';
  const kho2 = await call('tạo nhân viên kho 2', 'POST', '/admin/staff', { email: kho2Email, name: 'Kho Hai Smoke', phone: '0900000012', roles: ['warehouse'] });
  const staffShop = await call('nhân viên kho 2 đăng nhập cửa hàng', 'POST', '/auth/login', { email: kho2Email, password: kho2.password }, { auth: false });
  token = staffShop.accessToken;
  await call('tài khoản nhân viên đăng ký công nợ → 409', 'POST', '/credit-applications', { ...creditBody, fileIds: [] }, { expect: [409] });
  const staffAdm = await call('nhân viên kho 2 đăng nhập quản trị', 'POST', '/auth/login', { email: kho2Email, password: kho2.password, audience: 'admin' }, { auth: false });
  token = staffAdm.accessToken;
  await call('nhân viên kho không xem được hồ sơ công nợ → 403', 'GET', '/admin/credit-applications', undefined, { expect: [403] });
  token = retUser.accessToken;
  const ca = await call('khách gửi hồ sơ công nợ', 'POST', '/credit-applications', creditBody, { expect: [201] });
  const capp = ca.application || {};
  check('hồ sơ: mã CN, mới đăng ký, 2 tệp, hạn mức đề nghị 100tr', /^CN/.test(capp.code || '') && capp.status === 'new' && capp.files.length === 2 && capp.requestedLimit === 100000000 && capp.monthlyValue === 80000000 && capp.approvedLimit === null, JSON.stringify(capp).slice(0, 200));
  await call('gửi hồ sơ thứ 2 khi đang mở → 409', 'POST', '/credit-applications', { ...creditBody, fileIds: [] }, { expect: [409] });
  await call('gỡ tệp của hồ sơ đã gửi → 409', 'DELETE', '/credit-files/' + pdfFile.id, undefined, { expect: [409] });
  const ownDl = await fetch(BASE + '/api/credit-files/' + pdfFile.id, { headers: { Authorization: 'Bearer ' + retUser.accessToken } });
  const ownBytes = Buffer.from(await ownDl.arrayBuffer());
  check('chủ hồ sơ tải lại tệp: đúng nội dung, tải xuống, không cache', ownDl.status === 200 && ownBytes.equals(pdfBytes) && /attachment/.test(ownDl.headers.get('content-disposition') || '') && /no-store/.test(ownDl.headers.get('cache-control') || ''), 'status ' + ownDl.status);
  const pngDl = await fetch(BASE + '/api/credit-files/' + pngFile.id, { headers: { Authorization: 'Bearer ' + retUser.accessToken } });
  check('tệp 2 phần ghép lại đúng nội dung', Buffer.from(await pngDl.arrayBuffer()).equals(pngBytes));
  const profileBefore = await call('khách xem hồ sơ công nợ', 'GET', '/credit-applications/mine');
  check('chưa duyệt → chưa có chính sách công nợ', profileBefore.profile === null && profileBefore.applications[0].code === capp.code);

  token = adminToken;
  const caList = await call('admin tìm hồ sơ theo MST', 'GET', '/admin/credit-applications?status=open&q=0312345678');
  check('admin thấy hồ sơ mới', (caList.applications || []).some((a) => a.code === capp.code) && caList.counts.new >= 1);
  const caDetail = await call('admin xem chi tiết hồ sơ công nợ', 'GET', '/admin/credit-applications/' + capp.id);
  check('chi tiết: tài khoản + 2 tệp + chưa có chính sách', caDetail.account && caDetail.account.email === retEmail && caDetail.application.files.length === 2 && caDetail.profile === null);
  const adminDl = await fetch(BASE + '/api/admin/credit-applications/' + capp.id + '/files/' + pdfFile.id, { headers: { Authorization: 'Bearer ' + adminToken } });
  check('admin tải tài liệu đính kèm', adminDl.status === 200 && Buffer.from(await adminDl.arrayBuffer()).equals(pdfBytes), 'status ' + adminDl.status);
  await call('cần bổ sung mà không ghi nội dung → 400', 'POST', '/admin/credit-applications/' + capp.id + '/status', { status: 'needs_info' }, { expect: [400] });
  await call('admin chuyển "đang xem xét"', 'POST', '/admin/credit-applications/' + capp.id + '/status', { status: 'reviewing' });
  await call('admin yêu cầu bổ sung', 'POST', '/admin/credit-applications/' + capp.id + '/status', { status: 'needs_info', reviewNote: 'Bổ sung báo cáo tài chính năm gần nhất' });
  await call('admin ghi chú nội bộ', 'PATCH', '/admin/credit-applications/' + capp.id, { adminNote: 'Đã gọi xác minh' });

  token = retUser.accessToken;
  const needInfo = await call('khách thấy yêu cầu bổ sung', 'GET', '/credit-applications/mine');
  const ni = needInfo.applications[0];
  check('khách thấy trạng thái + lời nhắn, không thấy ghi chú nội bộ', ni.status === 'needs_info' && /báo cáo tài chính/.test(ni.reviewNote) && ni.adminNote === undefined);
  await call('khách gỡ 1 tệp khi cần bổ sung', 'DELETE', '/credit-files/' + pngFile.id);
  const bctc = await uploadFile('tải bổ sung BCTC', 'BCTC 2025.pdf', 'application/pdf', pdfBytes, retUser.accessToken);
  await call('khách gửi bổ sung', 'PUT', '/credit-applications/' + capp.id, { ...creditBody, requestedLimit: '120000000', fileIds: [pdfFile.id, bctc.id] });
  const resub = await call('khách xem sau khi bổ sung', 'GET', '/credit-applications/mine');
  check('bổ sung → chờ xét duyệt, hạn mức đề nghị 120tr, 2 tệp (đã gỡ 1, thêm 1)', resub.applications[0].status === 'pending' && resub.applications[0].requestedLimit === 120000000 && resub.applications[0].files.length === 2 && resub.applications[0].files.some((f) => f.id === bctc.id), JSON.stringify(resub.applications[0].files));
  await call('sửa hồ sơ khi không ở "cần bổ sung" → 409', 'PUT', '/credit-applications/' + capp.id, creditBody, { expect: [409] });

  token = adminToken;
  await call('duyệt thiếu hạn mức → 400', 'POST', '/admin/credit-applications/' + capp.id + '/approve', { approvedTermDays: 30 }, { expect: [400] });
  await call('duyệt thời hạn 0 ngày → 400', 'POST', '/admin/credit-applications/' + capp.id + '/approve', { approvedLimit: 50000000, approvedTermDays: 0 }, { expect: [400] });
  const approved = await call('admin phê duyệt hạn mức 50tr / 15 ngày', 'POST', '/admin/credit-applications/' + capp.id + '/approve', { approvedLimit: '50.000.000', approvedTermDays: 15, reviewNote: 'Duyệt giai đoạn đầu' });
  const ap = approved.application || {};
  check('duyệt: lưu riêng hạn mức đề nghị (120tr) và được duyệt (50tr), người + ngày duyệt', ap.status === 'approved' && ap.requestedLimit === 120000000 && ap.approvedLimit === 50000000 && ap.approvedTermDays === 15 && ap.approvedBy && ap.approvedAt > 0, JSON.stringify(ap).slice(0, 220));
  check('duyệt → tạo chính sách công nợ đang áp dụng', approved.profile && approved.profile.status === 'active' && approved.profile.creditLimit === 50000000 && approved.profile.termDays === 15);
  await call('duyệt lại hồ sơ đã duyệt → 409', 'POST', '/admin/credit-applications/' + capp.id + '/approve', { approvedLimit: 90000000, approvedTermDays: 30 }, { expect: [409] });
  await call('từ chối hồ sơ đã duyệt → 409', 'POST', '/admin/credit-applications/' + capp.id + '/reject', { reviewNote: 'Thử từ chối' }, { expect: [409] });
  const roleRows = await sql`SELECT role_key FROM user_roles WHERE user_id = ${retUserId}`;
  check('duyệt công nợ KHÔNG tự cấp vai trò đại lý / khách sỉ', !roleRows.some((r) => ['wholesale', 'agent', 'distributor'].includes(r.role_key)), JSON.stringify(roleRows));
  token = retUser.accessToken;
  const afterApprove = await call('khách xem chính sách công nợ', 'GET', '/credit-applications/mine');
  check('khách thấy hạn mức 50tr, 15 ngày, đang áp dụng', afterApprove.profile && afterApprove.profile.creditLimit === 50000000 && afterApprove.profile.termDays === 15 && afterApprove.profile.status === 'active');
  // Ngưỡng quyền lợi bảo hiểm tính theo hạn mức ĐÃ DUYỆT: 50tr < ngưỡng cấu hình → không có quyền lợi.
  check('BH công nợ: hạn mức duyệt dưới ngưỡng → không có quyền lợi', afterApprove.profile && afterApprove.profile.insuranceEligible === (afterApprove.insurance ? 50000000 >= afterApprove.insurance.minLimit : false), JSON.stringify(afterApprove.profile));

  const ca2 = await call('hồ sơ công nợ thứ 2 (sau khi hồ sơ 1 đã đóng)', 'POST', '/credit-applications', { ...creditBody, fileIds: [] }, { expect: [201] });
  await call('khách rút hồ sơ 2', 'POST', '/credit-applications/' + ca2.application.id + '/cancel', {});
  await call('rút lần 2 → 404', 'POST', '/credit-applications/' + ca2.application.id + '/cancel', {}, { expect: [404] });
  const ca3 = await call('hồ sơ công nợ thứ 3', 'POST', '/credit-applications', { ...creditBody, fileIds: [] }, { expect: [201] });
  token = adminToken;
  await call('không duyệt mà không ghi lý do → 400', 'POST', '/admin/credit-applications/' + ca3.application.id + '/reject', { reviewNote: 'x' }, { expect: [400] });
  const rej = await call('admin không phê duyệt hồ sơ 3', 'POST', '/admin/credit-applications/' + ca3.application.id + '/reject', { reviewNote: 'Chưa đủ lịch sử giao dịch' });
  check('không duyệt → giữ nguyên chính sách đã có (50tr)', rej.application.status === 'rejected' && rej.profile && rej.profile.creditLimit === 50000000);
  await call('tạm ngưng không ghi lý do → 400', 'POST', '/admin/credit-profiles/' + retUserId + '/suspend', { reason: '' }, { expect: [400] });
  await call('admin tạm ngưng chính sách công nợ', 'POST', '/admin/credit-profiles/' + retUserId + '/suspend', { reason: 'Quá hạn thanh toán' });
  await call('tạm ngưng lần 2 → 409', 'POST', '/admin/credit-profiles/' + retUserId + '/suspend', { reason: 'Quá hạn thanh toán' }, { expect: [409] });
  token = retUser.accessToken;
  const suspended = await call('khách xem khi bị tạm ngưng', 'GET', '/credit-applications/mine');
  check('khách thấy tạm ngưng + lý do', suspended.profile.status === 'suspended' && suspended.profile.statusNote === 'Quá hạn thanh toán');
  token = adminToken;
  await call('admin áp dụng lại chính sách', 'POST', '/admin/credit-profiles/' + retUserId + '/resume', { reason: 'Đã thanh toán đủ' });
  const plist = await call('admin xem danh sách chính sách công nợ', 'GET', '/admin/credit-profiles');
  check('danh sách chính sách: đang áp dụng, đúng hạn mức', (plist.profiles || []).some((p) => p.userId === retUserId && p.status === 'active' && p.creditLimit === 50000000));

  // ---------- công nợ phải thu (GĐ6) ----------
  // Hạ hạn mức của khách kiểm thử xuống 5tr để thử vượt hạn mức bằng đơn lẻ (giá 200.000/túi).
  await sql`UPDATE credit_profiles SET credit_limit = 5000000 WHERE user_id = ${retUserId}`;
  token = siUser.accessToken;
  await call('khách chưa được duyệt công nợ đặt đơn công nợ → 403', 'POST', '/orders', orderBody([{ id: siProductId, qty: 1 }], { payment: 'credit', idempotencyKey: 'smoke-cr0-' + run }), { expect: [403] });
  token = retUser.accessToken;
  const g6_led0 = await call('khách xem sổ công nợ (trống)', 'GET', '/credit-applications/mine');
  check('sổ công nợ: hạn mức 5tr, còn lại 5tr, được đặt', g6_led0.ledger && g6_led0.ledger.creditLimit === 5000000 && g6_led0.ledger.available === 5000000 && g6_led0.ledger.canOrder === true, JSON.stringify(g6_led0.ledger).slice(0, 200));
  const g6_crA = await call('đặt đơn công nợ 2tr', 'POST', '/orders', orderBody([{ id: siProductId, qty: 10 }], { payment: 'credit', idempotencyKey: 'smoke-crA-' + run }), { expect: [201] });
  check('đơn công nợ: payment credit, chưa thanh toán', g6_crA.order && g6_crA.order.paymentMethod === 'credit' && g6_crA.order.total === 2000000);
  const g6_led1 = await call('sổ công nợ sau khi đặt (chờ xác nhận)', 'GET', '/credit-applications/mine');
  check('đơn chờ xác nhận chiếm hạn mức: đang dùng 2tr, còn 3tr, chưa ghi công nợ', g6_led1.ledger.pendingAmount === 2000000 && g6_led1.ledger.available === 3000000 && g6_led1.ledger.receivables.length === 0 && g6_led1.ledger.pendingOrders.length === 1, JSON.stringify(g6_led1.ledger).slice(0, 200));
  const g6_over = await call('đơn công nợ 4tr vượt hạn mức còn lại 3tr → 409', 'POST', '/orders', orderBody([{ id: siProductId, qty: 20 }], { payment: 'credit', idempotencyKey: 'smoke-crB-' + run }), { expect: [409] });
  check('vượt hạn mức: báo số còn lại + yêu cầu giảm đơn', g6_over && g6_over.code === 'credit_over_limit' && /3\.000\.000/.test(g6_over.error) && /giảm/.test(g6_over.error), JSON.stringify(g6_over));
  token = adminToken;
  await call('kế toán sửa thanh toán đơn công nợ ở phân hệ Đơn hàng → 409', 'PATCH', '/admin/orders/' + g6_crA.order.code + '/payment', { status: 'paid' }, { expect: [409] });
  const g6_conf = await call('Việt Cam xác nhận đơn công nợ', 'PATCH', '/admin/orders/' + g6_crA.order.code, { status: 'confirmed' });
  check('xác nhận đơn → ghi nhận công nợ', g6_conf.receivableRecorded === true);
  await call('chuyển giao hàng (không ghi công nợ lần 2)', 'PATCH', '/admin/orders/' + g6_crA.order.code, { status: 'shipping' });
  const g6_recRows = await sql`SELECT * FROM receivables WHERE order_code = ${g6_crA.order.code}`;
  check('mỗi đơn 1 khoản phải thu: 2tr, hạn = ngày xác nhận + 15 ngày', g6_recRows.length === 1 && Number(g6_recRows[0].amount) === 2000000 && Number(g6_recRows[0].due_at) - Number(g6_recRows[0].recorded_at) === 15 * 86400, JSON.stringify(g6_recRows));
  const g6_accList = await call('kế toán xem danh sách công nợ', 'GET', '/admin/credit-accounts?filter=open');
  const g6_accRow = (g6_accList.accounts || []).find((a) => a.userId === retUserId);
  check('danh sách công nợ: đang nợ 2tr, còn lại 3tr', g6_accRow && g6_accRow.outstanding === 2000000 && g6_accRow.available === 3000000, JSON.stringify(g6_accRow));
  const g6_recId = g6_recRows[0].id;
  await call('thu tiền chuyển khoản không có mã giao dịch → 400', 'POST', '/admin/receivables/' + g6_recId + '/payments', { amount: 500000, method: 'bank', version: '' }, { expect: [400] });
  await call('thu vượt số còn nợ → 400', 'POST', '/admin/receivables/' + g6_recId + '/payments', { amount: 3000000, method: 'cash', version: '' }, { expect: [400] });
  await call('ngày thu ở tương lai → 400', 'POST', '/admin/receivables/' + g6_recId + '/payments', { amount: 1000, method: 'cash', version: '', paidDate: '2099-01-01' }, { expect: [400] });
  const g6_pay1 = await call('ghi nhận khách trả 500.000', 'POST', '/admin/receivables/' + g6_recId + '/payments', { amount: '500.000', method: 'bank', reference: 'FT-SMOKE-1', version: '' });
  const rc1 = (g6_pay1.receivables || []).find((r) => r.id === g6_recId) || {};
  check('trả một phần: còn nợ 1,5tr, vẫn mở', rc1.paidAmount === 500000 && rc1.remaining === 1500000 && rc1.status === 'open' && g6_pay1.account.available === 3500000, JSON.stringify(rc1).slice(0, 200));
  await call('ghi trùng (phiên bản cũ) → 409', 'POST', '/admin/receivables/' + g6_recId + '/payments', { amount: 500000, method: 'bank', reference: 'FT-SMOKE-1', version: '' }, { expect: [409] });
  await call('huỷ đơn công nợ đã có khoản thu → 409', 'PATCH', '/admin/orders/' + g6_crA.order.code, { status: 'cancelled' }, { expect: [409] });
  await call('huỷ khoản thu không ghi lý do → 400', 'POST', '/admin/receivables/' + g6_recId + '/payments/' + rc1.payments[0].id + '/void', { reason: '', version: rc1.lastPaymentId }, { expect: [400] });
  const g6_voided = await call('huỷ khoản thu ghi nhầm', 'POST', '/admin/receivables/' + g6_recId + '/payments/' + rc1.payments[0].id + '/void', { reason: 'Ghi nhầm khách', version: rc1.lastPaymentId });
  const rc2 = (g6_voided.receivables || []).find((r) => r.id === g6_recId) || {};
  check('huỷ khoản thu: giữ lịch sử, số đã trả về 0', rc2.paidAmount === 0 && rc2.payments.length === 1 && rc2.payments[0].voided === true && rc2.payments[0].voidReason === 'Ghi nhầm khách', JSON.stringify(rc2).slice(0, 220));
  // Đưa khoản phải thu về quá hạn để thử chặn đặt đơn mới.
  await sql`UPDATE receivables SET due_at = ${Math.floor(Date.now() / 1000) - 3 * 86400} WHERE id = ${g6_recId}`;
  token = retUser.accessToken;
  const g6_od = await call('có khoản quá hạn → không đặt đơn công nợ mới (409)', 'POST', '/orders', orderBody([{ id: siProductId, qty: 1 }], { payment: 'credit', idempotencyKey: 'smoke-crC-' + run }), { expect: [409] });
  check('quá hạn: thông báo khoản quá hạn', g6_od && g6_od.code === 'credit_overdue' && /quá hạn/.test(g6_od.error), JSON.stringify(g6_od));
  await call('quá hạn vẫn đặt được đơn COD', 'POST', '/orders', orderBody([{ id: siProductId, qty: 1 }], { idempotencyKey: 'smoke-crCOD-' + run }), { expect: [201] });
  const g6_led2 = await call('khách xem sổ công nợ khi quá hạn', 'GET', '/credit-applications/mine');
  check('khách thấy quá hạn 2tr, không được đặt', g6_led2.ledger.overdue === 2000000 && g6_led2.ledger.overdueCount === 1 && g6_led2.ledger.canOrder === false && g6_led2.ledger.receivables[0].overdue === true, JSON.stringify(g6_led2.ledger).slice(0, 220));
  check('khách không thấy khoản thu đã huỷ / người ghi', g6_led2.ledger.receivables[0].payments.length === 0 && !JSON.stringify(g6_led2.ledger).includes('recordedBy'));
  token = adminToken;
  const g6_accOver = await call('lọc khách quá hạn', 'GET', '/admin/credit-accounts?filter=overdue');
  check('lọc quá hạn có khách', (g6_accOver.accounts || []).some((a) => a.userId === retUserId && a.overdueCount === 1));
  const g6_det = await call('chi tiết sổ công nợ', 'GET', '/admin/credit-accounts/' + retUserId);
  const g6_pay2 = await call('khách trả đủ 2tr', 'POST', '/admin/receivables/' + g6_recId + '/payments', { amount: 2000000, method: 'cash', version: g6_det.receivables.find((r) => r.id === g6_recId).lastPaymentId });
  const rc3 = (g6_pay2.receivables || []).find((r) => r.id === g6_recId) || {};
  check('trả đủ: khoản phải thu "đã thanh toán", hết quá hạn', rc3.status === 'paid' && rc3.remaining === 0 && g6_pay2.account.overdueCount === 0 && g6_pay2.account.available === 5000000, JSON.stringify(g6_pay2.account).slice(0, 200));
  const [g6_paidOrder] = await sql`SELECT payment_status FROM orders WHERE code = ${g6_crA.order.code}`;
  check('trả đủ → đơn chuyển "đã thanh toán"', g6_paidOrder.payment_status === 'paid');
  await call('thu thêm khi đã trả đủ → 409', 'POST', '/admin/receivables/' + g6_recId + '/payments', { amount: 1000, method: 'cash', version: rc3.lastPaymentId }, { expect: [409] });
  token = retUser.accessToken;
  const g6_crC = await call('trả xong → đặt đơn công nợ lại được', 'POST', '/orders', orderBody([{ id: siProductId, qty: 1 }], { payment: 'credit', idempotencyKey: 'smoke-crD-' + run }), { expect: [201] });
  token = adminToken;
  await call('huỷ đơn công nợ chưa xác nhận', 'PATCH', '/admin/orders/' + g6_crC.order.code, { status: 'cancelled' });
  const g6_recon = await call('chốt đối chiếu công nợ', 'POST', '/admin/credit-accounts/' + retUserId + '/reconciliations', { note: 'Đối chiếu smoke' });
  check('đối chiếu: lưu số dư tại thời điểm chốt', g6_recon.reconciliations && g6_recon.reconciliations[0] && g6_recon.reconciliations[0].outstanding === 0 && g6_recon.reconciliations[0].creditLimit === 5000000 && g6_recon.pendingOrders.length === 0);
  const g6_rAudit = await sql`SELECT summary FROM audit_logs WHERE module = 'receivables' AND target LIKE ${g6_recId + '%'}`;
  check('nhật ký: ghi nhận + huỷ khoản thu', g6_rAudit.some((r) => /Ghi nhận khoản thu/.test(r.summary)) && g6_rAudit.some((r) => /Huỷ khoản thu/.test(r.summary)), JSON.stringify(g6_rAudit.map((r) => r.summary)));
  // ---------- tài khoản ngân hàng + VietQR + webhook SePay ----------
  token = adminToken;
  const [prevDefault] = await sql`SELECT id FROM bank_accounts WHERE is_default = 1`;
  pay_prevDefault = prevDefault ? prevDefault.id : null;
  const tail = String(Date.now()).slice(-9);
  const accA = '71' + tail; const accB = '72' + tail; const accC = '73' + tail;
  pay_accounts.push(accA, accB, accC);
  const sepayKey = process.env.SEPAY_WEBHOOK_API_KEY || '';
  const hook = (body, key = sepayKey) => fetch(BASE + '/api/webhooks/sepay', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Apikey ' + key } : {}) }, body: JSON.stringify(body),
  }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => null) }));
  const txn = (n, extra) => ({ id: 'smk' + run + '-' + n, gateway: 'Vietcombank', transactionDate: '2026-12-13 10:00:00', accountNumber: accB, subAccount: '', code: null, content: '', transferType: 'in', description: '', transferAmount: 0, accumulated: 0, referenceCode: 'FT' + run + n, ...extra });
  const ba0 = await call('admin xem cài đặt thanh toán', 'GET', '/admin/bank-accounts');
  check('SePay: chỉ báo đã cấu hình, không trả khoá', ba0.sepay && ba0.sepay.configured === true && /\/api\/webhooks\/sepay$/.test(ba0.sepay.webhookUrl) && !JSON.stringify(ba0).includes(sepayKey), JSON.stringify(ba0.sepay));
  await call('thêm tài khoản sai số → 400', 'POST', '/admin/bank-accounts', { bankCode: 'VCB', accountNumber: '12', accountHolder: 'Smoke' }, { expect: [400] });
  await call('thêm tài khoản ngân hàng lạ → 400', 'POST', '/admin/bank-accounts', { bankCode: 'XYZ', accountNumber: accA, accountHolder: 'Smoke' }, { expect: [400] });
  const baA = await call('thêm tài khoản A (mặc định)', 'POST', '/admin/bank-accounts', { bankCode: 'VCB', accountNumber: accA, accountHolder: 'Công ty Smoke Đ', branch: 'CN Smoke', isDefault: true });
  const rowA = (baA.accounts || []).find((a) => a.accountNumber === accA) || {};
  check('tài khoản A: mặc định, tên chủ TK in hoa không dấu, chưa liên kết SePay', rowA.isDefault && rowA.accountHolder === 'CONG TY SMOKE D' && rowA.bankBin === '970436' && rowA.sepayLinked === false, JSON.stringify(rowA));
  const baB = await call('thêm tài khoản B', 'POST', '/admin/bank-accounts', { bankCode: 'MB', accountNumber: accB, accountHolder: 'Smoke B' });
  const rowB = (baB.accounts || []).find((a) => a.accountNumber === accB) || {};
  await call('thêm trùng tài khoản → 409', 'POST', '/admin/bank-accounts', { bankCode: 'VCB', accountNumber: accA, accountHolder: 'X Y Z' }, { expect: [409] });
  // Phân quyền: kế toán (quyền 'thanh-toan') xem + xử lý giao dịch, KHÔNG đổi tài khoản; vai trò Quản trị đổi được tài khoản nhưng không cấu hình SePay.
  const accEmail = 'smoke-' + run + '-kt-tt@test.local';
  const accStaff = await call('tạo nhân viên kế toán', 'POST', '/admin/staff', { email: accEmail, name: 'Ke Toan Smoke', phone: '0900000011', roles: ['accountant'] });
  const accLogin = await call('kế toán đăng nhập', 'POST', '/auth/login', { email: accEmail, password: accStaff.password, audience: 'admin' }, { auth: false });
  const admEmail = 'smoke-' + run + '-qtri@test.local';
  const admStaff = await call('tạo nhân viên vai trò Quản trị', 'POST', '/admin/staff', { email: admEmail, name: 'Quan Tri Smoke', phone: '0900000012', roles: ['admin'] });
  const admLogin = await call('Quản trị đăng nhập', 'POST', '/auth/login', { email: admEmail, password: admStaff.password, audience: 'admin' }, { auth: false });
  token = accLogin.accessToken;
  await call('kế toán xem tài khoản ngân hàng', 'GET', '/admin/bank-accounts');
  await call('kế toán thêm tài khoản → 403', 'POST', '/admin/bank-accounts', { bankCode: 'VCB', accountNumber: accC, accountHolder: 'Ke toan' }, { expect: [403] });
  await call('kế toán đổi mặc định → 403', 'POST', '/admin/bank-accounts/' + rowB.id + '/default', {}, { expect: [403] });
  token = admLogin.accessToken;
  const baC = await call('Quản trị thêm tài khoản C', 'POST', '/admin/bank-accounts', { bankCode: 'ACB', accountNumber: accC, accountHolder: 'Smoke C' });
  const rowC = (baC.accounts || []).find((a) => a.accountNumber === accC) || {};
  await call('Quản trị (không phải cấp cao) xác nhận SePay → 403', 'POST', '/admin/bank-accounts/' + rowB.id + '/sepay', { linked: true, confirm: true }, { expect: [403] });
  token = adminToken;
  const defB = await call('đặt B làm mặc định', 'POST', '/admin/bank-accounts/' + rowB.id + '/default', {});
  check('chỉ 1 tài khoản mặc định (B)', (defB.accounts || []).filter((a) => a.isDefault).length === 1 && (defB.accounts || []).find((a) => a.isDefault).accountNumber === accB);

  // Đơn chuyển khoản dùng tài khoản mặc định (B) và giữ ảnh chụp khi Admin đổi mặc định.
  token = retUser.accessToken;
  const bankOrder = (n) => call('đặt đơn chuyển khoản ' + n, 'POST', '/orders', orderBody([{ id: siProductId, qty: 1 }], { payment: 'bank', idempotencyKey: 'smoke-bank' + n + '-' + run }), { expect: [201] });
  const o1 = (await bankOrder(1)).order;
  const d1 = await call('khách xem đơn chuyển khoản', 'GET', '/orders/' + o1.code);
  const bt1 = d1.order && d1.order.bankTransfer;
  check('đơn chuyển khoản: tài khoản B, đúng số tiền, nội dung = mã đơn, có QR', bt1 && bt1.accountNumber === accB && bt1.amount === o1.total && bt1.content === o1.code && /^<svg/.test(bt1.qrSvg) && bt1.autoConfirm === false, JSON.stringify(bt1 && { ...bt1, qrSvg: (bt1.qrSvg || '').slice(0, 20) }));
  token = adminToken;
  await call('đổi mặc định sang A sau khi đã có đơn', 'POST', '/admin/bank-accounts/' + rowA.id + '/default', {});
  token = retUser.accessToken;
  const d1b = await call('xem lại đơn sau khi đổi mặc định', 'GET', '/orders/' + o1.code);
  check('đổi tài khoản mặc định không đổi tài khoản của đơn đã tạo (B)', d1b.order.bankTransfer && d1b.order.bankTransfer.accountNumber === accB);
  const o2 = (await bankOrder(2)).order;
  const o3 = (await bankOrder(3)).order;
  const o4 = (await bankOrder(4)).order;
  const o5 = (await bankOrder(5)).order;
  const [snap2] = await sql`SELECT pay_account_number, pay_bank_code FROM orders WHERE code = ${o2.code}`;
  check('đơn mới chụp tài khoản mặc định mới (A)', snap2.pay_account_number === accA && snap2.pay_bank_code === 'VCB', JSON.stringify(snap2));

  // Webhook
  const noAuth = await hook(txn(0, { content: o1.code, transferAmount: o1.total }), '');
  const badKey = await hook(txn(0, { content: o1.code, transferAmount: o1.total }), 'sai-khoa-xac-thuc-0000');
  check('webhook không có / sai khoá → 401, không ghi giao dịch', noAuth.status === 401 && badKey.status === 401);
  const t1 = await hook(txn(1, { content: o1.code + ' chuyen tien', transferAmount: o1.total }));
  check('tiền về tài khoản CHƯA xác nhận liên kết SePay → cần xử lý', t1.status === 200 && t1.data.success === true && t1.data.status === 'review', JSON.stringify(t1));
  token = adminToken;
  await call('xác nhận SePay thiếu xác nhận → 400', 'POST', '/admin/bank-accounts/' + rowB.id + '/sepay', { linked: true }, { expect: [400] });
  await call('Quản trị cấp cao xác nhận B đã liên kết SePay', 'POST', '/admin/bank-accounts/' + rowB.id + '/sepay', { linked: true, confirm: true });
  const t2 = await hook(txn(2, { code: o1.code, content: 'MBVCB.1234.' + o1.code + '.CT tu 0123', transferAmount: o1.total }));
  const [po1] = await sql`SELECT payment_status, payment_ref, paid_by FROM orders WHERE code = ${o1.code}`;
  check('webhook khớp: đơn đã thanh toán (SePay, mã giao dịch ngân hàng)', t2.data.status === 'matched' && po1.payment_status === 'paid' && po1.paid_by === 'SePay' && po1.payment_ref === 'FT' + run + '2', JSON.stringify({ t2: t2.data, po1 }));
  const t2again = await hook(txn(2, { code: o1.code, content: o1.code, transferAmount: o1.total }));
  const [{ n: t2count }] = await sql`SELECT COUNT(*)::int AS n FROM bank_transactions WHERE provider_txn_id = ${'smk' + run + '-2'}`;
  check('gửi lại cùng giao dịch → thành công, chỉ ghi 1 lần', t2again.status === 200 && t2again.data.duplicate === true && t2count === 1);
  const t3 = await hook(txn(3, { content: o1.code, transferAmount: o1.total }));
  check('giao dịch thứ 2 cho đơn đã thanh toán → cần xử lý', t3.data.status === 'review');
  // Nhiều tài khoản: đơn chụp A nhưng khách chuyển vào B (cũng là tài khoản Việt Cam đã liên kết) → vẫn khớp.
  const t4 = await hook(txn(4, { content: 'thanh toan ' + o2.code.toLowerCase(), transferAmount: o2.total }));
  const [po2] = await sql`SELECT payment_status FROM orders WHERE code = ${o2.code}`;
  check('tiền về tài khoản khác của Việt Cam (đã liên kết) → vẫn khớp đúng đơn', t4.data.status === 'matched' && po2.payment_status === 'paid', JSON.stringify(t4.data));
  const t5 = await hook(txn(5, { accountNumber: accA, gateway: 'Vietcombank', content: o3.code, transferAmount: o3.total }));
  check('tiền về A (chưa liên kết) → cần xử lý', t5.data.status === 'review');
  await call('xác nhận A đã liên kết SePay', 'POST', '/admin/bank-accounts/' + rowA.id + '/sepay', { linked: true, confirm: true });
  const t6 = await hook(txn(6, { accountNumber: accA, content: o3.code, transferAmount: o3.total }));
  const [t6row] = await sql`SELECT account_number, account_holder, bank_account_id FROM bank_transactions WHERE provider_txn_id = ${'smk' + run + '-6'}`;
  check('webhook từ tài khoản A → khớp; lưu tài khoản nhận tại thời điểm phát sinh', t6.data.status === 'matched' && t6row.account_number === accA && t6row.account_holder === 'CONG TY SMOKE D' && t6row.bank_account_id === rowA.id, JSON.stringify(t6row));
  check('admin: danh sách đơn báo SePay đang tự xác nhận', (await call('admin xem đơn khi SePay đã liên kết', 'GET', '/admin/orders?q=' + o3.code)).sepayAuto === true);
  // Khách tự huỷ đơn chờ xác nhận, chưa thanh toán
  {
    token = retUser.accessToken;
    const stockOf = async () => Number((await sql`SELECT stock FROM products WHERE id = ${siProductId}`)[0].stock);
    const s0 = await stockOf();
    const c1 = (await call('đặt đơn để huỷ', 'POST', '/orders', orderBody([{ id: siProductId, qty: 2 }], { payment: 'bank', idempotencyKey: 'smoke-cx1-' + run }), { expect: [201] })).order;
    check('đặt đơn → trừ 2 túi', (await stockOf()) === s0 - 2);
    await call('huỷ đơn khi chưa đăng nhập → 401', 'POST', '/orders/' + c1.code + '/cancel', {}, { auth: false, expect: [401] });
    token = siUser.accessToken;
    await call('huỷ đơn của người khác → 404', 'POST', '/orders/' + c1.code + '/cancel', {}, { expect: [404] });
    token = retUser.accessToken;
    const both = await Promise.all([1, 2].map(() => fetch(BASE + '/api/orders/' + c1.code + '/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: '{}' }).then((r) => r.status)));
    const [c1row] = await sql`SELECT status, cancelled_by, cancelled_at FROM orders WHERE code = ${c1.code}`;
    check('khách huỷ (bấm 2 lần cùng lúc) → huỷ 1 lần, trả đúng 2 túi', both.includes(200) && c1row.status === 'cancelled' && c1row.cancelled_by === 'customer' && Number(c1row.cancelled_at) > 0 && (await stockOf()) === s0, both.join(',') + ' ' + (await stockOf()) + '/' + s0);
    const cView = await call('xem đơn đã huỷ', 'GET', '/orders/' + c1.code);
    check('đơn đã huỷ không còn mã QR chuyển khoản', cView.order.status === 'cancelled' && !cView.order.bankTransfer);
    const cLate = await hook(txn('late', { accountNumber: accA, content: c1.code, transferAmount: c1.total }));
    check('tiền về sau khi khách huỷ → cần xử lý, không mất dấu', cLate.data.status === 'review');
    await call('huỷ đơn đã thanh toán → 409', 'POST', '/orders/' + o3.code + '/cancel', {}, { expect: [409] });
    const c2 = (await call('đặt đơn chuyển thiếu tiền', 'POST', '/orders', orderBody([{ id: siProductId, qty: 1 }], { payment: 'bank', idempotencyKey: 'smoke-cx2-' + run }), { expect: [201] })).order;
    await hook(txn('short', { accountNumber: accA, content: c2.code, transferAmount: c2.total - 1000 }));
    await call('huỷ đơn đã có khoản chuyển thiếu → 409', 'POST', '/orders/' + c2.code + '/cancel', {}, { expect: [409] });
    const c3 = (await call('đặt đơn COD', 'POST', '/orders', orderBody([{ id: siProductId, qty: 1 }], { idempotencyKey: 'smoke-cx3-' + run }), { expect: [201] })).order;
    token = adminToken;
    await call('admin xác nhận đơn COD', 'PATCH', '/admin/orders/' + c3.code, { status: 'confirmed' });
    token = retUser.accessToken;
    await call('khách huỷ đơn đã xác nhận → 409', 'POST', '/orders/' + c3.code + '/cancel', {}, { expect: [409] });
    token = adminToken;
    const cList = await call('admin xem đơn khách huỷ', 'GET', '/admin/orders?q=' + c1.code);
    check('admin thấy "khách tự huỷ"', cList.orders[0].customerCancelled === true && cList.orders[0].cancelledAt > 0);
    // Yêu cầu huỷ và hoàn tiền: đơn đã thanh toán, chưa giao
    {
      const rfBody = { reason: 'wrong_item', note: '', bankCode: 'VCB', accountNumber: '0123 456 789', accountHolder: 'Nguyễn Văn Đạt' };
      const rfPath = (c, tail = '') => '/orders/' + c + '/refund' + tail;
      const paidOrder = async (key, qty = 1) => {
        token = retUser.accessToken;
        const o = (await call('đặt đơn hoàn tiền ' + key, 'POST', '/orders', orderBody([{ id: siProductId, qty }], { payment: 'bank', idempotencyKey: 'smoke-rf' + key + '-' + run }), { expect: [201] })).order;
        await hook(txn('rf' + key, { accountNumber: accA, content: o.code, transferAmount: o.total }));
        return o;
      };
      const banks = await call('danh sách ngân hàng nhận hoàn tiền', 'GET', '/banks');
      check('có tên các ngân hàng', banks.banks.length > 30 && banks.banks.some((b) => b.code === 'VCB' && b.name === 'Vietcombank'));
      const rs0 = await stockOf();
      const r1 = await paidOrder('1', 2);
      await call('hoàn tiền: chưa đăng nhập → 401', 'POST', rfPath(r1.code), rfBody, { auth: false, expect: [401] });
      for (const [field, value] of [['reason', 'x'], ['bankCode', 'KHONGCO'], ['accountNumber', '12'], ['accountHolder', '']]) {
        const bad1 = await call('hoàn tiền: sai ' + field + ' → 400', 'POST', rfPath(r1.code), { ...rfBody, [field]: value }, { expect: [400] });
        check('hoàn tiền: báo đúng ô sai ' + field, bad1.field === field);
      }
      await call('hoàn tiền: lý do khác phải ghi rõ → 400', 'POST', rfPath(r1.code), { ...rfBody, reason: 'other' }, { expect: [400] });
      token = siUser.accessToken;
      await call('hoàn tiền: đơn của người khác → 404', 'POST', rfPath(r1.code), rfBody, { expect: [404] });
      token = retUser.accessToken;
      const twice = await Promise.all([1, 2].map(() => fetch(BASE + '/api' + rfPath(r1.code), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(rfBody) }).then((r) => r.status)));
      check('hoàn tiền: bấm gửi 2 lần cùng lúc → chỉ 1 yêu cầu', twice.sort().join() === '201,409', twice.join());
      const rv = (await call('khách xem yêu cầu', 'GET', '/orders/' + r1.code)).order;
      check('khách chỉ thấy số tài khoản che bớt', rv.status === 'pending' && rv.refund.status === 'pending' && rv.refund.amount === r1.total && rv.refund.accountHolder === 'NGUYEN VAN DAT' && !JSON.stringify(rv).includes('0123456789'));
      check('danh sách đơn có trạng thái hoàn tiền', (await call('khách xem danh sách', 'GET', '/orders')).orders.find((o) => o.code === r1.code).refund.status === 'pending');
      await call('khách rút yêu cầu', 'POST', rfPath(r1.code, '/withdraw'), {});
      await call('rút lần 2 → 409', 'POST', rfPath(r1.code, '/withdraw'), {}, { expect: [409] });
      await call('gửi lại sau khi rút', 'POST', rfPath(r1.code), rfBody, { expect: [201] });
      await call('khách tự duyệt qua API admin → 401', 'POST', '/admin/orders/' + r1.code + '/refund/approve', {}, { expect: [401] });
      token = adminToken;
      const rl = await call('admin lọc đơn xin hoàn tiền', 'GET', '/admin/orders?refund=open&q=' + r1.code);
      check('admin thấy yêu cầu + số đang chờ, danh sách không kèm số tài khoản', rl.orders.length === 1 && rl.orders[0].refundStatus === 'pending' && rl.refundsOpen >= 1 && !JSON.stringify(rl).includes('0123456789'));
      await call('đổi trạng thái đơn khi đang xin hoàn tiền → 409', 'PATCH', '/admin/orders/' + r1.code, { status: 'confirmed' }, { expect: [409] });
      await call('đánh dấu hoàn tiền khi chưa duyệt → 409', 'PATCH', '/admin/orders/' + r1.code + '/payment', { status: 'refunded', ref: 'X1' }, { expect: [409] });
      token = accLogin.accessToken;
      await call('kế toán (chỉ xem đơn hàng) duyệt → 403', 'POST', '/admin/orders/' + r1.code + '/refund/approve', {}, { expect: [403] });
      token = adminToken;
      const ap = await Promise.all([1, 2].map(() => fetch(BASE + '/api/admin/orders/' + r1.code + '/refund/approve', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: '{}' }).then((r) => r.status)));
      const [r1row] = await sql`SELECT status, payment_status FROM orders WHERE code = ${r1.code}`;
      check('duyệt (bấm 2 lần cùng lúc) → huỷ 1 lần, trả đúng kho, tiền vẫn chờ hoàn', ap.sort().join() === '200,409' && r1row.status === 'cancelled' && r1row.payment_status === 'paid' && (await stockOf()) === rs0, ap.join() + ' ' + JSON.stringify(r1row));
      token = retUser.accessToken;
      await call('rút yêu cầu đã duyệt → 409', 'POST', rfPath(r1.code, '/withdraw'), {}, { expect: [409] });
      token = accLogin.accessToken;
      const rd = (await call('kế toán xem yêu cầu đã duyệt', 'GET', '/admin/orders/' + r1.code + '/refund')).refund;
      check('kế toán thấy đủ số tài khoản + QR chuyển tiền', rd.accountNumber === '0123456789' && /^<svg/.test(rd.qrSvg) && rd.content === 'HOAN TIEN ' + r1.code);
      await call('hoàn tiền không có mã giao dịch → 400', 'PATCH', '/admin/orders/' + r1.code + '/payment', { status: 'refunded' }, { expect: [400] });
      await call('đơn đã duyệt hoàn không chuyển về chưa thu → 409', 'PATCH', '/admin/orders/' + r1.code + '/payment', { status: 'unpaid' }, { expect: [409] });
      await call('kế toán ghi đã hoàn tiền', 'PATCH', '/admin/orders/' + r1.code + '/payment', { status: 'refunded', ref: 'FTHOAN1' });
      await call('sửa lại sau khi đã hoàn → 409', 'PATCH', '/admin/orders/' + r1.code + '/payment', { status: 'unpaid' }, { expect: [409] });
      token = retUser.accessToken;
      const rdone = (await call('khách xem đơn đã hoàn tiền', 'GET', '/orders/' + r1.code)).order;
      check('khách thấy đã hoàn tiền + mã giao dịch', rdone.paymentStatus === 'refunded' && rdone.refund.status === 'refunded' && rdone.refund.refundRef === 'FTHOAN1');
      // Từ chối → đơn giữ nguyên, sau đó giao và hoàn thành thì hết quyền huỷ
      const r2 = await paidOrder('2');
      await call('gửi yêu cầu đơn 2', 'POST', rfPath(r2.code), rfBody, { expect: [201] });
      token = adminToken;
      await call('từ chối không ghi lý do → 400', 'POST', '/admin/orders/' + r2.code + '/refund/reject', { note: '' }, { expect: [400] });
      await call('từ chối có lý do', 'POST', '/admin/orders/' + r2.code + '/refund/reject', { note: 'Hàng đã đóng gói theo yêu cầu' });
      token = retUser.accessToken;
      const rno = (await call('khách xem yêu cầu bị từ chối', 'GET', '/orders/' + r2.code)).order;
      check('từ chối → đơn giữ nguyên, khách thấy lý do', rno.status === 'pending' && rno.paymentStatus === 'paid' && rno.refund.status === 'rejected' && /đóng gói/.test(rno.refund.decisionNote));
      for (const st of ['shipping', 'completed']) {
        token = adminToken;
        await call('đơn 2 chuyển sang ' + st, 'PATCH', '/admin/orders/' + r2.code, { status: st });
        token = retUser.accessToken;
        await call('đơn ' + st + ': khách xin hoàn tiền → 409', 'POST', rfPath(r2.code), rfBody, { expect: [409] });
        await call('đơn ' + st + ': khách huỷ → 409', 'POST', '/orders/' + r2.code + '/cancel', {}, { expect: [409] });
      }
      token = adminToken;
      await call('đơn đã hoàn thành: admin huỷ → 409', 'PATCH', '/admin/orders/' + r2.code, { status: 'cancelled' }, { expect: [409] });
      const c4 = (await (token = retUser.accessToken, call('đặt đơn COD chưa trả tiền', 'POST', '/orders', orderBody([{ id: siProductId, qty: 1 }], { idempotencyKey: 'smoke-rf4-' + run }), { expect: [201] }))).order;
      await call('xin hoàn tiền đơn chưa thanh toán → 409', 'POST', rfPath(c4.code), rfBody, { expect: [409] });
      await call('huỷ đơn COD', 'POST', '/orders/' + c4.code + '/cancel', {});
      token = adminToken;
    }
    // Giới hạn 5 đơn sỉ chưa thanh toán: huỷ bớt một đơn thì đặt lại được ngay
    await call('mở giá sỉ để thử giới hạn 5 đơn', 'PUT', '/admin/wholesale-prices', wsBody);
    token = retUser.accessToken;
    const wsNew = (n, expect) => call('đơn sỉ thứ ' + n, 'POST', '/pricing/wholesale/order', { ...wsOrder, idempotencyKey: 'smoke-lim' + n + '-' + run }, { expect: [expect] });
    const limits = [];
    for (let n = 1; n <= 5; n += 1) limits.push(await wsNew(n, 201));
    const wsBlock = await wsNew(6, 409);
    check('đơn sỉ thứ 6 bị chặn, có hướng dẫn huỷ bớt', wsBlock.code === 'too_many_pending' && /huỷ bớt/.test(wsBlock.error), JSON.stringify(wsBlock));
    await call('khách huỷ một đơn sỉ', 'POST', '/orders/' + limits[0].code + '/cancel', {});
    await wsNew(7, 201);
    await wsNew(8, 409);
    await sql`UPDATE orders SET payment_status = 'paid' WHERE code = ${limits[1].code}`;
    await wsNew(9, 201);
    await sql`UPDATE orders SET status = 'cancelled' WHERE user_id = ${retUserId} AND status = 'pending' AND id IN (SELECT order_id FROM order_items WHERE price_source = 'wholesale')`;
    token = adminToken;
  }
  // Đơn sỉ lớn (từ 500 triệu) vẫn chọn chuyển khoản được, tiền về khớp đúng tổng thì tự xác nhận.
  await call('mở lại giá sỉ để thử đơn lớn', 'PUT', '/admin/wholesale-prices', wsBody);
  token = retUser.accessToken;
  const wsBig = await call('đặt sỉ 200 tấn (2,469 tỷ) bằng chuyển khoản', 'POST', '/pricing/wholesale/order', { ...wsOrder, lines: [{ line: wsLine, tons: 200, price: 12345 }], payment: 'bank', idempotencyKey: 'smoke-wsbig-' + run });
  const wsBigView = await call('khách xem đơn sỉ lớn', 'GET', '/orders/' + wsBig.code);
  const wsBigPay = wsBigView.order.bankTransfer;
  check('đơn sỉ lớn: có QR đúng số tiền', wsBigPay && wsBigPay.amount === 2469000000 && wsBigPay.content === wsBig.code && /^<svg/.test(wsBigPay.qrSvg), JSON.stringify(wsBigView).slice(0, 200));
  const tBig = await hook(txn('big', { accountNumber: accA, content: wsBig.code, transferAmount: 2469000000 }));
  const [wsBigPaid] = await sql`SELECT payment_status FROM orders WHERE code = ${wsBig.code}`;
  check('đơn sỉ lớn: tiền về → tự xác nhận đã thanh toán', tBig.data.status === 'matched' && wsBigPaid.payment_status === 'paid', JSON.stringify(tBig.data));
  token = adminToken;
  await sql`DELETE FROM app_settings WHERE key = 'wholesale'`;
  if (wsBefore.length) await sql`INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ('wholesale', ${wsBefore[0].value}, ${wsBefore[0].updated_at}, ${wsBefore[0].updated_by})`;
  const t7 = await hook(txn(7, { content: 'chuyen tien mua gao', transferAmount: 100000 }));
  check('sai nội dung (không có mã) → cần xử lý', t7.data.status === 'review');
  const t8 = await hook(txn(8, { content: o4.code, transferAmount: o4.total - 1000 }));
  check('sai số tiền → cần xử lý, đơn chưa thanh toán', t8.data.status === 'review');
  const t9 = await hook(txn(9, { content: o4.code, transferAmount: o4.total, transferType: 'out' }));
  check('giao dịch tiền ra → bỏ qua', t9.data.status === 'ignored');
  const t10 = await hook(txn(10, { accountNumber: '99' + tail, content: o4.code, transferAmount: o4.total }));
  check('tiền về tài khoản lạ → cần xử lý', t10.data.status === 'review');
  const [{ n: o4paid }] = await sql`SELECT COUNT(*)::int AS n FROM orders WHERE code = ${o4.code} AND payment_status = 'paid'`;
  check('đơn 4 chưa bị đánh dấu thanh toán bởi giao dịch sai', o4paid === 0);
  // Kế toán xử lý tay giao dịch sai số tiền.
  token = accLogin.accessToken;
  const reviewList = await call('kế toán xem giao dịch cần xử lý', 'GET', '/admin/bank-transactions?status=review');
  const t8row = (reviewList.transactions || []).find((x) => x.providerTxnId === 'smk' + run + '-8');
  check('danh sách cần xử lý có giao dịch sai số tiền + lý do', t8row && /khác tổng đơn/.test(t8row.reason), JSON.stringify(t8row));
  await call('gắn đơn thiếu ghi chú → 400', 'POST', '/admin/bank-transactions/' + t8row.id + '/resolve', { action: 'assign', orderCode: o4.code, note: '' }, { expect: [400] });
  const asg = await call('kế toán gắn giao dịch vào đơn 4', 'POST', '/admin/bank-transactions/' + t8row.id + '/resolve', { action: 'assign', orderCode: o4.code, note: 'Khách xác nhận chuyển thiếu, thu phần còn lại khi giao' });
  const [po4] = await sql`SELECT payment_status, paid_by FROM orders WHERE code = ${o4.code}`;
  check('gắn tay: đơn đã thanh toán, báo số tiền lệch', po4.payment_status === 'paid' && po4.paid_by === accEmail && asg.amountMatches === false);
  await call('xử lý lại giao dịch đã xử lý → 409', 'POST', '/admin/bank-transactions/' + t8row.id + '/resolve', { action: 'ignore', note: 'thử lại lần nữa' }, { expect: [409] });
  const t7row = (reviewList.transactions || []).find((x) => x.providerTxnId === 'smk' + run + '-7');
  await call('đánh dấu giao dịch không gắn đơn', 'POST', '/admin/bank-transactions/' + t7row.id + '/resolve', { action: 'ignore', note: 'Tiền khách khác, đã hoàn lại' });
  token = adminToken;
  // Ngừng hoạt động tài khoản đang mặc định (A) → B thành mặc định; đơn 5 (chụp A, chưa trả) hiển thị B, dữ liệu đơn giữ A.
  const deA = await call('ngừng hoạt động tài khoản mặc định A', 'POST', '/admin/bank-accounts/' + rowA.id + '/deactivate', {});
  check('A ngừng hoạt động → B thành mặc định', (deA.accounts || []).find((a) => a.id === rowA.id).isActive === false && (deA.accounts || []).find((a) => a.isDefault).id === rowB.id);
  token = retUser.accessToken;
  const d5 = await call('khách xem đơn chụp tài khoản đã ngừng', 'GET', '/orders/' + o5.code);
  const [snap5] = await sql`SELECT pay_account_number FROM orders WHERE code = ${o5.code}`;
  check('đơn cũ: hiển thị tài khoản đang hoạt động (B), lịch sử đơn vẫn giữ A', d5.order.bankTransfer && d5.order.bankTransfer.accountNumber === accB && snap5.pay_account_number === accA);
  token = adminToken;
  await call('đặt mặc định cho tài khoản ngừng hoạt động → 409', 'POST', '/admin/bank-accounts/' + rowA.id + '/default', {}, { expect: [409] });
  await call('xoá tài khoản đã có đơn / giao dịch → 409', 'DELETE', '/admin/bank-accounts/' + rowA.id, undefined, { expect: [409] });
  await call('xoá tài khoản chưa dùng (C)', 'DELETE', '/admin/bank-accounts/' + rowC.id);
  const bAudit = await sql`SELECT summary FROM audit_logs WHERE module = 'bank-accounts' AND created_at >= ${Math.floor(Date.now() / 1000) - 600}`;
  check('nhật ký: thêm / đặt mặc định / ngừng hoạt động / liên kết SePay / xoá', ['Thêm tài khoản ngân hàng', 'Đặt tài khoản ngân hàng mặc định', 'Ngừng hoạt động tài khoản ngân hàng', 'Cập nhật liên kết SePay của tài khoản', 'Xoá tài khoản ngân hàng'].every((x) => bAudit.some((r) => String(r.summary).startsWith(x))), JSON.stringify([...new Set(bAudit.map((r) => r.summary))]));

  // Báo giá thanh toán công nợ vượt hạn mức → 409 (báo giá 21.750.000 > 5tr) — kiểm ở luồng đồng ý báo giá.
  const cAudit = await sql`SELECT summary FROM audit_logs WHERE module = 'credit-applications' AND target LIKE ${capp.id + '%'}`;
  check('nhật ký: duyệt + yêu cầu bổ sung + tải tài liệu', cAudit.some((r) => /Phê duyệt/.test(r.summary)) && cAudit.some((r) => /trạng thái/.test(r.summary)) && cAudit.some((r) => /Tải tài liệu/.test(r.summary)), JSON.stringify(cAudit.map((r) => r.summary)));

  // ---------- bảo hiểm: đăng ký bằng Bản yêu cầu + OTP, theo số seri bao bì hoặc theo suất của đơn web ----------
  {
    const [prog] = await sql`SELECT id, benefit_mode, quality_title, quality_items, quota_total, status FROM insurance_programs WHERE id = 'prog-vietcam-pa30'`;
    bh_prev = prog;
    // Bài này chạy ngay sau các bài kích hoạt khác: xoá bộ đếm để không bị 429 nhầm.
    const resetInsLimits = () => sql`DELETE FROM _rate_limits WHERE key LIKE 'ins-%'`;
    await resetInsLimits();
    token = adminToken;
    await call('BH: admin đặt bảo hiểm kép + chất lượng gạo', 'PATCH', '/admin/programs/prog-vietcam-pa30', {
      benefitMode: 'all', qualityTitle: 'Bảo hiểm chất lượng gạo',
      qualityItems: ['Đảm bảo chất lượng', 'An toàn vệ sinh thực phẩm', ''],
    });
    const adminProg = (await call('BH: admin đọc chương trình', 'GET', '/admin/programs')).programs.find((p) => p.id === 'prog-vietcam-pa30');
    check('BH: lưu 2 dòng cam kết (bỏ dòng trống), kiểu quyền lợi', adminProg && adminProg.qualityItems.length === 2 && adminProg.benefitMode === 'all', JSON.stringify(adminProg && adminProg.qualityItems));
    const pub = await call('BH: poster công khai', 'GET', '/insurance/program', undefined, { auth: false });
    check('BH: poster có bảo hiểm kép + cam kết, không lộ hạn mức/phí', pub.program.benefitMode === 'all' && pub.program.qualityItems.length === 2 && !('premiumFee' in pub.program) && Array.isArray(pub.program.bags), JSON.stringify(pub.program).slice(0, 160));
    check('BH: poster lấy tối đa 3 ảnh bao bì thật, túi nhẹ trước', pub.program.bags.length <= 3 && pub.program.bags.every((b, i, a) => b.kg > 0 && b.image && b.href.startsWith('/san-pham/') && (i === 0 || a[i - 1].kg <= b.kg)), JSON.stringify(pub.program.bags));
    await call('BH: mã suất không tồn tại → 404', 'GET', '/insurance/lookup?code=KHONGCO' + run, undefined, { auth: false, expect: [404] });
    // Mã cũ: form kích hoạt bao bì trước đây đã thay bằng Bản yêu cầu + OTP → máy khách chưa tải lại trang nhận 410.
    const oldForm = await call('BH: form bao bì cũ → 410, nhắc tải lại trang', 'POST', '/insurance/activate', { mode: 'packaging', relation: 'self', name: 'A', idNumber: '079000000000', consent: true }, { auth: false, expect: [410] });
    check('BH: form cũ trả mã "reload"', oldForm && oldForm.code === 'reload', JSON.stringify(oldForm));

    const bhEmail = 'smoke-' + run + '-bh@test.local';
    const bhUser = await call('BH: khách đăng ký', 'POST', '/auth/signup', { email: bhEmail, password: 'smokepass123', name: 'Khách Bảo Hiểm', phone: '0911000111' });
    const bhToken = bhUser.accessToken;
    const other = await call('BH: khách khác đăng ký', 'POST', '/auth/signup', { email: 'smoke-' + run + '-bh2@test.local', password: 'smokepass123', name: 'Người Lạ', phone: '0911000222' });
    // CCCD 12 số: chữ số 4–6 mã hoá giới tính + năm sinh (0 90 → Nam 1990; 3 15 → Nữ 2015; 1 55 → Nữ 1955).
    const tail6 = String(Date.now()).slice(-6);
    const cSelf = '079090' + tail6, cChild = '080315' + tail6, cElder = '081155' + tail6;
    const buyer = { name: 'Khách Bảo Hiểm', idNumber: cSelf, dob: '1990-02-03', gender: 'Nam', phone: '0911000111', email: bhEmail, address: '1 Lê Lợi, Quận 1, TP. Hồ Chí Minh' };
    const child = { name: 'Bé Na', idNumber: cChild, dob: '2015-06-01', gender: 'Nữ', phone: '0911000111', relation: 'Con' };
    const appOf = (extra) => ({ insurer: 'baominh', buyer, insuredSameAsBuyer: true, consent: true, ...extra });
    // Ảnh seri: PNG thật, thêm byte đệm cho đủ dung lượng tối thiểu 1KB.
    const photo = 'data:image/png;base64,' + Buffer.concat([Buffer.from(png), Buffer.alloc(2048)]).toString('base64');

    // --- Đơn web: đặt đơn → có suất chờ đăng ký ---
    token = bhToken;
    const wo = await call('BH đơn web: đặt 6 túi', 'POST', '/orders', {
      items: [{ id: siProductId, qty: 6 }], name: 'Khách Bảo Hiểm', phone: '0911000111', email: bhEmail,
      province: 'TP. Hồ Chí Minh', district: 'Quận 1', ward: 'Bến Nghé', detail: '1 Lê Lợi',
      shipping: 'standard', payment: 'cod', idempotencyKey: 'smoke-bhw-' + run,
    });
    const woCode = (wo.order && wo.order.code) || wo.code;
    const before = await call('BH đơn web: chi tiết trước khi xác nhận', 'GET', '/orders/' + woCode);
    const ins = (before.order && before.order.insurance) || [];
    check('BH đơn web: 6 túi 5kg → 3 suất, chưa đăng ký nên chưa có hiệu lực', ins.length === 3 && ins.every((p) => p.status === 'issued'), JSON.stringify(ins).slice(0, 200));
    await call('BH đơn web: chủ đơn xem suất sắp đăng ký', 'GET', '/insurance/policies/' + ins[0].code + '/slot');
    token = other.accessToken;
    await call('BH đơn web: người khác xem suất → 404', 'GET', '/insurance/policies/' + ins[0].code + '/slot', undefined, { expect: [404] });

    // Mã OTP chỉ trả về khi server chạy thử (OTP_DEV_MODE=1). Có cấu hình SMS / email thật thì KHÔNG chạy, để không gửi tin thật.
    const live = await sql`SELECT key FROM app_settings WHERE key IN ('sms', 'mail', 'otp')`;
    const otpReady = process.env.OTP_DEV_MODE === '1' && !live.length && !process.env.ESMS_API_KEY;
    check('BH: môi trường thử OTP (cần OTP_DEV_MODE=1, chưa cấu hình SMS/email thật)', otpReady, 'bỏ qua các bài đăng ký bằng OTP' + (live.length ? ' — app_settings có: ' + live.map((r) => r.key).join(', ') : ''));
    if (otpReady) {
      const askOtp = async (label, body, opts) => { await resetInsLimits(); return call(label, 'POST', '/insurance/apply/otp', body, opts); };
      const confirm = (label, otp, body, opts) => call(label, 'POST', '/insurance/apply/confirm', { otpId: otp.otpId, code: otp.devCode, ...body }, opts);

      // --- Mua ngoài: số seri trên bao bì ---
      token = bhToken;
      const serial = 'SMK' + run.toUpperCase();
      const bySerial = { application: appOf({ riceType: 'tim-than', serial }), serialPhoto: photo };
      const withApp = (extra) => ({ ...bySerial, application: { ...bySerial.application, ...extra } });
      await askOtp('BH seri: chưa đăng nhập → 401', bySerial, { auth: false, expect: [401] });
      const e1 = await askOtp('BH seri: CCCD sai định dạng → 400', withApp({ buyer: { ...buyer, idNumber: '12345' } }), { expect: [400] });
      check('BH seri: lỗi CCCD chỉ đúng ô', e1 && e1.field === 'buyer.idNumber', JSON.stringify(e1));
      const e2 = await askOtp('BH seri: người thân thiếu ngày sinh → 400', withApp({ insuredSameAsBuyer: false, insured: { ...child, dob: '' } }), { expect: [400] });
      check('BH seri: lỗi ngày sinh chỉ đúng ô', e2 && e2.field === 'insured.dob', JSON.stringify(e2));
      await askOtp('BH seri: ngày sinh tương lai → 400', withApp({ insuredSameAsBuyer: false, insured: { ...child, dob: '2999-01-01' } }), { expect: [400] });
      const e3 = await askOtp('BH seri: chưa đồng ý điều khoản → 400', withApp({ consent: false }), { expect: [400] });
      check('BH seri: lỗi đồng ý chỉ đúng ô', e3 && e3.field === 'consent', JSON.stringify(e3));
      const e4 = await askOtp('BH seri: thiếu ảnh seri → 400', { application: bySerial.application }, { expect: [400] });
      check('BH seri: lỗi ảnh chỉ đúng ô', e4 && e4.field === 'serialPhoto', JSON.stringify(e4));
      const e5 = await askOtp('BH seri: gạo khác chỉ có 1 seri → 400', withApp({ riceType: 'other' }), { expect: [400] });
      check('BH seri: đòi seri túi thứ 2', e5 && e5.field === 'serial2', JSON.stringify(e5));

      const otp1 = await askOtp('BH seri: gửi mã OTP', bySerial);
      check('BH seri: có mã thử, số điện thoại được che', /^\d{6}$/.test(otp1.devCode || '') && !JSON.stringify(otp1).includes(buyer.phone), JSON.stringify(otp1));
      await confirm('BH seri: OTP sai → 400', otp1, { ...bySerial, code: otp1.devCode === '000000' ? '111111' : '000000' }, { expect: [400] });
      const changed = await confirm('BH seri: đổi nội dung sau khi gửi mã → 409', otp1, withApp({ buyer: { ...buyer, address: '2 Lê Lợi, Quận 1' } }), { expect: [409] });
      check('BH seri: báo phải gửi lại mã', changed && changed.code === 'otp_payload', JSON.stringify(changed));
      token = other.accessToken;
      await confirm('BH seri: người khác dùng mã OTP → 409', otp1, bySerial, { expect: [409] });
      token = bhToken;
      const race = await Promise.all([1, 2, 3].map(() => fetch(BASE + '/api/insurance/apply/confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ ...bySerial, otpId: otp1.otpId, code: otp1.devCode }),
      }).then((r) => r.status)));
      check('BH seri: 3 lần xác nhận đồng thời → đúng 1 lần 201', race.filter((x) => x === 201).length === 1 && race.filter((x) => x === 409).length === 2, race.join(','));
      const used = await askOtp('BH seri: seri đã dùng → 409', bySerial, { expect: [409] });
      check('BH seri: báo seri đã dùng', used && used.code === 'serial_used', JSON.stringify(used));

      const forChild = { application: appOf({ riceType: 'other', serial: serial + 'A', serial2: serial + 'B', insuredSameAsBuyer: false, insured: child }), serialPhoto: photo, serialPhoto2: photo };
      const otp2 = await askOtp('BH seri: gửi OTP cho người thân (2 seri)', forChild);
      const ok2 = await confirm('BH seri: đăng ký cho người thân', otp2, forChild, { expect: [201] });
      check('BH seri: người thân được ghi đúng, có hiệu lực, CCCD bị che', ok2 && ok2.policy && ok2.policy.relation === 'relative' && ok2.policy.beneficiaryName === 'Bé Na' && ok2.policy.status === 'activated' && !JSON.stringify(ok2).includes(cChild), JSON.stringify(ok2).slice(0, 200));
      const [proof] = await sql`SELECT consent_at, consent_version, source, id_hash, proof_key FROM insurance_policies WHERE code = ${ok2.policy.code}`;
      check('BH seri: lưu bằng chứng đồng ý + ảnh seri + nguồn bao bì, CCCD băm', proof && proof.consent_at > 0 && proof.consent_version && proof.source === 'packaging' && proof.proof_key && /^[0-9a-f]{64}$/.test(proof.id_hash || ''));

      // Suất hết hạn hiện đúng trạng thái; danh sách không lộ CCCD.
      await sql`UPDATE insurance_policies SET expires_at = ${Math.floor(Date.now() / 1000) - 60} WHERE code = ${ok2.policy.code}`;
      const mine = await call('BH: khách xem suất của mình', 'GET', '/insurance/mine');
      const bags = ((mine && mine.policies) || []).filter((p) => !ins.some((q) => q.code === p.code));
      check('BH: 2 suất bao bì (1 hiệu lực, 1 hết hạn), không lộ đủ CCCD', bags.map((p) => p.status).sort().join() === 'activated,expired' && !JSON.stringify(mine).includes(cSelf) && !JSON.stringify(mine).includes(cChild), JSON.stringify(bags.map((p) => p.status)));

      // Hết hạn mức / tạm dừng chương trình → không nhận đăng ký mới.
      const extra = withApp({ serial: serial + 'C' });
      const [cnt] = await sql`SELECT COUNT(*)::int AS n FROM insurance_policies WHERE program_id = 'prog-vietcam-pa30' AND status <> 'cancelled'`;
      await sql`UPDATE insurance_programs SET quota_total = ${cnt.n} WHERE id = 'prog-vietcam-pa30'`;
      const full = await askOtp('BH seri: hết hạn mức → 409', extra, { expect: [409] });
      check('BH seri: báo hết suất', full && full.code === 'quota', JSON.stringify(full));
      await sql`UPDATE insurance_programs SET quota_total = ${prog.quota_total}, status = 'paused' WHERE id = 'prog-vietcam-pa30'`;
      await askOtp('BH seri: chương trình tạm dừng → 409', extra, { expect: [409] });
      await sql`UPDATE insurance_programs SET status = ${prog.status} WHERE id = 'prog-vietcam-pa30'`;

      token = adminToken;
      const adm = await call('BH: admin lọc suất đăng ký từ bao bì', 'GET', '/admin/policies?source=packaging&q=' + encodeURIComponent('Bé Na'));
      check('BH: admin thấy suất bao bì kèm quan hệ', adm && adm.policies.some((p) => p.code === ok2.policy.code && p.source === 'packaging' && p.relation === 'relative' && p.beneficiaryDob === '2015-06-01'));

      // --- Đơn web: đăng ký trước khi xác nhận đơn → có hiệu lực lúc xác nhận ---
      token = bhToken;
      const forOrder = { application: appOf(), policyCode: ins[0].code };
      const otp3 = await askOtp('BH đơn web: gửi mã OTP', forOrder);
      const reg = await confirm('BH đơn web: đăng ký suất 1', otp3, forOrder, { expect: [201] });
      check('BH đơn web: đơn chưa xác nhận thì suất chưa có hiệu lực', reg && reg.policy && reg.policy.status === 'issued', JSON.stringify(reg).slice(0, 200));
      const again = await askOtp('BH đơn web: đăng ký lại suất đã đăng ký → 409', forOrder, { expect: [409] });
      check('BH đơn web: báo suất đã đăng ký', again && again.code === 'slot_done', JSON.stringify(again));
      token = adminToken;
      await call('BH đơn web: admin xác nhận đơn', 'PATCH', '/admin/orders/' + woCode, { status: 'confirmed' });
      const rowOf = async (code) => (await sql`SELECT i.status, i.user_id, i.source, i.expires_at - i.activated_at AS span, p.duration_days FROM insurance_policies i JOIN insurance_programs p ON p.id = i.program_id WHERE i.code = ${code}`)[0];
      const r1 = await rowOf(ins[0].code);
      check('BH đơn web: xác nhận đơn → suất đã đăng ký có hiệu lực, đúng thời hạn chương trình', r1 && r1.status === 'activated' && r1.user_id && r1.source === 'order' && Number(r1.span) === Number(r1.duration_days) * 86400, JSON.stringify(r1));
      const r2 = await rowOf(ins[1].code);
      check('BH đơn web: suất chưa đăng ký vẫn chờ', r2 && r2.status === 'issued', JSON.stringify(r2));
    }

    // --- Khai trực tiếp người được bảo hiểm cho suất đơn web (/declare) ---
    if (!otpReady) {
      token = adminToken;
      await call('BH đơn web: admin xác nhận đơn', 'PATCH', '/admin/orders/' + woCode, { status: 'confirmed' });
    }
    await resetInsLimits();
    const dec = (label, p, body, expect) => call(label, 'POST', '/insurance/policies/' + p.code + '/declare', { consent: true, relation: 'relative', name: 'Bà Năm', idNumber: cElder, dob: '1955-05-05', phone: '0911000333', ...body }, { expect });
    token = other.accessToken;
    await dec('BH đơn web: người khác khai suất → 404', ins[1], {}, [404]);
    token = bhToken;
    await dec('BH đơn web: khai CCCD sai → 400', ins[1], { idNumber: '0831' }, [400]);
    await dec('BH đơn web: khai thiếu ngày sinh → 400', ins[1], { dob: '' }, [400]);
    const d1 = await dec('BH đơn web: khai suất 2 cho người thân', ins[1], {}, [200]);
    check('BH đơn web: đơn đã xác nhận → có hiệu lực ngay, CCCD được che', d1 && d1.policy && d1.policy.status === 'activated' && d1.policy.beneficiaryName === 'Bà Năm' && !JSON.stringify(d1).includes(cElder), JSON.stringify(d1).slice(0, 200));
    await dec('BH đơn web: khai lại suất đã khai → 409', ins[1], {}, [409]);
    token = adminToken;
    await call('BH đơn web: admin huỷ đơn', 'PATCH', '/admin/orders/' + woCode, { status: 'cancelled' });
    token = bhToken;
    await dec('BH đơn web: đơn huỷ → không khai được nữa (409)', ins[2], {}, [409]);
    token = adminToken;
  }

  // ---------- khoá tạm khi sai mật khẩu nhiều lần ----------
  const statuses = [];
  for (let i = 0; i < 5; i++) {
    const r = await rawAuth('/auth/login', { body: { email: custEmail, password: 'sai-mat-khau-' + i } });
    statuses.push(r.status);
  }
  check('sai 5 lần → tài khoản tạm khoá (429 ở lần thứ 5)', statuses.slice(0, 4).every((x) => x === 401) && statuses[4] === 429, statuses.join(','));
  const whileLocked = await rawAuth('/auth/login', { body: { email: custEmail, password: 'smokepass123' } });
  check('đang tạm khoá thì đúng mật khẩu cũng không vào được', whileLocked.status === 429, 'status ' + whileLocked.status);
  await sql`UPDATE app_users SET locked_until = 0 WHERE email = ${custEmail}`;
  // Bài này kiểm tra khoá THEO TÀI KHOẢN; bỏ bộ đếm theo IP (30 lần/15 phút) để lượt chạy dài không bị 429 nhầm.
  await sql`DELETE FROM _rate_limits WHERE key LIKE 'login-ip:%'`;
  const unlocked = await rawAuth('/auth/login', { body: { email: custEmail, password: 'smokepass123' } });
  check('hết thời gian khoá → đăng nhập lại được, bộ đếm về 0', unlocked.status === 200, 'status ' + unlocked.status);
  const legacyHash = await sql`SELECT password_hash FROM app_users WHERE email = ${custEmail}`;
  check('mật khẩu lưu bằng bcrypt', /^\$2[aby]\$/.test(legacyHash[0].password_hash || ''));

  // ---------- website đầu tư ----------
  {
    const T = 'Smoke dự án ' + run;
    const N = 'Smoke NĐT ' + run;
    const project = { title: T, category: 'factory', phase: 'active', summary: 'Mô tả ngắn cho dự án kiểm thử.', facts: [{ label: 'Quy mô', value: '1 ha' }], milestones: [], gallery: [], progress: 40, published: false };
    const lead0 = { name: N, phone: '0900 000 000', investorType: 'personal', consent: true };
    const made = await call('đầu tư: thêm dự án nháp', 'POST', '/admin/invest/projects', project);
    let site = await call('đầu tư: trang công khai', 'GET', '/invest', undefined, { auth: false });
    check('đầu tư: bản nháp không lộ ra ngoài', !JSON.stringify(site).includes(T));
    await call('đầu tư: quan tâm dự án nháp → 400', 'POST', '/invest/inquiries', { ...lead0, projectId: made.id }, { auth: false, expect: [400] });
    await call('đầu tư: ảnh javascript: → 400', 'POST', '/admin/invest/projects', { ...project, cover: 'javascript:alert(1)' }, { expect: [400] });
    await call('đầu tư: đăng khi thiếu mô tả → 400', 'PUT', '/admin/invest/projects/' + made.id, { ...project, summary: '', published: true }, { expect: [400] });
    await call('đầu tư: đăng dự án', 'PUT', '/admin/invest/projects/' + made.id, { ...project, published: true });
    site = await call('đầu tư: tải lại trang công khai', 'GET', '/invest', undefined, { auth: false });
    const shown = site.projects.find((p) => p.title === T);
    check('đầu tư: dự án đã đăng hiện đủ thông số', shown && shown.progress === 40 && shown.facts[0].value === '1 ha');
    const page = await fetch(BASE + '/dau-tu/du-an/' + shown.slug);
    check('đầu tư: trang dự án dựng sẵn tiêu đề', page.status === 200 && (await page.text()).includes('<title>' + T));
    for (const [path, name] of [['du-an', 'Dự án'], ['doi-tac', 'Đối tác'], ['gioi-thieu', 'Giới thiệu'], ['giay-to', 'Giấy tờ'], ['hop-tac', 'Hợp tác đầu tư'], ['linh-vuc', 'Lĩnh vực hoạt động'], ['linh-vuc/nong-nghiep', 'Nông nghiệp'], ['linh-vuc/cong-nghiep', 'Bất động sản, công nghiệp'], ['linh-vuc/thuong-mai', 'Thương mại, xuất nhập khẩu'], ['tin-tuc', 'Tin tức'], ['lien-he', 'Liên hệ đầu tư'], ['tim-kiem?q=gao', 'Tìm kiếm']]) {
      const res = await fetch(BASE + '/dau-tu/' + path);
      check('đầu tư: trang ' + name, res.status === 200 && (await res.text()).includes('<title>' + name + ' — Việt Cam Đầu Tư</title>'), String(res.status));
    }
    check('đầu tư: trang lạ → 404', (await fetch(BASE + '/dau-tu/constructor')).status === 404);
    check('đầu tư: dự án không tồn tại → 404', (await fetch(BASE + '/dau-tu/du-an/khong-co')).status === 404);
    if (/localhost|127\.0\.0\.1/.test(BASE)) {
      const http = await import('node:http');
      const visit = (host, path) => new Promise((resolve, reject) => http.get(BASE + path, { headers: { Host: host } }, (res) => {
        let body = '';
        res.on('data', (c) => { body += c; }).on('end', () => resolve({ status: res.statusCode, to: res.headers.location || '', body }));
      }).on('error', reject));
      const I = 'www.vietcam360.vn';
      const SHOP = 'https://www.vtvvietcam.vn';
      for (const [host, path, status, to] of [
        [I, '/', 200, ''], [I, '/du-an/' + shown.slug, 200, ''], [I, '/lien-he?utm_source=a', 200, ''], [I, '/du-an/khong-co', 404, ''],
        [I, '/kich-hoat?code=abc&path=kich-hoat&host=www.vietcam360.vn', 301, SHOP + '/kich-hoat?code=abc'], [I, '/bao-hiem', 301, SHOP + '/bao-hiem'], [I, '/san-pham/x', 301, SHOP + '/san-pham/x'],
        [I, '/tin-tuc/bai-cu-web-gao', 301, SHOP + '/tin-tuc/bai-cu-web-gao'], [I, '/?ref=VC1', 301, SHOP + '/?ref=VC1'], [I, '/admin/don-hang', 302, SHOP + '/admin/don-hang'],
        [I, '/dau-tu/du-an', 301, 'https://' + I + '/du-an'], ['www.vtvvietcam.vn', '/dau-tu/du-an', 301, 'https://' + I + '/du-an'],
        ['www.vtvvietcam.vn', '/', 200, ''], ['www.vtvvietcam.vn', '/tin-tuc', 200, ''], [I, '/api/products', 200, ''],
      ]) {
        const res = await visit(host, path);
        check('tên miền: ' + host + path + ' → ' + (to || status), res.status === status && res.to === to, res.status + ' ' + res.to);
      }
      check('tên miền: trang đầu tư có canonical vietcam360.vn', (await visit(I, '/')).body.includes('rel="canonical" href="https://www.vietcam360.vn/"'));
      const shop = (await visit('www.vtvvietcam.vn', '/')).body;
      check('tên miền: web gạo chỉ ghi vtvvietcam.vn', shop.includes('rel="canonical" href="' + SHOP + '/"') && !/cam ?360/i.test(shop));
    }
    await call('đầu tư: thiếu đồng ý liên hệ → 400', 'POST', '/invest/inquiries', { ...lead0, consent: false }, { auth: false, expect: [400] });
    await call('đầu tư: nhà đầu tư để lại thông tin', 'POST', '/invest/inquiries', { ...lead0, projectId: made.id }, { auth: false });
    const adm = await call('đầu tư: admin xem danh sách', 'GET', '/admin/invest');
    const lead = adm.leads.find((l) => l.name === N);
    check('đầu tư: admin nhận đúng nhà đầu tư', lead && lead.phone === '0900000000' && lead.projectTitle === T && lead.status === 'new');
    await call('đầu tư: cập nhật nhà đầu tư', 'PATCH', '/admin/invest/leads/' + lead.id, { status: 'contacted', note: 'smoke' });
    await call('đầu tư: chưa đăng nhập không xem được nhà đầu tư', 'GET', '/admin/invest', undefined, { auth: false, expect: [401] });
    const doc = { title: T, kind: 'Giấy chứng nhận', category: 'license', issuedOn: '2026-01-15', pages: ['/images/chung-nhan/oto-1.jpg'], projectId: made.id, published: true };
    await call('đầu tư: đăng giấy tờ chưa có ảnh → 400', 'POST', '/admin/invest/docs', { ...doc, pages: [] }, { expect: [400] });
    const madeDoc = await call('đầu tư: thêm giấy tờ', 'POST', '/admin/invest/docs', doc);
    site = await call('đầu tư: giấy tờ ra trang công khai', 'GET', '/invest', undefined, { auth: false });
    check('đầu tư: giấy tờ đúng dự án, đúng ngày', site.docs.some((d) => d.id === madeDoc.id && d.projectId === made.id && d.issuedOn === '2026-01-15'));
    await call('đầu tư: ẩn giấy tờ', 'PUT', '/admin/invest/docs/' + madeDoc.id, { ...doc, published: false });
    site = await call('đầu tư: tải lại sau khi ẩn', 'GET', '/invest', undefined, { auth: false });
    check('đầu tư: giấy tờ ẩn không lộ ra ngoài', !site.docs.some((d) => d.id === madeDoc.id));
    await call('đầu tư: xoá giấy tờ', 'DELETE', '/admin/invest/docs/' + madeDoc.id);
    const post = { title: T, summary: 'Mô tả ngắn cho bài viết kiểm thử.', body: 'Nội dung bài viết kiểm thử, đủ dài để được phép đăng lên website.', postedOn: '2026-01-15', published: false };
    await call('đầu tư: bài viết thiếu ngày → 400', 'POST', '/admin/invest/news', { ...post, postedOn: '' }, { expect: [400] });
    const madePost = await call('đầu tư: thêm bài viết nháp', 'POST', '/admin/invest/news', post);
    site = await call('đầu tư: tin tức công khai', 'GET', '/invest', undefined, { auth: false });
    check('đầu tư: bài nháp không lộ ra ngoài', !site.news.some((n) => n.id === madePost.id));
    await call('đầu tư: đăng bài viết', 'PUT', '/admin/invest/news/' + madePost.id, { ...post, published: true });
    site = await call('đầu tư: tin tức sau khi đăng', 'GET', '/invest', undefined, { auth: false });
    const shownPost = site.news.find((n) => n.id === madePost.id);
    const postPage = await fetch(BASE + '/dau-tu/tin-tuc/' + shownPost.slug);
    check('đầu tư: trang bài viết dựng sẵn tiêu đề', postPage.status === 200 && (await postPage.text()).includes('<title>' + T));
    check('đầu tư: bài viết không tồn tại → 404', (await fetch(BASE + '/dau-tu/tin-tuc/khong-co')).status === 404);
    await call('đầu tư: xoá bài viết', 'DELETE', '/admin/invest/news/' + madePost.id);
    const oldSettings = adm.settings;
    await call('đầu tư: email nội dung trang sai → 400', 'PUT', '/admin/invest/settings', { email: 'sai' }, { expect: [400] });
    await call('đầu tư: ảnh đầu trang từ web ngoài → 400', 'PUT', '/admin/invest/settings', { heroImage: 'https://example.com/a.jpg' }, { expect: [400] });
    await call('đầu tư: lưu nội dung trang', 'PUT', '/admin/invest/settings', { ...oldSettings, headline: T, heroImage: '/images/hero-1.jpg' });
    site = await call('đầu tư: nội dung trang mới', 'GET', '/invest', undefined, { auth: false });
    check('đầu tư: tiêu đề trang đổi theo admin', site.settings.headline === T && site.settings.heroImage === '/images/hero-1.jpg');
    await call('đầu tư: trả lại nội dung trang', 'PUT', '/admin/invest/settings', oldSettings);
    await call('đầu tư: xoá nhà đầu tư', 'DELETE', '/admin/invest/leads/' + lead.id);
    await call('đầu tư: xoá dự án', 'DELETE', '/admin/invest/projects/' + made.id);
  }
} catch (error) {
  results.push({ ok: false, label: 'LỖI SCRIPT', status: '-', note: String(error.stack || error).slice(0, 300) });
} finally {
  // dọn dữ liệu kiểm thử
  try {
    const users = await sql`SELECT id FROM app_users WHERE email LIKE ${'smoke-' + run + '%'}`;
    const ids = users.map((u) => u.id);
    const orders = ids.length ? await sql`SELECT id, code FROM orders WHERE user_id IN ${sql(ids)}` : [];
    const codes = orders.map((o) => o.code);
    if (ids.length) await sql`DELETE FROM quotations WHERE user_id IN ${sql(ids)}`;
    for (const uid of ids) await sql`DELETE FROM _rate_limits WHERE key LIKE ${'%rfq:' + uid + '%'}`;
    for (const uid of ids) await sql`DELETE FROM _rate_limits WHERE key LIKE ${'%credit-%:' + uid + '%'}`;
    if (ids.length && process.env.LOCAL_STORAGE_DIR) {
      const { rm } = await import('node:fs/promises');
      const { resolve } = await import('node:path');
      for (const uid of ids) {
        await rm(resolve(process.env.LOCAL_STORAGE_DIR) + '-private/credit/' + uid, { recursive: true, force: true });
        await rm(resolve(process.env.LOCAL_STORAGE_DIR) + '-private/insurance/' + uid, { recursive: true, force: true });
      }
    }
    await sql`DELETE FROM bank_transactions WHERE provider_txn_id LIKE ${'smk' + run + '-%'}`;
    if (ids.length) {
      await sql`DELETE FROM receivable_payments WHERE user_id IN ${sql(ids)}`;
      await sql`DELETE FROM receivables WHERE user_id IN ${sql(ids)}`;
      await sql`DELETE FROM credit_reconciliations WHERE user_id IN ${sql(ids)}`;
    }
    if (ids.length) await sql`DELETE FROM insurance_policies WHERE user_id IN ${sql(ids)}`;
    if (ids.length) await sql`DELETE FROM insurance_otps WHERE user_id IN ${sql(ids)}`;
    if (/localhost|127\.0\.0\.1/.test(BASE)) await sql`DELETE FROM _rate_limits WHERE key LIKE 'ins-%'`;
    if (bh_prev) {
      await sql`UPDATE insurance_programs SET benefit_mode = ${bh_prev.benefit_mode},
        quality_title = ${bh_prev.quality_title}, quality_items = ${bh_prev.quality_items}, quota_total = ${bh_prev.quota_total},
        status = ${bh_prev.status} WHERE id = ${bh_prev.id}`;
    }
    if (codes.length) {
      await sql`DELETE FROM insurance_policies WHERE order_code IN ${sql(codes)}`;
      await sql`DELETE FROM shipments WHERE order_code IN ${sql(codes)}`.catch(() => {});
      await sql`DELETE FROM order_items WHERE order_id IN ${sql(orders.map((o) => o.id))}`;
      await sql`DELETE FROM orders WHERE code IN ${sql(codes)}`;
    }
    if (pay_accounts.length) {
      await sql`DELETE FROM bank_accounts WHERE account_number IN ${sql(pay_accounts)}`;
      if (pay_prevDefault) await sql`UPDATE bank_accounts SET is_default = 1 WHERE id = ${pay_prevDefault} AND is_active = 1 AND NOT EXISTS (SELECT 1 FROM bank_accounts WHERE is_default = 1)`;
    }
    await sql`DELETE FROM reviews WHERE product_id = ${'smoke-' + run}`;
    await sql`DELETE FROM inventory_movements WHERE product_id = ${'smoke-' + run}`;
    await sql`DELETE FROM flash_sales WHERE name LIKE ${'Smoke flash%' + run}`;
    await sql`DELETE FROM products WHERE id = ${'smoke-' + run}`;
    await sql`DELETE FROM inventory_movements WHERE product_id = ${'smoke-' + run + '-si'}`;
    await sql`DELETE FROM products WHERE id = ${'smoke-' + run + '-si'}`;
    await sql`DELETE FROM price_lists WHERE name = ${'Smoke bảng giá ' + run}`;
    if (ids.length) await sql`DELETE FROM agents WHERE user_id IN ${sql(ids)}`;
    if (ids.length) await sql`DELETE FROM partner_applications WHERE user_id IN ${sql(ids)}`;
    await sql`DELETE FROM agents WHERE name IN ('Đại lý Smoke', 'Đại lý Smoke Web')`;
    await sql`DELETE FROM marketing_campaigns WHERE name = ${'Smoke ' + run}`;
    await sql`DELETE FROM reconciliations WHERE note = 'smoke'`;
    if (!process.env.SMOKE_KEEP_NOTIF) await sql`DELETE FROM admin_notifications WHERE created_at >= ${runStartSec}`.catch(() => {});
    if (ids.length) await sql`DELETE FROM admin_notification_state WHERE user_id IN ${sql(ids)}`.catch(() => {});
    if (ids.length) await sql`DELETE FROM app_users WHERE id IN ${sql(ids)}`;
    await sql`DELETE FROM _rate_limits WHERE key LIKE ${'%smoke-%'}`;
    if (/localhost|127\.0\.0\.1/.test(BASE)) await sql`DELETE FROM _rate_limits WHERE key LIKE 'login-ip:%' OR key LIKE 'signup:%'`;
    await sql`DELETE FROM roles WHERE key LIKE 'custom_smoke%'`.catch(() => {});
    await sql`DELETE FROM banners WHERE title LIKE ${'Smoke%' + run}`;
    await sql`DELETE FROM invest_projects WHERE title = ${'Smoke dự án ' + run}`;
    await sql`DELETE FROM invest_docs WHERE title = ${'Smoke dự án ' + run}`;
    await sql`DELETE FROM invest_news WHERE title = ${'Smoke dự án ' + run}`;
    await sql`DELETE FROM invest_leads WHERE name = ${'Smoke NĐT ' + run}`;
    if (/localhost|127\.0\.0\.1/.test(BASE)) await sql`DELETE FROM _rate_limits WHERE key LIKE 'invest-lead:%'`;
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
