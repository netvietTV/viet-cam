// Cấp (hoặc thu hồi) quyền Quản trị cấp cao cho một tài khoản đã đăng ký trên site — dùng khi
// không còn ai vào được /admin. Bình thường hãy phân quyền trong /admin/nhan-vien.
//   npm run admin -- admin@vtvshop.vn            → thêm vai trò 'super_admin'
//   npm run admin -- admin@vtvshop.vn --revoke   → gỡ mọi vai trò nhân viên (giữ cấp khách)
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
  const rows = await sql`SELECT id, email, name FROM app_users WHERE email = ${email}`;
  if (rows.length) {
    const id = rows[0].id;
    const now = Math.floor(Date.now() / 1000);
    await sql.begin(async (tx) => {
      if (revoke) {
        await tx`DELETE FROM user_roles WHERE user_id = ${id} AND role_key IN (SELECT key FROM roles WHERE kind = 'staff')`;
        await tx`UPDATE app_users SET role = 'customer' WHERE id = ${id}`;
        // Mất quyền quản trị → đăng xuất mọi phiên quản trị ngay.
        await tx`UPDATE user_sessions SET revoked_at = ${now}, revoked_reason = 'admin_revoke' WHERE user_id = ${id} AND audience = 'admin' AND revoked_at IS NULL`;
      } else {
        await tx`INSERT INTO user_roles (user_id, role_key, granted_at) VALUES (${id}, 'customer', ${now}), (${id}, 'super_admin', ${now}) ON CONFLICT DO NOTHING`;
        await tx`UPDATE app_users SET role = 'super_admin', status = 'active' WHERE id = ${id}`;
      }
    });
    rows[0].role = revoke ? 'customer' : 'super_admin';
  }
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
