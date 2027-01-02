// Admin — xuất toàn bộ dữ liệu của app ra một file JSON duy nhất.
// Mục đích: mang dữ liệu THẬT (đơn hàng, sản phẩm, khách, hồ sơ bảo hiểm…) về môi trường
// local/dev. Endpoint chỉ đọc (không ghi gì vào DB) và chỉ dành cho quản trị viên.

import { json } from '../../lib/http.js';
import { can } from '../../lib/roles.js';

// Bảng hồ sơ bảo hiểm chứa thông tin cá nhân (người mua, người thụ hưởng, CCCD, ngày sinh).
// Mặc định KHÔNG xuất; chỉ xuất khi gọi kèm ?include_sensitive=1.
// order_invoices: mã số thuế / CCCD người mua trên hoá đơn.
// invest_leads: họ tên, số điện thoại nhà đầu tư để lại trên website đầu tư.
const SENSITIVE_TABLES = ['insurance_policies', 'order_invoices', 'refund_requests', 'invest_leads'];

// Hồ sơ tài sản & ngân hàng: chỉ người có quyền 'ho-so-tai-san' mới xuất được (và vẫn phải kèm include_sensitive=1).
const ASSET_TABLES = ['asset_records', 'asset_history', 'asset_files', 'asset_dossiers'];
// Phần tệp đang tải dở (nhị phân) — không bao giờ xuất.
const NEVER_EXPORT = ['asset_chunks', 'upload_chunks'];

// Cột không bao giờ được rời khỏi DB, kể cả với quản trị viên.
const HIDDEN_COLUMNS = { app_users: ['password_hash', 'salt'] };

// Trần an toàn cho mỗi bảng: một request không được kéo cả Durable Object vào timeout.
// Vượt trần thì cắt và báo tên bảng trong `truncated` để người dùng biết phải chia nhỏ.
const MAX_ROWS_PER_TABLE = 20000;

// information_schema là nguồn duy nhất đáng tin cho danh sách bảng (không hard-code schema).
// Bỏ qua bảng hạ tầng (_kv cache, _rate_limits) — không phải dữ liệu nghiệp vụ.
const TABLES_SQL = "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name NOT IN ('_kv', '_rate_limits') ORDER BY table_name";

function quoteIdent(name) {
  return '"' + String(name).replace(/"/g, '""') + '"';
}

function hideColumns(table, rows) {
  const hidden = HIDDEN_COLUMNS[table];
  if (!hidden || !rows.length) return rows;
  return rows.map((row) => {
    const copy = { ...row };
    for (const column of hidden) delete copy[column];
    return copy;
  });
}

function fileStamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return (
    now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + '-' +
    pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds())
  );
}

async function exportAll(env, url, guard) {
  const includeSensitive = url.searchParams.get('include_sensitive') === '1';

  const [tablesRes, versionRow] = await Promise.all([
    env.DB.prepare(TABLES_SQL).all(),
    env.DB.prepare('SELECT COALESCE(MAX(version), 0) AS v FROM _nx_migrations').first(),
  ]);

  const allTables = (tablesRes.results || []).map((row) => row.name).filter(Boolean);
  const assetsAllowed = includeSensitive && can(guard.permissions, 'ho-so-tai-san', 'r');
  const skippedTables = allTables.filter((name) =>
    NEVER_EXPORT.includes(name) || (!assetsAllowed && ASSET_TABLES.includes(name)) || (!includeSensitive && SENSITIVE_TABLES.includes(name)));
  const tablesToRead = allTables.filter((name) => !skippedTables.includes(name));

  // Một round-trip cho toàn bộ các bảng thay vì một await cho mỗi bảng.
  const rowsByTable = {};
  const counts = {};
  const truncated = [];

  if (tablesToRead.length) {
    const statements = tablesToRead.map((name) =>
      env.DB.prepare('SELECT * FROM ' + quoteIdent(name) + ' LIMIT ?').bind(MAX_ROWS_PER_TABLE + 1),
    );
    const results = await env.DB.batch(statements);

    tablesToRead.forEach((name, index) => {
      const result = results[index] || {};
      const rows = result.results || [];
      if (rows.length > MAX_ROWS_PER_TABLE) {
        truncated.push(name);
        rows.length = MAX_ROWS_PER_TABLE;
      }
      const clean = hideColumns(name, rows);
      rowsByTable[name] = clean;
      counts[name] = clean.length;
    });
  }

  const payload = {
    exported_at: new Date().toISOString(),
    schema_version: Number((versionRow && versionRow.v) || 0),
    tables: rowsByTable,
    included_sensitive: includeSensitive,
    skipped_tables: skippedTables,
    counts,
  };
  if (truncated.length) payload.truncated = truncated;

  return { payload, skippedTables };
}

async function exportData(env, url, guard) {
  const { payload } = await exportAll(env, url, guard);
  return json(payload, 200, {
    'Content-Disposition': 'attachment; filename="vietcam-data-' + fileStamp() + '.json"',
    'Cache-Control': 'no-store',
  });
}

export async function handle(request, env, segments, url, guard) {
  if (segments[0] !== 'export' || segments[1]) return null;
  if (request.method !== 'GET') return null;
  return exportData(env, url, guard);
}
