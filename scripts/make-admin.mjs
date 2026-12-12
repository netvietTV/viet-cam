// Cấp (hoặc thu hồi) quyền quản trị cho một tài khoản đã đăng ký trên site.
//   npm run admin -- admin@vtvshop.vn            → role = 'admin'
//   npm run admin -- admin@vtvshop.vn --revoke   → role = 'customer'
// Dùng DATABASE_URL trong .env.local (local) — hoặc đặt DATABASE_URL của Supabase để chạy cho production.

import postgres from 'postgres';

const email = String(process.argv[2] || '').trim().toLowerCase();
const revoke = process.argv.includes('--revoke');
if (!email || email.startsWith('--')) {
  console.error('Cách dùng: npm run admin -- <email> [--revoke]');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error('Thiếu DATABASE_URL');
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL, { prepare: false, onnotice: () => {} });
try {
  const rows = await sql`
    UPDATE app_users SET role = ${revoke ? 'customer' : 'admin'}
    WHERE email = ${email}
    RETURNING email, name, role`;
  if (!rows.length) {
    console.error('Không có tài khoản ' + email + '. Hãy đăng ký trên site trước rồi chạy lại.');
    process.exitCode = 1;
  } else {
    console.log('Đã cập nhật: ' + rows[0].email + ' (' + rows[0].name + ') → role = ' + rows[0].role);
    console.log('Người dùng cần đăng xuất rồi đăng nhập lại để thấy khu quản trị.');
  }
} finally {
  await sql.end();
}
