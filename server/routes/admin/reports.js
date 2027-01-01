// Admin — dashboard tổng quan, báo cáo và đối soát.

import { json, bad, cleanText, clampInt } from '../../lib/http.js';
import { paidOrder, awaitingOrder } from '../../lib/revenue.js';
import { paging, nowSeconds, rangeOf, shortCode } from '../../lib/admin.js';

const DAY = 86400;

function dayKey(unixSeconds) {
  return Math.floor(Number(unixSeconds) / DAY);
}

function dayLabel(key) {
  const date = new Date(key * DAY * 1000);
  return String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
}

/** Tài khoản khách (không phải nhân viên). */
const NOT_STAFF = `NOT EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.key = ur.role_key
  WHERE ur.user_id = u.id AND r.kind = 'staff')`;
const DASH_DAYS = [7, 30, 90];

/**
 * Số liệu kinh doanh GĐ8 theo kỳ (days ngày gần nhất): doanh thu bán lẻ / bán sỉ, đơn mới, khách mới,
 * đại lý đang hoạt động, hồ sơ chờ duyệt. Doanh thu = đơn đã thu tiền (lib/revenue.js); bán sỉ = order_type b2b + quote.
 */
async function businessStats(env, days) {
  const since = nowSeconds() - days * DAY;
  const row = await env.DB.prepare(
    `SELECT
       (SELECT COALESCE(SUM(total),0) FROM orders WHERE ${paidOrder()} AND created_at >= ?) AS revenue,
       (SELECT COALESCE(SUM(total),0) FROM orders WHERE ${awaitingOrder()} AND created_at >= ?) AS awaiting,
       (SELECT COALESCE(SUM(total),0) FROM orders WHERE ${paidOrder()} AND created_at >= ? AND order_type = 'retail') AS revenue_retail,
       (SELECT COALESCE(SUM(total),0) FROM orders WHERE ${paidOrder()} AND created_at >= ? AND order_type <> 'retail') AS revenue_wholesale,
       (SELECT COUNT(*) FROM orders WHERE ${paidOrder()} AND created_at >= ? AND order_type = 'retail') AS orders_retail,
       (SELECT COUNT(*) FROM orders WHERE ${paidOrder()} AND created_at >= ? AND order_type <> 'retail') AS orders_wholesale,
       (SELECT COUNT(*) FROM orders WHERE created_at >= ?) AS new_orders,
       (SELECT COUNT(*) FROM orders WHERE status = 'pending') AS pending,
       (SELECT COUNT(*) FROM app_users u WHERE u.created_at >= ? AND ${NOT_STAFF}) AS new_customers,
       (SELECT COUNT(*) FROM app_users u WHERE ${NOT_STAFF}) AS customers,
       (SELECT COUNT(DISTINCT ur.user_id) FROM user_roles ur JOIN app_users u ON u.id = ur.user_id
          WHERE ur.role_key IN ('agent','distributor') AND u.status = 'active') AS active_agents,
       (SELECT COUNT(DISTINCT ur.user_id) FROM user_roles ur JOIN app_users u ON u.id = ur.user_id
          WHERE ur.role_key = 'wholesale' AND u.status = 'active') AS wholesale_accounts,
       (SELECT COUNT(*) FROM partner_applications WHERE status = 'pending') AS pending_partner_apps,
       (SELECT COUNT(*) FROM credit_applications WHERE status IN ('new','pending','reviewing','needs_info')) AS pending_credit_apps,
       (SELECT COUNT(*) FROM quotations WHERE status IN ('requested','processing')) AS open_quotes,
       (SELECT COUNT(*) FROM flash_sales WHERE status = 'active'
          AND starts_at <= EXTRACT(EPOCH FROM now()) AND ends_at > EXTRACT(EPOCH FROM now())) AS live_flash_sales`,
  ).bind(since, since, since, since, since, since, since, since).first();
  const n = (key) => Number((row && row[key]) || 0);
  return {
    days,
    revenue: n('revenue'),
    awaiting: n('awaiting'),
    revenueRetail: n('revenue_retail'),
    revenueWholesale: n('revenue_wholesale'),
    ordersRetail: n('orders_retail'),
    ordersWholesale: n('orders_wholesale'),
    newOrders: n('new_orders'),
    pending: n('pending'),
    newCustomers: n('new_customers'),
    customers: n('customers'),
    activeAgents: n('active_agents'),
    wholesaleAccounts: n('wholesale_accounts'),
    pendingPartnerApps: n('pending_partner_apps'),
    pendingCreditApps: n('pending_credit_apps'),
    openQuotes: n('open_quotes'),
    liveFlashSales: n('live_flash_sales'),
  };
}

async function overview(request, env) {
  const reqDays = Number(new URL(request.url).searchParams.get('days'));
  const days = DASH_DAYS.includes(reqDays) ? reqDays : 30;
  const business = await businessStats(env, days);
  const [totals, program, seriesRes, statusRes, recentRes, topRes, lowRes] = await Promise.all([
    env.DB.prepare(
      `SELECT
         (SELECT COUNT(*) FROM orders) AS orders,
         (SELECT COALESCE(SUM(total),0) FROM orders WHERE ${paidOrder()}) AS revenue,
         (SELECT COALESCE(SUM(total),0) FROM orders WHERE ${awaitingOrder()}) AS awaiting,
         (SELECT COUNT(*) FROM orders WHERE ${paidOrder()}) AS paid_orders,
         (SELECT COUNT(*) FROM orders WHERE status = 'pending') AS pending,
         (SELECT COALESCE(SUM(i.qty),0) FROM order_items i JOIN orders o ON o.id = i.order_id
           WHERE o.status <> 'cancelled' AND COALESCE(i.price_source,'') <> 'wholesale') AS bags,
         (SELECT COUNT(*) FROM app_users) AS customers,
         (SELECT COUNT(*) FROM app_users WHERE is_affiliate = 1) AS affiliates,
         (SELECT COUNT(*) FROM products WHERE active = 1) AS products,
         (SELECT COUNT(*) FROM insurance_policies) AS policies,
         (SELECT COUNT(*) FROM insurance_policies WHERE status = 'activated') AS activated,
         (SELECT COUNT(*) FROM insurance_policies WHERE status = 'cancelled') AS cancelled,
         (SELECT COALESCE(SUM(premium_fee),0) FROM insurance_policies WHERE status <> 'cancelled') AS premium,
         (SELECT COALESCE(SUM(o.total),0) FROM orders o WHERE ${paidOrder('o')}
           AND EXISTS (SELECT 1 FROM insurance_policies p WHERE p.order_code = o.code)) AS program_revenue,
         (SELECT COUNT(*) FROM orders o LEFT JOIN shipments s ON s.order_code = o.code
           WHERE s.id IS NULL AND o.status IN ('confirmed','shipping')) AS pending_shipments`,
    ).first(),
    env.DB.prepare("SELECT * FROM insurance_programs WHERE status = 'active' ORDER BY starts_at DESC LIMIT 1").first(),
    env.DB.prepare(
      `SELECT CAST(created_at / ${DAY} AS INTEGER) AS d,
              COALESCE(SUM(total),0) AS revenue, COUNT(*) AS orders
       FROM orders WHERE ${paidOrder()} AND created_at >= ?
       GROUP BY d ORDER BY d ASC`,
    ).bind(nowSeconds() - 13 * DAY).all(),
    env.DB.prepare('SELECT status, COUNT(*) AS n FROM orders GROUP BY status').all(),
    env.DB.prepare('SELECT code, name, phone, total, status, created_at FROM orders ORDER BY created_at DESC LIMIT 8').all(),
    env.DB.prepare('SELECT id, name, thumb, price, sold, stock FROM products ORDER BY sold DESC LIMIT 5').all(),
    env.DB.prepare('SELECT id, name, stock FROM products WHERE active = 1 AND stock < 60 ORDER BY stock ASC LIMIT 5').all(),
  ]);

  const programStatsRow = program
    ? await env.DB.prepare(
      `SELECT COUNT(*) AS used,
              COALESCE(SUM(CASE WHEN status = 'activated' THEN 1 ELSE 0 END),0) AS activated,
              COALESCE(SUM(CASE WHEN status <> 'cancelled' THEN premium_fee ELSE 0 END),0) AS premium
       FROM insurance_policies WHERE program_id = ?`,
    ).bind(program.id).first()
    : null;

  const revenue = Number((totals && totals.revenue) || 0);
  const orders = Number((totals && totals.orders) || 0);
  const paidOrders = Number((totals && totals.paid_orders) || 0);

  // Chuỗi 14 ngày: ngày không phát sinh vẫn phải có điểm 0 để biểu đồ không bị gãy.
  const byDay = new Map((seriesRes.results || []).map((row) => [Number(row.d), row]));
  const today = dayKey(nowSeconds());
  const series = [];
  for (let i = 13; i >= 0; i -= 1) {
    const key = today - i;
    const row = byDay.get(key);
    series.push({
      d: key, label: dayLabel(key),
      revenue: Number((row && row.revenue) || 0),
      orders: Number((row && row.orders) || 0),
    });
  }

  const statusCounts = {};
  for (const row of statusRes.results || []) statusCounts[row.status] = Number(row.n || 0);

  const policies = Number((totals && totals.policies) || 0);
  const activated = Number((totals && totals.activated) || 0);

  return json({
    business,
    revenue,
    awaiting: Number((totals && totals.awaiting) || 0),
    paidOrders,
    orders,
    pending: Number((totals && totals.pending) || 0),
    bags: Number((totals && totals.bags) || 0),
    customers: Number((totals && totals.customers) || 0),
    products: Number((totals && totals.products) || 0),
    affiliates: Number((totals && totals.affiliates) || 0),
    aov: paidOrders > 0 ? Math.round(revenue / paidOrders) : 0,
    pendingShipments: Number((totals && totals.pending_shipments) || 0),
    policies: {
      issued: policies,
      activated,
      cancelled: Number((totals && totals.cancelled) || 0),
      activationRate: policies > 0 ? Math.round((activated / policies) * 100) : 0,
      premium: Number((totals && totals.premium) || 0),
      programRevenue: Number((totals && totals.program_revenue) || 0),
    },
    program: program
      ? {
        id: program.id, code: program.code, name: program.name, partner: program.partner || '',
        status: program.status,
        quotaTotal: Number(program.quota_total || 0),
        quotaUsed: Number((programStatsRow && programStatsRow.used) || 0),
        quotaLeft: Math.max(0, Number(program.quota_total || 0) - Number((programStatsRow && programStatsRow.used) || 0)),
        budgetTotal: Number(program.budget_total || 0),
        budgetUsed: Number((programStatsRow && programStatsRow.premium) || 0),
        budgetLeft: Math.max(0, Number(program.budget_total || 0) - Number((programStatsRow && programStatsRow.premium) || 0)),
        premiumFee: Number(program.premium_fee || 0),
        benefitAmount: Number(program.benefit_amount || 0),
        startsAt: Number(program.starts_at || 0),
        endsAt: Number(program.ends_at || 0),
      }
      : null,
    series,
    statusCounts,
    recentOrders: (recentRes.results || []).map((o) => ({
      code: o.code, name: o.name, phone: o.phone, total: o.total, status: o.status, createdAt: o.created_at,
    })),
    topProducts: topRes.results || [],
    lowStock: lowRes.results || [],
  });
}

async function report(request, env, url) {
  const { from, to } = rangeOf(url, 30);

  const [summaryRow, dailyRes, categoryRes, productRes, programRes, agentRes, statusRes] = await Promise.all([
    env.DB.prepare(
      `SELECT
         (SELECT COALESCE(SUM(total),0) FROM orders WHERE ${paidOrder()} AND created_at BETWEEN ? AND ?) AS revenue,
         (SELECT COALESCE(SUM(total),0) FROM orders WHERE ${awaitingOrder()} AND created_at BETWEEN ? AND ?) AS awaiting,
         (SELECT COUNT(*) FROM orders WHERE ${paidOrder()} AND created_at BETWEEN ? AND ?) AS paid_orders,
         (SELECT COUNT(*) FROM orders WHERE created_at BETWEEN ? AND ?) AS orders,
         (SELECT COALESCE(SUM(i.qty),0) FROM order_items i JOIN orders o ON o.id = i.order_id
           WHERE o.status <> 'cancelled' AND COALESCE(i.price_source,'') <> 'wholesale' AND o.created_at BETWEEN ? AND ?) AS bags,
         (SELECT COUNT(*) FROM insurance_policies WHERE issued_at BETWEEN ? AND ?) AS policies,
         (SELECT COUNT(*) FROM insurance_policies WHERE status = 'activated' AND issued_at BETWEEN ? AND ?) AS activated,
         (SELECT COALESCE(SUM(premium_fee),0) FROM insurance_policies
           WHERE status <> 'cancelled' AND issued_at BETWEEN ? AND ?) AS premium,
         (SELECT COALESCE(SUM(CASE WHEN i.premium_status = 'paid' THEN i.premium_fee ELSE 0 END),0)
           FROM insurance_policies i WHERE i.issued_at BETWEEN ? AND ?) AS premium_paid`,
    ).bind(from, to, from, to, from, to, from, to, from, to, from, to, from, to, from, to, from, to).first(),
    env.DB.prepare(
      `SELECT CAST(created_at / ${DAY} AS INTEGER) AS d,
              COALESCE(SUM(total),0) AS revenue, COUNT(*) AS orders
       FROM orders WHERE ${paidOrder()} AND created_at BETWEEN ? AND ?
       GROUP BY d ORDER BY d ASC`,
    ).bind(from, to).all(),
    env.DB.prepare(
      `SELECT p.category_slug AS k, COALESCE(c.name, 'Khác') AS name,
              COALESCE(SUM(CASE WHEN COALESCE(i.price_source,'') <> 'wholesale' THEN i.qty ELSE 0 END),0) AS bags, COALESCE(SUM(CASE WHEN ${paidOrder('o')} THEN i.qty * i.price ELSE 0 END),0) AS revenue
       FROM order_items i
       JOIN orders o ON o.id = i.order_id
       LEFT JOIN products p ON p.id = i.product_id
       LEFT JOIN categories c ON c.slug = p.category_slug
       WHERE o.status <> 'cancelled' AND o.created_at BETWEEN ? AND ?
       GROUP BY p.category_slug, c.name ORDER BY revenue DESC LIMIT 12`,
    ).bind(from, to).all(),
    env.DB.prepare(
      `SELECT i.product_id AS id, i.name AS name, COALESCE(SUM(CASE WHEN COALESCE(i.price_source,'') <> 'wholesale' THEN i.qty ELSE 0 END),0) AS bags,
              COALESCE(SUM(CASE WHEN ${paidOrder('o')} THEN i.qty * i.price ELSE 0 END),0) AS revenue
       FROM order_items i JOIN orders o ON o.id = i.order_id
       WHERE o.status <> 'cancelled' AND o.created_at BETWEEN ? AND ?
       GROUP BY i.product_id, i.name ORDER BY bags DESC LIMIT 12`,
    ).bind(from, to).all(),
    env.DB.prepare(
      `SELECT p.id AS id, p.name AS name, COUNT(i.id) AS policies,
              COALESCE(SUM(CASE WHEN i.status = 'activated' THEN 1 ELSE 0 END),0) AS activated,
              COALESCE(SUM(i.premium_fee),0) AS premium
       FROM insurance_programs p LEFT JOIN insurance_policies i
         ON i.program_id = p.id AND i.issued_at BETWEEN ? AND ?
       GROUP BY p.id ORDER BY policies DESC LIMIT 12`,
    ).bind(from, to).all(),
    env.DB.prepare(
      `SELECT i.agent_code AS code, COALESCE(a.name, i.agent_code) AS name, COUNT(i.id) AS policies,
              COALESCE(SUM(CASE WHEN i.status = 'activated' THEN 1 ELSE 0 END),0) AS activated,
              COALESCE(SUM(i.premium_fee),0) AS premium
       FROM insurance_policies i LEFT JOIN agents a ON a.code = i.agent_code
       WHERE i.agent_code IS NOT NULL AND i.issued_at BETWEEN ? AND ?
       GROUP BY i.agent_code, a.name ORDER BY policies DESC LIMIT 12`,
    ).bind(from, to).all(),
    env.DB.prepare(
      `SELECT status, COUNT(*) AS n FROM orders WHERE created_at BETWEEN ? AND ? GROUP BY status`,
    ).bind(from, to).all(),
  ]);

  const revenue = Number((summaryRow && summaryRow.revenue) || 0);
  const orders = Number((summaryRow && summaryRow.orders) || 0);
  const paidOrders = Number((summaryRow && summaryRow.paid_orders) || 0);
  const policies = Number((summaryRow && summaryRow.policies) || 0);
  const activated = Number((summaryRow && summaryRow.activated) || 0);

  const byDay = new Map((dailyRes.results || []).map((row) => [Number(row.d), row]));
  const daily = [];
  const startDay = dayKey(from);
  const endDay = dayKey(to);
  const span = Math.min(120, Math.max(0, endDay - startDay));
  for (let i = 0; i <= span; i += 1) {
    const key = startDay + i;
    const row = byDay.get(key);
    daily.push({
      d: key, label: dayLabel(key),
      revenue: Number((row && row.revenue) || 0),
      orders: Number((row && row.orders) || 0),
    });
  }

  const statusCounts = {};
  for (const row of statusRes.results || []) statusCounts[row.status] = Number(row.n || 0);

  return json({
    range: { from, to },
    summary: {
      revenue,
      awaiting: Number((summaryRow && summaryRow.awaiting) || 0),
      orders,
      paidOrders,
      bags: Number((summaryRow && summaryRow.bags) || 0),
      aov: paidOrders > 0 ? Math.round(revenue / paidOrders) : 0,
      policies,
      activated,
      activationRate: policies > 0 ? Math.round((activated / policies) * 100) : 0,
      premium: Number((summaryRow && summaryRow.premium) || 0),
      premiumPaid: Number((summaryRow && summaryRow.premium_paid) || 0),
      statusCounts,
    },
    daily,
    byCategory: (categoryRes.results || []).map((r) => ({
      key: r.k || 'khac', name: r.name || 'Khác', bags: Number(r.bags || 0), revenue: Number(r.revenue || 0),
    })),
    byProduct: (productRes.results || []).map((r) => ({
      id: r.id || '', name: r.name, bags: Number(r.bags || 0), revenue: Number(r.revenue || 0),
    })),
    byProgram: (programRes.results || []).map((r) => ({
      id: r.id, name: r.name, policies: Number(r.policies || 0),
      activated: Number(r.activated || 0), premium: Number(r.premium || 0),
    })),
    byAgent: (agentRes.results || []).map((r) => ({
      code: r.code, name: r.name, policies: Number(r.policies || 0),
      activated: Number(r.activated || 0), premium: Number(r.premium || 0),
    })),
  });
}

const RECON_CHANNELS = ['cod', 'bank', 'insurer'];

async function listReconciliations(request, env, url) {
  const { page, pageSize, offset } = paging(url, 20);
  const status = cleanText(url.searchParams.get('status'), 20);
  const where = ['draft', 'confirmed'].includes(status) ? 'status = ?' : '1 = 1';
  const binds = ['draft', 'confirmed'].includes(status) ? [status] : [];

  const [rows, totalRow, sumRow] = await Promise.all([
    env.DB.prepare(`SELECT * FROM reconciliations WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .bind(...binds, pageSize, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM reconciliations WHERE ${where}`).bind(...binds).first(),
    env.DB.prepare(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END),0) AS draft,
              COALESCE(SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END),0) AS confirmed,
              COALESCE(SUM(ABS(variance)),0) AS variance
       FROM reconciliations`,
    ).first(),
  ]);

  const total = Number((totalRow && totalRow.n) || 0);
  return json({
    reconciliations: (rows.results || []).map((r) => ({
      id: r.id, code: r.code, channel: r.channel, periodFrom: r.period_from, periodTo: r.period_to,
      systemAmount: Number(r.system_amount || 0), partnerAmount: Number(r.partner_amount || 0),
      premiumAmount: Number(r.premium_amount || 0), policies: Number(r.policies || 0),
      variance: Number(r.variance || 0), status: r.status, note: r.note || '',
      createdAt: r.created_at, confirmedAt: Number(r.confirmed_at || 0),
    })),
    summary: {
      total: Number((sumRow && sumRow.total) || 0),
      draft: Number((sumRow && sumRow.draft) || 0),
      confirmed: Number((sumRow && sumRow.confirmed) || 0),
      variance: Number((sumRow && sumRow.variance) || 0),
    },
    total,
    page,
    hasMore: offset + (rows.results || []).length < total,
  });
}

async function createReconciliation(request, env) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  const channel = cleanText(body.channel, 20);
  if (!RECON_CHANNELS.includes(channel)) return bad('Kênh đối soát không hợp lệ');

  const now = nowSeconds();
  const to = clampInt(body.to, 0, 4102444800, now);
  const from = clampInt(body.from, 0, 4102444800, to - 29 * DAY);
  if (from > to) return bad('Khoảng thời gian không hợp lệ');

  let systemAmount = 0;
  let premiumAmount = 0;
  let policies = 0;

  if (channel === 'insurer') {
    const row = await env.DB.prepare(
      `SELECT COALESCE(SUM(premium_fee),0) AS premium, COUNT(*) AS n
       FROM insurance_policies WHERE status <> 'cancelled' AND issued_at BETWEEN ? AND ?`,
    ).bind(from, to).first();
    premiumAmount = Number((row && row.premium) || 0);
    policies = Number((row && row.n) || 0);
    systemAmount = premiumAmount;
  } else {
    const row = await env.DB.prepare(
      `SELECT COALESCE(SUM(total),0) AS amount, COUNT(*) AS n
       FROM orders WHERE payment_method = ? AND status = 'completed' AND created_at BETWEEN ? AND ?`,
    ).bind(channel, from, to).first();
    systemAmount = Number((row && row.amount) || 0);
    policies = Number((row && row.n) || 0);
  }

  const partnerAmount = clampInt(body.partnerAmount, 0, 1000000000000, 0);
  const variance = partnerAmount - systemAmount;
  const id = crypto.randomUUID();

  await env.DB.prepare(
    `INSERT INTO reconciliations (id, code, channel, period_from, period_to, system_amount,
       partner_amount, premium_amount, policies, variance, status, note, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,'draft',?,?)`,
  ).bind(
    id, shortCode('DS-', 6), channel, from, to, systemAmount, partnerAmount, premiumAmount,
    policies, variance, cleanText(body.note, 300), now,
  ).run();

  return json({ ok: true, id, systemAmount, partnerAmount, variance, policies }, 201);
}

async function updateReconciliation(request, env, id) {
  let body;
  try { body = await request.json(); } catch (_) { return bad('Dữ liệu không hợp lệ'); }

  const existing = await env.DB.prepare('SELECT * FROM reconciliations WHERE id = ?').bind(id).first();
  if (!existing) return bad('Bản đối soát không tồn tại', 404);

  const status = body.status !== undefined && ['draft', 'confirmed'].includes(cleanText(body.status, 20))
    ? cleanText(body.status, 20)
    : existing.status;

  await env.DB.prepare('UPDATE reconciliations SET status = ?, note = ?, confirmed_at = ? WHERE id = ?')
    .bind(
      status,
      body.note !== undefined ? cleanText(body.note, 300) : existing.note,
      status === 'confirmed' ? Number(existing.confirmed_at || 0) || nowSeconds() : null,
      id,
    )
    .run();

  return json({ ok: true, status });
}

export async function handle(request, env, segments, url) {
  if (segments[0] === 'overview' && request.method === 'GET') return overview(request, env);
  if (segments[0] === 'reports' && request.method === 'GET') return report(request, env, url);

  if (segments[0] === 'reconciliations') {
    if (!segments[1] && request.method === 'GET') return listReconciliations(request, env, url);
    if (!segments[1] && request.method === 'POST') return createReconciliation(request, env);
    if (segments[1] && request.method === 'PATCH') return updateReconciliation(request, env, segments[1]);
  }

  return null;
}
