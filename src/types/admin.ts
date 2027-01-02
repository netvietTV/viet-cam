// Kiểu dữ liệu cho dashboard quản trị — phản chiếu đúng JSON mà server/routes/admin/*.js trả về.

import type { OrderRefund } from './index.ts';

export interface AdminProgramSummary {
  id: string;
  code: string;
  name: string;
  partner: string;
  status: string;
  quotaTotal: number;
  quotaUsed: number;
  quotaLeft: number;
  budgetTotal: number;
  budgetUsed: number;
  budgetLeft: number;
  premiumFee: number;
  benefitAmount: number;
  startsAt: number;
  endsAt: number;
}

export interface AdminSeriesPoint {
  d: number;
  label: string;
  revenue: number;
  orders: number;
}

export interface AdminBusinessStats {
  days: number;
  /** Chỉ đơn đã thu tiền. */
  revenue: number;
  /** Đơn chưa huỷ, chưa thu tiền. */
  awaiting: number;
  revenueRetail: number;
  revenueWholesale: number;
  ordersRetail: number;
  ordersWholesale: number;
  newOrders: number;
  pending: number;
  newCustomers: number;
  customers: number;
  activeAgents: number;
  wholesaleAccounts: number;
  pendingPartnerApps: number;
  pendingCreditApps: number;
  openQuotes: number;
  liveFlashSales: number;
}

export interface AdminOverview {
  business: AdminBusinessStats;
  revenue: number;
  awaiting: number;
  paidOrders: number;
  orders: number;
  pending: number;
  bags: number;
  customers: number;
  products: number;
  affiliates: number;
  aov: number;
  pendingShipments: number;
  policies: {
    issued: number;
    activated: number;
    cancelled: number;
    activationRate: number;
    premium: number;
    programRevenue: number;
  };
  program: AdminProgramSummary | null;
  series: AdminSeriesPoint[];
  statusCounts: Record<string, number>;
  recentOrders: { code: string; name: string; phone: string; total: number; status: string; createdAt: number }[];
  topProducts: { id: string; name: string; thumb: string; price: number; sold: number; stock: number }[];
  lowStock: { id: string; name: string; stock: number }[];
}

// ---------------------------------------------------------------- sản phẩm

export interface AdminProduct {
  id: string;
  name: string;
  categorySlug: string;
  brand: string;
  price: number;
  priceOld: number | null;
  flashPrice: number | null;
  thumb: string;
  stock: number;
  sold: number;
  active: boolean;
  badge: string;
  short: string;
  description: string;
  weightKg: number | null;
}

export interface AdminProductsResponse {
  products: AdminProduct[];
  total: number;
  /** Số sản phẩm theo trạng thái hiển thị (theo từ khoá đang tìm). */
  counts?: { all: number; active: number; hidden: number };
  page: number;
  hasMore: boolean;
}

// ----------------------------------------------------------------- tồn kho

export interface AdminInventoryItem {
  id: string;
  name: string;
  thumb: string;
  categorySlug: string;
  price: number;
  stock: number;
  sold: number;
  active: boolean;
}

/** Lúa, gạo bán theo tấn (lấy từ Bảng giá sỉ). tons = null: chưa nhập số lượng. */
export interface AdminBulkStock { group: string; name: string; price: number; tons: number | null; soldTons: number }

export interface AdminInventoryResponse {
  bulk: AdminBulkStock[];
  items: AdminInventoryItem[];
  summary: { skus: number; stock: number; value: number; outOfStock: number; low: number };
  total: number;
  page: number;
  hasMore: boolean;
}

export interface AdminMovement {
  id: string;
  productId: string;
  productName: string;
  kind: string;
  qty: number;
  stockAfter: number;
  note: string;
  createdAt: number;
}

export interface AdminMovementsResponse {
  movements: AdminMovement[];
  total: number;
  page: number;
  hasMore: boolean;
}

// --------------------------------------------------------------- đơn hàng

export interface AdminOrder {
  code: string;
  name: string;
  phone: string;
  address: string;
  total: number;
  paymentMethod: string;
  paymentStatus: string;
  paidAt: number | null;
  paymentRef: string;
  paidBy: string;
  cancelledAt?: number | null;
  /** Khách tự huỷ trên web. */
  customerCancelled?: boolean;
  status: string;
  createdAt: number;
  commission: number;
  refCode?: string;
  /** retail / b2b / quote */
  orderType?: string;
  /** "Gạo ST25 × 2; Lúa OM (lúa tươi) × 2,5 tấn" */
  linesText?: string;
  /** Không có quyền Thanh toán thì chỉ có status. */
  invoice?: (Partial<import('./index.ts').OrderInvoice> & { status: 'requested' | 'issued' }) | null;
  /** Trạng thái yêu cầu hoàn tiền mới nhất ('' = không có). */
  refundStatus?: string;
}

export interface AdminRefund extends OrderRefund {
  id: string;
  decidedBy: string;
  refundedBy: string;
  /** Có quyền Thanh toán: thấy số tài khoản đầy đủ, nội dung và QR chuyển tiền. */
  fullBank: boolean;
  accountNumber?: string;
  content?: string;
  qrSvg?: string;
}

export interface AdminOrdersResponse {
  orders: AdminOrder[];
  summary: { revenue: number; pending: number; shipping: number; unpaid: number };
  total: number;
  page: number;
  hasMore: boolean;
  /** SePay đang tự xác nhận đơn chuyển khoản. */
  sepayAuto?: boolean;
  /** Số yêu cầu hoàn tiền chờ duyệt / chờ chuyển tiền. */
  refundsOpen?: number;
}

// -------------------------------------------------------------- banner trang chủ

export interface AdminBanner {
  id: string;
  placement: 'hero' | 'side';
  eyebrow: string;
  title: string;
  sub: string;
  image: string;
  tone: string;
  icon: string;
  cta: { label: string; href: string }[];
  cta1Label: string;
  cta1Href: string;
  cta2Label: string;
  cta2Href: string;
  sortOrder: number;
  active: boolean;
  startsAt: number | null;
  endsAt: number | null;
  updatedAt: number;
}

export interface BannerPayload {
  placement: 'hero' | 'side';
  eyebrow: string;
  title: string;
  sub: string;
  image: string;
  tone: string;
  icon: string;
  cta1Label: string;
  cta1Href: string;
  cta2Label: string;
  cta2Href: string;
  active: boolean;
  startsAt: number | null;
  endsAt: number | null;
}

// -------------------------------------------------------------- nhân viên & nhật ký

export interface StaffMember {
  id: string;
  email: string;
  name: string;
  phone: string;
  role: string;
  roleLabel: string;
  /** Mọi vai trò nhân viên của tài khoản (một người có thể kiêm nhiều bộ phận). */
  roles: string[];
  roleLabels: string[];
  status: 'active' | 'locked';
  createdAt: number;
  lastActiveAt: number | null;
  lastLoginAt: number | null;
  activeSessions: number;
}

export interface RoleDef {
  key: string;
  label: string;
  kind: 'staff' | 'customer';
  description: string;
  isSystem: boolean;
  permissionsLocked: boolean;
  permissions: Record<string, 'r' | 'w'>;
  members: number;
}

export interface RolesResponse {
  roles: RoleDef[];
  modules: string[];
}

export interface StaffRole {
  key: string;
  label: string;
  permissions: Record<string, 'r' | 'w'>;
}

export interface StaffResponse {
  staff: StaffMember[];
  roles: StaffRole[];
  modules: string[];
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  actorRoleLabel: string;
  module: string;
  action: string;
  target: string;
  summary: string;
  detail: string;
  ip: string;
  status: number;
  createdAt: number;
}

export interface AuditResponse {
  logs: AuditLog[];
  modules: string[];
  total: number;
  page: number;
  hasMore: boolean;
}

// -------------------------------------------------------------- khách hàng

export interface AdminCustomer {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  isStaff: boolean;
  /** individual | business | wholesale | agent | distributor */
  type: string;
  typeLabel: string;
  companyName: string;
  taxCode: string;
  status: 'active' | 'locked';
  isAffiliate: boolean;
  tier: string;
  refCode: string;
  orders: number;
  spend: number;
  lastOrder: number;
  lastLoginAt: number | null;
  createdAt: number;
}

export interface AdminCustomerDetail {
  customer: {
    id: string;
    email: string;
    name: string;
    phone: string;
    customerType: 'individual' | 'business';
    companyName: string;
    taxCode: string;
    type: string;
    typeLabel: string;
    status: 'active' | 'locked';
    createdAt: number;
    adminNote: string;
    isStaff: boolean;
    roles: string[];
    isAffiliate: boolean;
    refCode: string;
    lastLoginAt: number | null;
    activeSessions: number;
  };
  addresses: Array<{ id: string; label: string; recipient: string; phone: string; fullText: string; isDefault: boolean }>;
  orders: Array<{ code: string; status: string; total: number; paymentMethod: string; paymentStatus: string; items: number; createdAt: number }>;
  stats: { orders: number; spend: number; cancelled: number };
}

export interface AdminCustomersResponse {
  customers: AdminCustomer[];
  summary: { customers: number; affiliates: number; businesses: number; locked: number };
  types: Array<{ key: string; label: string }>;
  total: number;
  page: number;
  hasMore: boolean;
}

// ------------------------------------------------------------- vận chuyển

export interface Shipment {
  id: string;
  orderCode: string;
  carrier: string;
  trackingCode: string;
  status: string;
  fee: number;
  province: string;
  note: string;
  customer: string;
  phone: string;
  address: string;
  total: number;
  createdAt: number;
  updatedAt: number;
}

export interface ShipmentsResponse {
  shipments: Shipment[];
  summary: { total: number; inTransit: number; delivered: number; returned: number; fee: number };
  total: number;
  page: number;
  hasMore: boolean;
}

export interface PendingShipmentsResponse {
  orders: { code: string; name: string; phone: string; address: string; total: number; status: string; createdAt: number }[];
}

// -------------------------------------------------------------- marketing

export interface Campaign {
  id: string;
  name: string;
  channel: string;
  status: string;
  budget: number;
  spent: number;
  orders: number;
  revenue: number;
  roas: number;
  startsAt: number;
  endsAt: number;
  note: string;
  createdAt: number;
}

export interface CampaignsResponse {
  campaigns: Campaign[];
  summary: {
    campaigns: number;
    budget: number;
    spent: number;
    revenue: number;
    budgetLeft: number;
    roas: number;
    cpo: number;
  };
  total: number;
  page: number;
  hasMore: boolean;
}

export interface AdminVoucher {
  code: string;
  kind: string;
  value: number;
  maxDiscount: number;
  minOrder: number;
  label: string;
  active: boolean;
  expiresAt: number;
  startsAt: number;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  usedCount: number;
  /** running | scheduled | expired | exhausted | paused — tính ở server theo giờ hiện tại. */
  status: string;
}

export interface VoucherPayload {
  code?: string;
  label: string;
  kind: string;
  value: number;
  maxDiscount: number | null;
  minOrder: number;
  startsAt: number | null;
  expiresAt: number | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  active: boolean;
}

export interface VouchersResponse {
  vouchers: AdminVoucher[];
}

// ---------------------------------------------------------------- nội dung

export interface ContentEntry {
  id: string;
  slug: string;
  title: string;
  type: string;
  status: string;
  summary: string;
  body: string;
  createdAt: number;
  updatedAt: number;
}

export interface ContentResponse {
  entries: ContentEntry[];
  summary: { total: number; published: number };
}

// ---------------------------------------------------- chương trình bảo hiểm

export interface InsuranceProgram {
  id: string;
  code: string;
  name: string;
  partner: string;
  status: string;
  quotaTotal: number;
  budgetTotal: number;
  premiumFee: number;
  benefitAmount: number;
  durationDays: number;
  minBags: number;
  minBagKg: number;
  /** Số kg (gạo khác tím than) cho 1 suất; 0 = mỗi túi 1 suất. */
  minOrderKg?: number;
  /** Các gói/quyền lợi hiển thị trên poster /bao-hiem. */
  benefits: ProgramBenefit[];
  /** 'all' = mỗi suất hưởng tất cả quyền lợi (bảo hiểm kép); 'choose' = chọn 1. */
  benefitMode: 'all' | 'choose';
  qualityTitle: string;
  qualityItems: string[];
  registerUrl?: string;
  startsAt: number;
  endsAt: number;
  terms: string;
  createdAt: number;
  issued: number;
  activated: number;
  premium: number;
  quotaLeft: number;
  budgetLeft: number;
  quotaUsedPercent: number;
  budgetUsedPercent: number;
}

export interface ProgramBenefit {
  icon: string;
  title: string;
  amount: number;
  note: string;
  /** Logo đơn vị bảo hiểm (ảnh trong hệ thống); có logo thì poster hiện logo thay cho biểu tượng + tên. */
  logo?: string;
}

export interface ProgramsResponse {
  programs: InsuranceProgram[];
}

export interface IssueResult {
  ok: boolean;
  created: number;
  skipped: number;
  quotaLeft?: number;
  budgetLeft?: number;
  truncated?: boolean;
  note?: string;
}

// ------------------------------------------------------------- suất / QR

export interface InsurancePolicy {
  /** Suất theo đơn chưa khai người được bảo hiểm: hạn đăng ký (giây) và đã quá hạn chưa. */
  registerBy?: number;
  lapsed?: boolean;
  id: string;
  code: string;
  programId: string;
  programName: string;
  programDurationDays: number;
  orderCode: string;
  seq: number;
  productName: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  beneficiaryName: string;
  beneficiaryId: string;
  status: string;
  premiumFee: number;
  premiumStatus: string;
  premiumPaidAt: number;
  benefitAmount: number;
  token: string;
  agentCode: string;
  issuedAt: number;
  activatedAt: number;
  expiresAt: number;
  /** order = cấp theo đơn web; packaging = kích hoạt bằng mã in trên bao bì. */
  source?: string;
  relation?: string;
  beneficiaryDob?: string;
  consentAt?: number;
  beneficiaryGender?: string;
  beneficiaryPhone?: string;
  beneficiaryEmail?: string;
  /** Trạng thái đơn hàng gốc (suất theo đơn web). */
  orderStatus?: string;
  consentIp?: string;
  /** Đã điền đủ thông tin người được bảo hiểm. */
  hasInfo?: boolean;
  /** Suất từ QR bao bì đang chờ admin duyệt ảnh mua hàng. */
  awaitingReview?: boolean;
  hasProof?: boolean;
  purchasePlace?: string;
  reviewNote?: string;
  reviewedAt?: number;
  /** Số suất khác dùng CÙNG một ảnh (trùng tuyệt đối). */
  proofDuplicates?: number;
  /** Số suất bao bì khác của cùng tài khoản trong ±30 ngày. */
  userPackaging30d?: number;
  /** Đăng ký theo Bản yêu cầu (mẫu IE_1): số seri bao bì, bản yêu cầu đầy đủ, lúc xác nhận OTP. */
  serial?: string;
  serial2?: string;
  hasProof2?: boolean;
  riceType?: string;
  /** 'baominh' | 'mic' | '' (chưa chọn). */
  insurer?: string;
  application?: StoredApplication | null;
  phoneVerifiedAt?: number;
}

/** Bản yêu cầu bảo hiểm đã lưu ở server (server/lib/insurance.js → validateApplication + seri). */
export interface StoredApplication {
  version: string;
  buyer: { name: string; dob: string; idNumber: string; gender: string; phone: string; email: string; taxCode: string; address: string };
  insuredSameAsBuyer: boolean;
  insured: { name: string; dob: string; idNumber: string; gender: string; phone: string; email: string; relation: string };
  beneficiary: { mode: 'law' | 'designated'; name: string; idNumber: string; relation: string };
  serial: string;
  serialRead: string;
  serial2?: string;
  serialRead2?: string;
  riceType?: string;
  insurer?: string;
  otpPhone: string;
  otpChannel?: 'sms' | 'email';
  otpEmail?: string;
  confirmedAt: number;
}

export interface RegistrationStats {
  total: number;
  registered: number;
  missing: number;
  pending: number;
  /** Suất từ QR bao bì chờ duyệt. */
  review: number;
  active: number;
  expired: number;
  cancelled: number;
  last7: number;
}

export interface PoliciesResponse {
  policies: InsurancePolicy[];
  summary: { issued: number; activated: number; cancelled: number; premium: number };
  stats?: RegistrationStats;
  total: number;
  page: number;
  hasMore: boolean;
}

export interface PremiumsResponse {
  premiums: InsurancePolicy[];
  summary: { total: number; paid: number; pending: number; pendingCount: number };
  total: number;
  page: number;
  hasMore: boolean;
}

// ----------------------------------------------------------------- đại lý

export interface Agent {
  id: string;
  code: string;
  name: string;
  type: string;
  phone: string;
  email: string;
  region: string;
  tier: string;
  commissionRate: number;
  creditLimit: number;
  status: string;
  note: string;
  createdAt: number;
  policies: number;
  activated: number;
  premium: number;
  isPublic: boolean;
  slug: string;
  address: string;
  province: string;
  district: string;
  hours: string;
  intro: string;
  logo: string;
  photo: string;
  zalo: string;
  mapUrl: string;
  publicOrder: number;
}

export interface AgentsResponse {
  agents: Agent[];
  summary: { agents: number; active: number; credit: number };
  total: number;
  page: number;
  hasMore: boolean;
}

// --------------------------------------------------------------- đối soát

export interface Reconciliation {
  id: string;
  code: string;
  channel: string;
  periodFrom: number;
  periodTo: number;
  systemAmount: number;
  partnerAmount: number;
  premiumAmount: number;
  policies: number;
  variance: number;
  status: string;
  note: string;
  createdAt: number;
  confirmedAt: number;
}

export interface ReconciliationsResponse {
  reconciliations: Reconciliation[];
  summary: { total: number; draft: number; confirmed: number; variance: number };
  total: number;
  page: number;
  hasMore: boolean;
}

// ---------------------------------------------------------------- báo cáo

export interface ReportResponse {
  range: { from: number; to: number };
  summary: {
    revenue: number;
    awaiting: number;
    orders: number;
    paidOrders: number;
    bags: number;
    aov: number;
    policies: number;
    activated: number;
    activationRate: number;
    premium: number;
    premiumPaid: number;
    statusCounts: Record<string, number>;
  };
  daily: AdminSeriesPoint[];
  byCategory: { key: string; name: string; bags: number; revenue: number }[];
  byProduct: { id: string; name: string; bags: number; revenue: number }[];
  byProgram: { id: string; name: string; policies: number; activated: number; premium: number }[];
  byAgent: { code: string; name: string; policies: number; activated: number; premium: number }[];
}

// -------------------------------------------------- kích hoạt QR (công khai)

export interface PublicPolicy {
  code: string;
  programName: string;
  status: string;
  benefitAmount: number;
  durationDays: number;
  productName: string;
  customerName: string;
  beneficiaryName: string;
  issuedAt: number;
  activatedAt: number;
  expiresAt: number;
}

export interface InsuranceBenefit {
  icon: string;
  title: string;
  logo?: string;
  amount: number;
  note: string;
}

/** Chương trình công khai (poster /bao-hiem, trang kích hoạt bằng mã trên bao bì). */
export interface PublicProgram {
  code: string;
  name: string;
  partner: string;
  durationDays: number;
  minBagKg: number;
  /** Số kg (gạo khác tím than) cho 1 suất; 0 = mỗi túi 1 suất. */
  minOrderKg?: number;
  benefitAmount: number;
  benefitMode: 'all' | 'choose';
  benefits: InsuranceBenefit[];
  qualityTitle: string;
  qualityItems: string[];
  terms: string;
  /** Link đăng ký bảo hiểm của đơn vị bảo hiểm — có thì nút "Kích hoạt" và /kich-hoat đưa thẳng tới đây. */
  registerUrl?: string;
  endsAt: number | null;
  /** Ảnh bao bì thật (sản phẩm đang bán, mỗi cỡ túi một ảnh) — chỉ có ở /insurance/program. */
  bags?: { kg: number; name: string; image: string; href: string }[];
}

export interface PublicPolicyResponse {
  policy: PublicPolicy;
}

export interface MyPolicy {
  code: string;
  hasCertificate?: boolean;
  insurer?: string;
  programName: string;
  source: 'order' | 'packaging';
  status: string;
  relation: string;
  beneficiaryName: string;
  beneficiaryId: string;
  activatedAt: number;
  expiresAt: number;
  /** Suất từ QR bao bì: nơi mua khách ghi; lý do khi bị từ chối. */
  purchasePlace?: string;
  reviewNote?: string;
  /** Số seri bao bì (đăng ký theo Bản yêu cầu). */
  serial?: string;
  /** Có Bản yêu cầu bảo hiểm (IE_1) khách đã ký → xem / tải ở /bao-hiem/ban-yeu-cau/:code. */
  hasApplication?: boolean;
  /** Suất theo đơn hàng chưa đăng ký người được bảo hiểm → nút "Đăng ký bảo hiểm". */
  needsInfo?: boolean;
  /** Hạn đăng ký của suất theo đơn chưa khai (giây); lapsed = đã quá hạn. */
  registerBy?: number;
  lapsed?: boolean;
}

export interface MyPoliciesResponse {
  policies: MyPolicy[];
  account: { name: string; phone: string };
}

export interface ActivateResponse {
  ok: boolean;
  alreadyActivated: boolean;
  policy: PublicPolicy;
}

// ------------------------------------------------------------------ bài viết (Tin tức)
export type PostStatus = 'draft' | 'published' | 'scheduled';

export interface AdminPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  cover: string;
  category: string;
  tags: string[];
  status: PostStatus;
  publishAt: number | null;
  authorName: string;
  createdAt: number;
  updatedAt: number;
  seoScore: number;
  // chỉ có khi lấy chi tiết
  body?: string;
  coverAlt?: string;
  metaTitle?: string;
  metaDescription?: string;
  ogImage?: string;
}

export interface AdminPostsResponse {
  posts: AdminPost[];
  total: number;
  page: number;
  hasMore: boolean;
  counts: { all: number; draft: number; published: number; scheduled: number };
}

export interface PostPayload {
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  cover: string;
  coverAlt: string;
  category: string;
  tags: string[];
  metaTitle: string;
  metaDescription: string;
  ogImage: string;
  publish: 'draft' | 'now' | 'schedule';
  publishAt?: number;
}

export interface AdminPostCategory {
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
  count: number;
}
