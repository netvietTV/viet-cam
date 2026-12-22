// Bảng route của trang bán hàng (đường dẫn thật, không còn "#"), mỗi trang một module
// src/app/<segment>/page.tsx. Khu quản trị là ứng dụng riêng ở /admin (src/admin/).
//
//   /                      → app/page.tsx           (home)
//   /danh-muc/:category    → app/catalog/page.tsx
//   /tim-kiem?q=           → app/catalog/page.tsx
//   /flash-sale            → app/catalog/page.tsx
//   /san-pham/:id          → app/product/page.tsx
//   /gio-hang              → app/cart/page.tsx
//   /thanh-toan            → app/checkout/page.tsx
//   /don-hang[/:code]      → app/orders/page.tsx
//   /tai-khoan             → app/account/page.tsx
//   /dang-nhap, /dang-ky  → app/account/page.tsx
//   /affiliate             → app/affiliate/page.tsx
//   /gioi-thieu, /lien-he… → app/info/page.tsx (URL gọn ở INFO_PATHS; /trang/:slug cũ → chuyển sang URL gọn)
//   /bao-hiem              → app/insurance/page.tsx (poster tặng bảo hiểm, có mã QR)
//   /bao-hiem/giay-chung-nhan/:code → app/insurance/certificate.tsx (giấy chứng nhận Bảo Minh của một suất)
//   /bao-hiem/ban-yeu-cau/:code    → app/insurance/application.tsx (Bản yêu cầu bảo hiểm IE_1 khách đã ký)
//   /dang-ky-dai-ly        → app/partner/page.tsx  (hồ sơ khách sỉ / đại lý / nhà phân phối)
//   /dang-ky-cong-no       → app/credit/page.tsx   (hồ sơ đăng ký mua hàng công nợ)
//   /yeu-cau-bao-gia       → app/quote/page.tsx    (gửi yêu cầu báo giá; /bao-gia[/:code] báo giá của tôi)
//   /tin-tuc               → app/blog/page.tsx      (+ /chuyen-muc/:slug, /the/:tag, ?q=)
//   /tin-tuc/:slug         → app/blog/post.tsx
//   anything else           → app/not-found.tsx

import HomePage from './page.tsx';
import CatalogPage from './catalog/page.tsx';
import ProductPage from './product/page.tsx';
import CartPage from './cart/page.tsx';
import CheckoutPage from './checkout/page.tsx';
import OrdersPage from './orders/page.tsx';
import AccountPage from './account/page.tsx';
import AffiliatePage from './affiliate/page.tsx';
import ActivatePage from './activate/page.tsx';
import InfoPage from './info/page.tsx';
import DealersPage from './dealers/page.tsx';
import PartnerPage from './partner/page.tsx';
import QuotePage from './quote/page.tsx';
import CreditPage from './credit/page.tsx';
import InsurancePosterPage from './insurance/page.tsx';
import CertificatePage from './insurance/certificate.tsx';
import ApplicationPage from './insurance/application.tsx';
import BlogListPage from './blog/page.tsx';
import BlogPostPage from './blog/post.tsx';
import NotFoundPage from './not-found.tsx';
import type { RouteInfo } from '../lib/router.ts';
import { DEFAULT_SEO, setSeo } from '../lib/seo.ts';
import { navigate } from '../lib/router.ts';
import { INFO_PATHS, LEGACY_INFO_SLUGS, infoPath } from '../constants/info-content.js';
import type { PageProps, RouteParams } from '../types/index.ts';

/** Link cũ /trang/<tên> bấm trong app → thay URL bằng URL gọn (server đã trả 301 khi mở trực tiếp). */
function LegacyInfoRedirect({ params }: PageProps) {
  const key = (LEGACY_INFO_SLUGS as Record<string, string>)[String(params.slug || '').toLowerCase()];
  React.useEffect(() => { if (key) navigate(infoPath(key) + location.search, { replace: true }); }, [key]);
  return key ? null : <NotFoundPage />;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

interface RouteDef {
  pattern: RegExp;
  page: (props: PageProps) => any;
  params: (match: RegExpMatchArray | null, query: Record<string, string>) => RouteParams;
}

const ROUTES: RouteDef[] = [
  { pattern: /^\/?$/, page: HomePage, params: () => ({}) },
  {
    pattern: /^\/danh-muc\/([^/]+)$/,
    page: CatalogPage,
    params: (match) => ({ category: decodeURIComponent((match as RegExpMatchArray)[1]) }),
  },
  { pattern: /^\/tim-kiem$/, page: CatalogPage, params: (_match, query) => ({ q: query.q || '' }) },
  { pattern: /^\/flash-sale$/, page: CatalogPage, params: () => ({ flash: true }) },
  {
    pattern: /^\/san-pham\/([^/]+)$/,
    page: ProductPage,
    params: (match) => ({ id: decodeURIComponent((match as RegExpMatchArray)[1]) }),
  },
  { pattern: /^\/gio-hang$/, page: CartPage, params: () => ({}) },
  { pattern: /^\/thanh-toan$/, page: CheckoutPage, params: () => ({}) },
  { pattern: /^\/don-hang$/, page: OrdersPage, params: () => ({}) },
  {
    pattern: /^\/don-hang\/([^/]+)$/,
    page: OrdersPage,
    params: (match) => ({ code: decodeURIComponent((match as RegExpMatchArray)[1]) }),
  },
  { pattern: /^\/tai-khoan$/, page: AccountPage, params: () => ({}) },
  { pattern: /^\/dang-nhap$/, page: AccountPage, params: () => ({ tab: 'login' }) },
  { pattern: /^\/dang-ky$/, page: AccountPage, params: () => ({ tab: 'signup' }) },
  { pattern: /^\/affiliate$/, page: AffiliatePage, params: () => ({}) },
  { pattern: /^\/kich-hoat$/, page: ActivatePage, params: () => ({}) },
  { pattern: /^\/bao-hiem$/, page: InsurancePosterPage, params: () => ({}) },
  {
    pattern: /^\/bao-hiem\/ban-yeu-cau\/([^/]+)$/,
    page: ApplicationPage,
    params: (match) => ({ code: decodeURIComponent((match as RegExpMatchArray)[1]) }),
  },
  {
    pattern: /^\/bao-hiem\/giay-chung-nhan\/([^/]+)$/,
    page: CertificatePage,
    params: (match) => ({ code: decodeURIComponent((match as RegExpMatchArray)[1]) }),
  },
  { pattern: /^\/dai-ly\/?$/, page: DealersPage, params: () => ({}) },
  { pattern: /^\/dang-ky-dai-ly\/?$/, page: PartnerPage, params: () => ({}) },
  { pattern: /^\/yeu-cau-bao-gia\/?$/, page: QuotePage, params: () => ({}) },
  { pattern: /^\/dang-ky-cong-no\/?$/, page: CreditPage, params: () => ({}) },
  { pattern: /^\/bao-gia\/?$/, page: QuotePage, params: () => ({ view: 'list' }) },
  {
    pattern: /^\/bao-gia\/([^/]+)$/,
    page: QuotePage,
    params: (match) => ({ view: 'detail', code: decodeURIComponent((match as RegExpMatchArray)[1]) }),
  },
  { pattern: /^\/tin-tuc\/?$/, page: BlogListPage, params: () => ({}) },
  {
    pattern: /^\/tin-tuc\/chuyen-muc\/([^/]+)$/,
    page: BlogListPage,
    params: (match) => ({ category: decodeURIComponent((match as RegExpMatchArray)[1]) }),
  },
  {
    pattern: /^\/tin-tuc\/the\/([^/]+)$/,
    page: BlogListPage,
    params: (match) => ({ tag: decodeURIComponent((match as RegExpMatchArray)[1]) }),
  },
  {
    pattern: /^\/tin-tuc\/([^/]+)$/,
    page: BlogPostPage,
    params: (match) => ({ slug: decodeURIComponent((match as RegExpMatchArray)[1]) }),
  },
  ...Object.entries(INFO_PATHS as Record<string, string>).map(([slug, path]): RouteDef => ({
    pattern: new RegExp('^' + escapeRe(path) + '\\/?$'),
    page: InfoPage,
    params: () => ({ slug }),
  })),
  {
    pattern: /^\/trang\/([^/]+)$/,
    page: LegacyInfoRedirect,
    params: (match) => ({ slug: decodeURIComponent((match as RegExpMatchArray)[1]) }),
  },
];

export function RouteView({ route }: { route: RouteInfo }) {
  // Mỗi lần đổi trang: đưa title/meta về mặc định trước; trang nào có SEO riêng sẽ đặt lại
  // trong useEffect của nó (chạy SAU layout effect này).
  React.useLayoutEffect(() => {
    setSeo(DEFAULT_SEO);
  }, [route.path]);
  const matched = ROUTES.find((definition) => definition.pattern.test(route.path));
  if (!matched) return <NotFoundPage />;

  const match = route.path.match(matched.pattern);
  const params = matched.params(match, route.query);
  const Page = matched.page;
  return <Page params={params} query={route.query} />;
}
