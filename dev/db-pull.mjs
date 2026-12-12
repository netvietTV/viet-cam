// Tải dữ liệu thật từ site Nexrall về D1 local.
//   1. Đăng nhập tài khoản admin của shop (POST /api/auth/login) → token
//   2. Gọi GET /api/admin/export → JSON toàn bộ bảng (không có password_hash/salt)
//   3. Lưu bản JSON vào .local/data/ và sinh file SQL thay thế dữ liệu local
//   4. Chạy `wrangler d1 execute --local` để nạp vào DB local
//
// Cấu hình trong .dev.vars: PROD_URL, PROD_ADMIN_EMAIL, PROD_ADMIN_PASSWORD,
// LOCAL_USER_PASSWORD (mật khẩu đặt chung cho mọi tài khoản sau khi nạp, mặc định 123456).
//
// Tuỳ chọn:
//   --from=<url>          ghi đè PROD_URL
//   --file=<path.json>    bỏ qua bước tải, nạp từ file JSON đã có
//   --include-sensitive   xuất cả bảng hồ sơ bảo hiểm (thông tin cá nhân)
//   --no-import           chỉ tải về, không nạp vào DB local

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, '.local', 'data');
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, ...v] = a.replace(/^--/, '').split('=');
    return [k, v.length ? v.join('=') : true];
  }),
);

function readDevVars() {
  const file = path.join(root, '.dev.vars');
  if (!fs.existsSync(file)) return {};
  const vars = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) vars[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return vars;
}

function fail(message) {
  console.error('[db:pull] ' + message);
  process.exit(1);
}

const vars = { ...readDevVars(), ...process.env };
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');

// ---------- 1 + 2: tải dữ liệu ----------
async function download() {
  const base = String(args.from || vars.PROD_URL || '').replace(/\/+$/, '');
  if (!base) fail('Chưa có PROD_URL trong .dev.vars (hoặc truyền --from=https://...)');
  const email = vars.PROD_ADMIN_EMAIL;
  const password = vars.PROD_ADMIN_PASSWORD;
  if (!email || !password) fail('Thiếu PROD_ADMIN_EMAIL / PROD_ADMIN_PASSWORD trong .dev.vars');

  console.log('[db:pull] đăng nhập ' + base + ' …');
  const loginRes = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const login = await loginRes.json().catch(() => ({}));
  if (!loginRes.ok || !login.token) fail('Đăng nhập thất bại (' + loginRes.status + '): ' + (login.error || 'không rõ'));

  console.log('[db:pull] tải dữ liệu …');
  const exportUrl = base + '/api/admin/export' + (args['include-sensitive'] ? '?include_sensitive=1' : '');
  const res = await fetch(exportUrl, { headers: { Authorization: 'Bearer ' + login.token } });
  const text = await res.text();
  if (!res.ok) {
    let msg = text.slice(0, 200);
    try { msg = JSON.parse(text).error || msg; } catch (_) {}
    fail('Export thất bại (' + res.status + '): ' + msg);
  }

  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'vietcam-data-' + stamp + '.json');
  fs.writeFileSync(file, text);
  console.log('[db:pull] đã lưu ' + path.relative(root, file));
  return file;
}

// ---------- 3: sinh SQL ----------
const enc = new TextEncoder();
const b64url = (bytes) =>
  Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Giống hashPassword() trong server/lib/auth.js (PBKDF2-SHA256, 100k vòng, 256 bit).
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  return { hash: b64url(new Uint8Array(bits)), salt: b64url(salt) };
}

const ident = (name) => '"' + String(name).replace(/"/g, '""') + '"';

function literal(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'object') value = JSON.stringify(value);
  return "'" + String(value).replace(/'/g, "''") + "'";
}

// Bảng do migration quản lý — giữ nguyên bản local để không phá thứ tự migration.
const SKIP_TABLES = new Set(['_nx_migrations', '_cf_KV', 'd1_migrations']);

async function buildSql(dump) {
  const localPassword = vars.LOCAL_USER_PASSWORD || '123456';
  const { hash, salt } = await hashPassword(localPassword);
  const lines = [];
  const summary = [];

  for (const [table, rows] of Object.entries(dump.tables || {})) {
    if (SKIP_TABLES.has(table) || !Array.isArray(rows)) continue;
    lines.push('DELETE FROM ' + ident(table) + ';');
    for (const original of rows) {
      const row = table === 'app_users' ? { ...original, password_hash: hash, salt } : original;
      const cols = Object.keys(row);
      if (!cols.length) continue;
      lines.push(
        'INSERT INTO ' + ident(table) + ' (' + cols.map(ident).join(', ') + ') VALUES (' +
          cols.map((c) => literal(row[c])).join(', ') + ');',
      );
    }
    summary.push(table + ': ' + rows.length);
  }
  return { sql: lines.join('\n') + '\n', summary, localPassword };
}

// ---------- 4: nạp vào D1 local ----------
function importSql(sqlFile) {
  const res = spawnSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '--yes', '--file', sqlFile], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) fail('wrangler d1 execute lỗi. Đã chạy `npm run dev` ít nhất một lần để tạo bảng chưa?');
}

const jsonFile = args.file ? path.resolve(String(args.file)) : await download();
const dump = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
if (dump.truncated && dump.truncated.length) console.warn('[db:pull] CẢNH BÁO: các bảng bị cắt bớt:', dump.truncated.join(', '));
if (dump.skipped_tables && dump.skipped_tables.length) console.log('[db:pull] bỏ qua (dữ liệu nhạy cảm):', dump.skipped_tables.join(', '));

if (args['no-import']) process.exit(0);

const { sql, summary, localPassword } = await buildSql(dump);
const sqlFile = path.join(dataDir, 'import-' + stamp + '.sql');
fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(sqlFile, sql);
importSql(sqlFile);
fs.rmSync(sqlFile, { force: true });

console.log('[db:pull] đã nạp: ' + summary.join(', '));
console.log('[db:pull] mọi tài khoản local dùng mật khẩu: ' + localPassword);
console.log('[db:pull] cache trang chủ local có thể còn dữ liệu cũ tới 45 giây.');
