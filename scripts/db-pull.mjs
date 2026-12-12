// Kéo dữ liệu từ site Việt Cam cũ (Nexrall) vào Postgres (local hoặc Supabase).
//   1. Đăng nhập tài khoản admin của shop (POST /api/auth/login) → token
//   2. Gọi GET /api/admin/export → JSON toàn bộ bảng (không có password_hash/salt)
//   3. Lưu bản JSON vào .local/data/
//   4. Chạy migration (tạo bảng nếu DB còn trống) rồi THAY dữ liệu từng bảng trong một transaction
//
// Biến môi trường (.env.local): DATABASE_URL, PROD_URL, PROD_ADMIN_EMAIL, PROD_ADMIN_PASSWORD,
// LOCAL_USER_PASSWORD (mật khẩu đặt chung cho mọi tài khoản sau khi nạp, mặc định 123456).
//
// Tuỳ chọn:
//   --from=<url>          ghi đè PROD_URL
//   --file=<path.json>    bỏ qua bước tải, nạp từ file JSON đã có
//   --include-sensitive   xuất cả bảng hồ sơ bảo hiểm (thông tin cá nhân)
//   --no-import           chỉ tải về, không nạp vào DB
//   --keep-passwords      KHÔNG đặt lại mật khẩu (tài khoản nạp vào sẽ không đăng nhập được
//                         vì export không chứa mật khẩu — chỉ dùng khi biết mình đang làm gì)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getEnv } from '../server/platform/env.js';
import { migrate } from '../server/lib/db.js';
import { hashPassword } from '../server/lib/auth.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, '.local', 'data');
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, ...v] = a.replace(/^--/, '').split('=');
    return [k, v.length ? v.join('=') : true];
  }),
);
const vars = process.env;
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');

function fail(message) {
  console.error('[db:pull] ' + message);
  process.exit(1);
}

// ---------- 1 + 2 + 3: tải dữ liệu ----------
async function download() {
  const base = String(args.from || vars.PROD_URL || '').replace(/\/+$/, '');
  if (!base) fail('Chưa có PROD_URL trong .env.local (hoặc truyền --from=https://...)');
  const email = vars.PROD_ADMIN_EMAIL;
  const password = vars.PROD_ADMIN_PASSWORD;
  if (!email || !password) fail('Thiếu PROD_ADMIN_EMAIL / PROD_ADMIN_PASSWORD trong .env.local');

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

// ---------- 4: nạp vào Postgres ----------
// Bảng do migration/hạ tầng quản lý — giữ nguyên bản đích.
const SKIP_TABLES = new Set(['_nx_migrations', '_kv', '_rate_limits', '_cf_KV', 'd1_migrations']);
const CHUNK = 500;

async function importDump(dump) {
  const env = getEnv();
  const sql = env._sql;
  await migrate(env);

  const columnRows = await sql`
    SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`;
  const columnsOf = new Map();
  for (const r of columnRows) {
    if (!columnsOf.has(r.table_name)) columnsOf.set(r.table_name, new Set());
    columnsOf.get(r.table_name).add(r.column_name);
  }

  const resetPasswords = !args['keep-passwords'];
  const localPassword = vars.LOCAL_USER_PASSWORD || '123456';
  const { hash, salt } = await hashPassword(localPassword);
  const summary = [];

  await sql.begin(async (tx) => {
    for (const [table, rows] of Object.entries(dump.tables || {})) {
      if (SKIP_TABLES.has(table) || !Array.isArray(rows)) continue;
      const known = columnsOf.get(table);
      if (!known) {
        console.warn('[db:pull] bỏ qua bảng không có ở DB đích: ' + table);
        continue;
      }
      await tx`DELETE FROM ${tx(table)}`;
      if (!rows.length) { summary.push(table + ': 0'); continue; }

      const prepared = rows.map((original) => {
        const row = {};
        for (const [k, v] of Object.entries(original)) if (known.has(k)) row[k] = v;
        if (table === 'app_users') {
          row.password_hash = resetPasswords ? hash : row.password_hash || '!';
          row.salt = resetPasswords ? salt : row.salt || '!';
        }
        return row;
      });
      const columns = [...new Set(prepared.flatMap((r) => Object.keys(r)))];
      for (const r of prepared) for (const c of columns) if (!(c in r)) r[c] = null;

      for (let i = 0; i < prepared.length; i += CHUNK) {
        await tx`INSERT INTO ${tx(table)} ${tx(prepared.slice(i, i + CHUNK), columns)}`;
      }
      summary.push(table + ': ' + rows.length);
    }
    await tx`DELETE FROM _kv`; // bỏ cache cũ
  });

  console.log('[db:pull] đã nạp: ' + summary.join(', '));
  if (resetPasswords) console.log('[db:pull] mọi tài khoản dùng mật khẩu: ' + localPassword);
  await sql.end();
}

const jsonFile = args.file ? path.resolve(String(args.file)) : await download();
const dump = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
if (dump.truncated && dump.truncated.length) console.warn('[db:pull] CẢNH BÁO: các bảng bị cắt bớt:', dump.truncated.join(', '));
if (dump.skipped_tables && dump.skipped_tables.length) console.log('[db:pull] bỏ qua (dữ liệu nhạy cảm):', dump.skipped_tables.join(', '));
if (!args['no-import']) await importDump(dump);
