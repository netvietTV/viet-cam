import { migrate } from './server/lib/db.js';
import { handle as authRoutes } from './server/routes/auth.js';
import { handle as catalogRoutes } from './server/routes/catalog.js';
import { handle as orderRoutes } from './server/routes/orders.js';
import { handle as affiliateRoutes } from './server/routes/affiliate.js';
import { handle as adminRoutes } from './server/routes/admin.js';
import { handle as insuranceRoutes } from './server/routes/insurance.js';
import { handle as mediaRoutes } from './server/routes/media.js';

const ROUTES = [authRoutes, catalogRoutes, orderRoutes, affiliateRoutes, insuranceRoutes, mediaRoutes, adminRoutes];

function notFound() {
  return new Response(JSON.stringify({ error: 'Không tìm thấy API' }), {
    status: 404,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export async function handle(request, env) {
  try {
    await migrate(env);
  } catch (error) {
    // Không kết nối/khởi tạo được database: ném tiếp để api/index.js trả mã lỗi.
    console.error('[api] migrate thất bại: ' + String((error && error.message) || error));
    throw error;
  }

  const url = new URL(request.url);

  // Platform scheduler gọi route này ~mỗi phút. Hiện chưa có việc định kỳ nào: Giai đoạn 3
  // (Promotion Engine) sẽ giải phóng hạn mức giữ chỗ hết TTL tại đây.
  if (url.pathname === '/api/__cron') return Response.json({ notify: [], email: [] });

  if (!url.pathname.startsWith('/api/') && url.pathname !== '/api') return notFound();

  const segments = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);

  try {
    for (const route of ROUTES) {
      const response = await route(request, env, segments, url);
      if (response) return response;
    }
    return notFound();
  } catch (error) {
    console.error('[api] ' + url.pathname + ' failed: ' + String((error && error.message) || error));
    return new Response(JSON.stringify({ error: 'Đã có lỗi xảy ra, vui lòng thử lại' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
}
