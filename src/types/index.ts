// Domain types — mirror the exact JSON shapes returned by server/routes/*.js.
// Nothing here changes the transport contract: these are only compile-time descriptions
// of what the existing API already sends.

export interface Category {
  slug: string;
  name: string;
  icon: string;
  tint: string;
  /** Số sản phẩm đang bán (API /categories). */
  productCount?: number;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  categorySlug: string;
  brand: string;
  price: number;
  /** Giá bán = 0 → "Giá liên hệ": không bán online, khách gọi / nhắn Zalo để được báo giá. */
  contactPrice?: boolean;
  priceOld: number | null;
  flashPrice: number | null;
  isFlash: boolean;
  /** Chương trình Flash Sale đang áp giá cho sản phẩm này (null nếu không có). */
  flash?: FlashInfo | null;
  finalPrice: number;
  discountPercent: number;
  /** Khối lượng tịnh mỗi túi (kg) và giá quy đổi /kg — null nếu sản phẩm chưa khai báo khối lượng. */
  weightKg?: number | null;
  pricePerKg?: number | null;
  thumb: string;
  images: string[];
  badge: string;
  short: string;
  description: string;
  sold: number;
  rating: number;
  reviewCount: number;
  stock: number;
  active: boolean;
}

export interface Voucher {
  code: string;
  kind: string;
  value: number;
  max_discount: number | null;
  min_order: number;
  label: string;
}

export interface Review {
  id: string;
  name: string;
  rating: number;
  content: string;
  created_at: number;
}

export interface HomeStats {
  products: number;
  customers: number;
  orders: number;
}

export interface BannerCta {
  label: string;
  href: string;
}

/** Banner trang chủ (quản lý ở /admin/banner). placement: 'hero' slide lớn, 'side' thẻ nhỏ. */
export interface Banner {
  id: string;
  placement: 'hero' | 'side';
  eyebrow: string;
  title: string;
  sub: string;
  image: string;
  tone: string;
  icon: string;
  cta: BannerCta[];
}

export interface FlashInfo {
  saleId: string;
  saleName: string;
  price: number;
  quota: number;
  sold: number;
  remaining: number;
  perOrderLimit: number;
  endsAt: number;
}

export interface HomeData {
  banners?: { hero: Banner[]; side: Banner[] };
  categories: Category[];
  flash: { endsAt: number | null; items: Product[]; upcoming?: { name: string; startsAt: number; endsAt: number } | null };
  bestsellers: Product[];
  giftSets: Product[];
  vouchers: Voucher[];
  stats: HomeStats;
}

export interface ProductListResponse {
  items: Product[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
  sort?: string;
}

export interface ProductDetailResponse {
  product: Product;
  reviews: Review[];
  related: Product[];
  vouchers: Voucher[];
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  phone: string;
  role: string;
  /** Mọi vai trò của tài khoản (khách / sỉ / đại lý / nhân viên…). */
  roles?: string[];
  isAffiliate: boolean;
  refCode: string;
  tier: string;
  commissionRate: number;
  /** Ảnh đại diện (/api/media/avatars/…); rỗng = hiện chữ cái đầu tên. */
  avatarUrl?: string;
}

/** Quyền theo phân hệ quản trị: 'r' = chỉ xem, 'w' = xem + thao tác. */
export type PermissionMap = Record<string, 'r' | 'w'>;

export interface SessionState {
  user: PublicUser | null;
  /** true = đang đăng nhập phiên QUẢN TRỊ bằng tài khoản nhân viên (/admin). */
  isAdmin: boolean;
  /** true = tài khoản có vai trò nhân viên (dù đang ở phiên mua hàng) — để hiện link "Quản trị". */
  isStaff?: boolean;
  loaded: boolean;
  role?: string;
  roleLabel?: string;
  permissions?: PermissionMap;
}

export interface MeResponse {
  user: PublicUser | null;
  isAdmin: boolean;
  isStaff?: boolean;
  roles?: { key: string; label: string; kind: string }[];
  role?: string;
  roleLabel?: string;
  permissions?: PermissionMap;
}

export interface AuthResponse {
  accessToken: string;
  expiresIn: number;
  user: PublicUser;
}

export interface CartItem {
  id: string;
  name: string;
  thumb: string;
  price: number;
  qty: number;
  stock: number;
}

export interface OrderItem {
  productId?: string;
  name: string;
  thumb: string;
  price: number;
  qty: number;
  /** 'kg' = dòng mua sỉ: qty là số kg, price là đồng/kg. */
  unit?: 'kg';
}

export interface InvoiceConfig { goodsRate: number; companyNoVat: boolean; shippingRate: number }
export interface InvoiceBuyer { type: 'individual' | 'household' | 'company'; name: string; taxCode: string; address: string; email: string }
/** rate = null: không phải kê khai, tính nộp thuế GTGT. */
export interface InvoiceTaxPart { gross: number; rate: number | null; net: number; vat: number }
export interface InvoiceTax { goods: InvoiceTaxPart; shipping: InvoiceTaxPart; net: number; vat: number; total: number }
export interface OrderInvoice extends InvoiceBuyer {
  tax: InvoiceTax;
  status: 'requested' | 'issued';
  invoiceNo: string;
  lookupUrl: string;
  issuedAt: number | null;
  createdAt: number;
}

export interface Order {
  id: string;
  /** retail / b2b (giá sỉ, giá riêng) / quote (từ báo giá). */
  orderType?: string;
  code: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  note: string;
  subtotal: number;
  shippingFee: number;
  discount: number;
  total: number;
  paymentMethod: string;
  /** unpaid / paid / refunded — server quyết định. */
  paymentStatus?: string;
  paidAt?: string | null;
  /** Chỉ có ở trang chi tiết, với đơn chuyển khoản chưa thanh toán: tài khoản nhận + QR VietQR do server tạo. */
  bankTransfer?: BankTransfer | null;
  /** Suất bảo hiểm của đơn (có hiệu lực từ khi Việt Cam xác nhận đơn). */
  insurance?: OrderPolicy[];
  /** Ưu đãi bảo hiểm của đơn theo chương trình đang chạy (hiện cạnh QR thanh toán). */
  insuranceOffer?: InsuranceOffer | null;
  /** Yêu cầu xuất hoá đơn (chỉ ở trang chi tiết, chỉ chủ đơn thấy). */
  invoice?: OrderInvoice | null;
  /** Yêu cầu huỷ và hoàn tiền mới nhất. */
  refund?: OrderRefund | null;
  status: string;
  voucherCode: string;
  commission: number;
  createdAt: number;
  items: OrderItem[];
}

export interface OrderRefund {
  status: 'pending' | 'approved' | 'rejected' | 'refunded' | 'withdrawn';
  amount: number;
  reason: string;
  note: string;
  bankName: string;
  accountMasked: string;
  accountHolder: string;
  createdAt: number;
  decidedAt: number | null;
  decisionNote: string;
  refundedAt: number | null;
  refundRef: string;
}

export interface BankTransfer {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  branch: string;
  amount: number;
  content: string;
  /** SVG do server dựng từ chuỗi VietQR (thư viện qrcode-generator) — không chứa dữ liệu người dùng nhập. */
  qrSvg: string;
  autoConfirm: boolean;
}

export interface OrdersResponse {
  orders: Order[];
  page: number;
  total: number;
  hasMore: boolean;
}

export interface VoucherCheckResponse {
  code: string;
  discount: number;
  label: string;
}

export interface AffiliateRecentOrder {
  code: string;
  total: number;
  commission: number;
  status: string;
  createdAt: number;
}

export interface AffiliateFeaturedProduct {
  id: string;
  name: string;
  thumb: string;
  price: number;
}

export interface AffiliateMe {
  isAffiliate: boolean;
  refCode?: string;
  tier?: string;
  commissionRate?: number;
  social?: string;
  clicks?: number;
  orderCount?: number;
  revenue?: number;
  commission?: number;
  recentOrders?: AffiliateRecentOrder[];
  featured?: AffiliateFeaturedProduct[];
}

export interface AffiliateJoinResponse {
  ok: boolean;
  refCode: string;
  tier: string;
  commissionRate: number;
}

// Kiểu dữ liệu của khu quản trị đã tách sang src/types/admin.ts (dashboard nhiều phân hệ).

/** Params extracted by the router from the hash path (same keys the old ROUTES table produced). */
export interface RouteParams {
  category?: string;
  q?: string;
  flash?: boolean;
  id?: string;
  code?: string;
  tab?: string;
  slug?: string;
  tag?: string;
  /** Trang báo giá: list (/bao-gia) / detail (/bao-gia/:code). */
  view?: string;
}

/** Every page module receives { params, query } — mirrors a Next.js page component's props. */
export interface PageProps {
  params: RouteParams;
  query: Record<string, string>;
}

export interface ProductQuery {
  page: number;
  pageSize: number;
  sort: string;
  category?: string;
  q?: string;
  flash?: boolean;
  minPrice?: string;
  maxPrice?: string;
}

// ------------------------------------------------------------------ bài viết (Tin tức)
export interface PostCard {
  slug: string;
  title: string;
  excerpt: string;
  cover: string;
  coverAlt: string;
  category: string;
  categoryName: string;
  tags: string[];
  publishedAt: number | null;
  updatedAt: number | null;
  readingMinutes: number;
  authorName: string;
}

export interface PostHeading {
  level: 2 | 3;
  id: string;
  text: string;
}

export interface PostDetail extends PostCard {
  body: string;
  headings: PostHeading[];
  metaTitle: string;
  metaDescription: string;
  ogImage: string;
}

export interface PostListResponse {
  posts: PostCard[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface PostDetailResponse {
  post: PostDetail;
  related: PostCard[];
}

export interface PostCategory {
  slug: string;
  name: string;
  description: string;
  count: number;
}

/** Suất bảo hiểm của một đơn web — CCCD đã che; needsInfo = chưa khai CCCD người được bảo hiểm. */
export interface OrderPolicy {
  code: string;
  seq: number;
  programName: string;
  status: string;
  relation: string;
  beneficiaryName: string;
  beneficiaryId: string;
  needsInfo: boolean;
  registerBy?: number;
  lapsed?: boolean;
  /** Có Giấy chứng nhận bảo hiểm (Bảo Minh) — xem tại /bao-hiem/giay-chung-nhan/:code. */
  hasCertificate?: boolean;
  /** 'baominh' | 'mic' — bảo hiểm khách đã chọn; '' = chưa đăng ký. */
  insurer?: string;
  /** Đã ký Bản yêu cầu bảo hiểm (IE_1) qua OTP — xem tại /bao-hiem/ban-yeu-cau/:code. */
  hasApplication?: boolean;
  activatedAt: number;
  expiresAt: number;
}

export interface InsuranceOffer {
  name: string;
  bags: number;
  minBagKg: number;
  /** Số kg (gạo khác tím than) cho 1 suất; 0 = mỗi túi 1 suất. */
  minOrderKg?: number;
  /** > 0 khi giỏ hàng chưa đủ kg để có suất đầu tiên (bags = 0). */
  missingKg?: number;
  durationDays: number;
  benefitMode: 'all' | 'choose';
  benefits: { title: string; note: string; amount: number; logo?: string }[];
  /** Link đăng ký bảo hiểm của đơn vị bảo hiểm (rỗng = dùng luồng khai CCCD trên web). */
  registerUrl?: string;
  /** Số người điền thông tin ngay ở trang thanh toán (tối đa). */
  formLimit?: number;
}
