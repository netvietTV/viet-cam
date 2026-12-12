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
//   /trang/:slug           → app/info/page.tsx
//   /bao-hiem              → app/insurance/page.tsx (poster tặng bảo hiểm, có mã QR)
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
import InsurancePosterPage from './insurance/page.tsx';
import NotFoundPage from './not-found.tsx';
import type { RouteInfo } from '../lib/router.ts';
import type { PageProps, RouteParams } from '../types/index.ts';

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
    pattern: /^\/trang\/([^/]+)$/,
    page: InfoPage,
    params: (match) => ({ slug: (match as RegExpMatchArray)[1] }),
  },
];

export function RouteView({ route }: { route: RouteInfo }) {
  const matched = ROUTES.find((definition) => definition.pattern.test(route.path));
  if (!matched) return <NotFoundPage />;

  const match = route.path.match(matched.pattern);
  const params = matched.params(match, route.query);
  const Page = matched.page;
  return <Page params={params} query={route.query} />;
}
