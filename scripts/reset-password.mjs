// Đặt lại mật khẩu cho một tài khoản (shop chưa có chức năng "quên mật khẩu").
//   npm run reset-password -- <email>              → tạo mật khẩu ngẫu nhiên và in ra
//   npm run reset-password -- <email> <mật-khẩu>   → đặt đúng mật khẩu này (≥ 8 ký tự)
// Dùng DATABASE_URL trong .env.local.

import crypto from 'node:crypto';
import postgres from 'postgres';
import { hashPassword } from '../server/lib/auth.js';

const email = String(process.argv[2] || '').trim().toLowerCase();
let password = process.argv[3] || '';
if (!email) {
  console.error('Cách dùng: npm run reset-password -- <email> [mật-khẩu-mới]');
  process.exit(1);
}
if (password && password.length < 8) {
  console.error('Mật khẩu mới cần ít nhất 8 ký tự.');
  process.exit(1);
}
if (!password) password = crypto.randomBytes(9).toString('base64url'); // 12 ký tự

const sql = postgres(process.env.DATABASE_URL, { prepare: false, onnotice: () => {} });
try {
  const { hash, salt } = await hashPassword(password);
  const rows = await sql`
    UPDATE app_users SET password_hash = ${hash}, salt = ${salt}, failed_logins = 0, locked_until = 0
    WHERE email = ${email}
    RETURNING id, email, role`;
  // Đổi mật khẩu → đăng xuất mọi thiết bị đang đăng nhập bằng mật khẩu cũ.
  if (rows.length) {
    await sql`UPDATE user_sessions SET revoked_at = ${Math.floor(Date.now() / 1000)}, revoked_reason = 'password_reset'
              WHERE user_id = ${rows[0].id} AND revoked_at IS NULL`;
  }
  if (!rows.length) {
    console.error('Không có tài khoản ' + email);
    process.exitCode = 1;
  } else {
    console.log('Đã đặt lại mật khẩu cho ' + rows[0].email + ' (role: ' + rows[0].role + ')');
    console.log('Mật khẩu mới: ' + password);
  }
} finally {
  await sql.end();
}
