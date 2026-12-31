import { migrate } from './server/lib/db.js';
import { handle as authRoutes } from './server/routes/auth.js';
import { handle as catalogRoutes } from './server/routes/catalog.js';
import { handle as orderRoutes } from './server/routes/orders.js';
import { handle as affiliateRoutes } from './server/routes/affiliate.js';
import { handle as adminRoutes } from './server/routes/admin.js';
import { handle as insuranceRoutes } from './server/routes/insurance.js';
import { handle as mediaRoutes } from './server/routes/media.js';
import { handle as postRoutes } from './server/routes/posts.js';
import { handle as dealerRoutes } from './server/routes/dealers.js';
import { handle as accountRoutes } from './server/routes/account.js';
import { handle as partnerRoutes } from './server/routes/partners.js';
import { handle as pricingRoutes } from './server/routes/pricing.js';
import { handle as quotationRoutes } from './server/routes/quotations.js';
import { handle as creditRoutes } from './server/routes/credit.js';
import { handle as webhookRoutes } from './server/routes/webhooks.js';
import { handle as investRoutes } from './server/routes/invest.js';
import { handleSeo, isSeoPath } from './server/seo.js';
import { handleInvestPage, isInvestPath } from './server/invest-page.js';

const ROUTES = [webhookRoutes, authRoutes, accountRoutes, partnerRoutes, pricingRoutes, quotationRoutes, creditRoutes, catalogRoutes, postRoutes, dealerRoutes, orderRoutes, affiliateRoutes, insuranceRoutes, mediaRoutes, investRoutes, adminRoutes];

function notFound() {
  return new Response(JSON.stringify({ error: 'Không tìm thấy API' }), {
    status: 404,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export async function handle(request, env) {
  const url = new URL(request.url);

  // Website Việt Cam Đầu Tư (tên miền vietcam360.vn hoặc /dau-tu) — kiểm tra trước vì "/" của tên miền đó là site khác.
  if ((request.method === 'GET' || request.method === 'HEAD') && isInvestPath(url)) {
    return handleInvestPage(request, env, url, () => migrate(env));
  }

  // Trang dựng sẵn cho Google (robots.txt, sitemap.xml, tin tức, sản phẩm, danh mục) — xem server/seo.js.
  // Database lỗi thì handleSeo vẫn trả trang gốc: SEO không bao giờ được làm hỏng trang bán hàng.
  if ((request.method === 'GET' || request.method === 'HEAD') && isSeoPath(url.pathname)) {
    // Trang chủ không đọc database → không chờ migrate (trang chủ không bao giờ chậm / lỗi vì database).
    if (url.pathname !== '/') {
      try {
        await migrate(env);
      } catch (error) {
        console.error('[seo] migrate thất bại: ' + String((error && error.message) || error));
      }
    }
    try {
      return await handleSeo(request, env, url);
    } catch (error) {
      console.error('[seo] ' + url.pathname + ': ' + String((error && error.message) || error));
      return new Response('Dịch vụ tạm gián đoạn, vui lòng tải lại trang.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '30' } });
    }
  }

  try {
    await migrate(env);
  } catch (error) {
    // Không kết nối/khởi tạo được database: ném tiếp để api/index.js trả mã lỗi.
    console.error('[api] migrate thất bại: ' + String((error && error.message) || error));
    throw error;
  }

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
