// Admin API — mọi endpoint /api/admin/* dùng bởi dashboard.
// Endpoint cũ (overview / products / orders) giữ nguyên chữ ký để không phá vỡ luồng đang chạy.

import { api, ApiError, authFetch, del, get, patch, post, put } from '../lib/api.ts';
import type { BmCertificateData } from '../lib/bao-minh-word.ts';
import type { MyPolicy, MyPoliciesResponse, PublicProgram,
  ActivateResponse,
  AdminCustomersResponse,
  AdminInventoryResponse,
  AdminMovementsResponse,
  AdminOrdersResponse,
  AdminOverview,
  AdminProduct,
  AdminProductsResponse,
  AdminBanner,
  AdminVoucher,
  Agent,
  AuditResponse,
  BannerPayload,
  AgentsResponse,
  Campaign,
  CampaignsResponse,
  ContentEntry,
  ContentResponse,
  InsurancePolicy,
  InsuranceProgram,
  IssueResult,
  PendingShipmentsResponse,
  PoliciesResponse,
  PremiumsResponse,
  ProgramBenefit,
  ProgramsResponse,
  PublicPolicyResponse,
  Reconciliation,
  ReconciliationsResponse,
  ReportResponse,
  Shipment,
  ShipmentsResponse,
  StaffMember,
  StaffResponse,
  RolesResponse,
  AdminCustomerDetail,
  VouchersResponse,
  VoucherPayload,
  AdminPost,
  AdminPostsResponse,
  AdminPostCategory,
  PostPayload,
} from '../types/admin.ts';

type Query = Record<string, string | number | undefined>;

/** Cỡ trang tạm thời khi gom dữ liệu để xuất file (xem withExportPageSize). 0 = mặc định của server. */
let exportPageSize = 0;

/**
 * Gọi một hàm fetch danh sách với cỡ trang lớn (500). Cờ chỉ bật trong lúc hàm dựng URL
 * (đồng bộ, trước lần await đầu tiên) nên không ảnh hưởng request khác đang chạy song song.
 */
export function withExportPageSize<T>(call: () => Promise<T>): Promise<T> {
  exportPageSize = 500;
  try {
    return call();
  } finally {
    exportPageSize = 0;
  }
}

function qs(params: Query): string {
  const search = new URLSearchParams();
  if (exportPageSize && params.page !== undefined) search.set('size', String(exportPageSize));
  Object.keys(params).forEach((key) => {
    const value = params[key];
    if (value === undefined || value === '') return;
    search.set(key, String(value));
  });
  const text = search.toString();
  return text ? '?' + text : '';
}

// ----------------------------------------------------------------- tổng quan

export const fetchOverview = (days = 30): Promise<AdminOverview> => get<AdminOverview>('/admin/overview?days=' + days);

export const fetchReport = (from: number, to: number): Promise<ReportResponse> =>
  get<ReportResponse>('/admin/reports' + qs({ from, to }));

// ---------------------------------------------------------------- sản phẩm

/** status: '' = tất cả, 'active' = đang hiển thị, 'hidden' = đã ẩn. */
export const fetchAdminProducts = (page = 1, q = '', status = ''): Promise<AdminProductsResponse> =>
  get<AdminProductsResponse>('/admin/products' + qs({ page, q, status }));

export interface ProductPayload {
  name: string;
  categorySlug: string;
  brand: string;
  price: number;
  priceOld: number;
  flashPrice?: number;
  stock: number;
  badge: string;
  thumb: string;
  short: string;
  description: string;
  /** true = hiển thị trên cửa hàng. */
  active?: boolean;
  weightKg?: number | null;
}

export const createProduct = (body: ProductPayload): Promise<{ ok: boolean; id: string }> =>
  post<{ ok: boolean; id: string }>('/admin/products', body);

export const updateProduct = (id: string, body: ProductPayload): Promise<{ ok: boolean }> =>
  patch<{ ok: boolean }>('/admin/products/' + encodeURIComponent(id), body);

export const archiveProduct = (id: string): Promise<{ ok: boolean }> =>
  del<{ ok: boolean }>('/admin/products/' + encodeURIComponent(id));

export const restoreProduct = (id: string): Promise<{ ok: boolean }> =>
  api<{ ok: boolean }>('/admin/products/' + encodeURIComponent(id) + '?restore=1', { method: 'PATCH', body: {} });

/** Xoá vĩnh viễn một sản phẩm (khác với ẩn: dòng dữ liệu bị xoá khỏi catalogue). */
export const deleteProduct = (id: string): Promise<{ ok: boolean; deleted: string }> =>
  del<{ ok: boolean; deleted: string }>('/admin/products/' + encodeURIComponent(id) + '?hard=1');

export interface UploadResult {
  ok: boolean;
  key: string;
  url: string;
}

/** Tải ảnh từ máy lên kho công khai; trả về URL nội bộ dùng được ngay cho products.thumb. */
export async function uploadImage(file: File): Promise<UploadResult> {
  // Không đặt Content-Type: trình duyệt tự thêm boundary của multipart.
  const form = new FormData();
  form.append('file', file);

  let response: Response;
  try {
    response = await authFetch('/admin/upload', { method: 'POST', body: form });
  } catch (_) {
    throw new ApiError('Không tải được ảnh lên. Vui lòng kiểm tra mạng.');
  }

  let data: any = null;
  try {
    data = await response.json();
  } catch (_) {
    data = null;
  }

  if (!response.ok) throw new ApiError((data && data.error) || 'Tải ảnh thất bại', response.status);
  return data as UploadResult;
}

// ----------------------------------------------------------------- tồn kho

export const fetchInventory = (page = 1, q = ''): Promise<AdminInventoryResponse> =>
  get<AdminInventoryResponse>('/admin/inventory' + qs({ page, q }));

export const fetchMovements = (page = 1): Promise<AdminMovementsResponse> =>
  get<AdminMovementsResponse>('/admin/inventory/movements' + qs({ page }));

export const adjustStock = (body: {
  productId: string;
  kind: 'import' | 'export' | 'adjust';
  qty: number;
  note?: string;
}): Promise<{ ok: boolean; stock: number; delta: number }> =>
  post<{ ok: boolean; stock: number; delta: number }>('/admin/inventory', body);

// --------------------------------------------------------------- đơn hàng

export const fetchAdminOrders = (page = 1, status = '', q = '', payment = '', type = '', invoice = '', refund = ''): Promise<AdminOrdersResponse> =>
  get<AdminOrdersResponse>('/admin/orders' + qs({ page, status, q, payment, type, invoice, refund }));

export const fetchOrderRefund = (code: string) =>
  get<{ refund: import('../types/admin.ts').AdminRefund }>('/admin/orders/' + encodeURIComponent(code) + '/refund');
export const decideOrderRefund = (code: string, action: 'approve' | 'reject', note = '') =>
  post<{ refund: import('../types/admin.ts').AdminRefund }>('/admin/orders/' + encodeURIComponent(code) + '/refund/' + action, { note });

export const setOrderInvoice = (code: string, body: { status: 'issued' | 'requested'; invoiceNo: string; lookupUrl: string }) =>
  patch<{ invoice: import('../types/index.ts').OrderInvoice }>('/admin/orders/' + encodeURIComponent(code) + '/invoice', body);

export const fetchInvoiceSettings = () => get<{ invoice: import('../types/index.ts').InvoiceConfig }>('/admin/invoice-settings');
export const saveInvoiceSettings = (config: import('../types/index.ts').InvoiceConfig) =>
  put<{ ok: boolean; invoice: import('../types/index.ts').InvoiceConfig }>('/admin/invoice-settings', config);

export const setOrderPayment = (code: string, status: string, ref = ''): Promise<{ ok: boolean; paymentStatus: string }> =>
  patch<{ ok: boolean; paymentStatus: string }>('/admin/orders/' + encodeURIComponent(code) + '/payment', { status, ref });

// -------------------------------------------------------------- nhân viên & nhật ký

export const fetchStaff = (q = ''): Promise<StaffResponse> => get<StaffResponse>('/admin/staff' + qs({ q }));

export const createStaff = (payload: { email: string; name: string; phone: string; roles: string[] }) =>
  post<{ staff: StaffMember; password?: string; promoted?: boolean }>('/admin/staff', payload);

export const updateStaff = (id: string, payload: Partial<{ roles: string[]; status: string; name: string; phone: string }>) =>
  patch<{ staff: StaffMember; removed: boolean }>('/admin/staff/' + encodeURIComponent(id), payload);

export const revokeStaffSessions = (id: string) =>
  post<{ ok: boolean; revoked: number }>('/admin/staff/' + encodeURIComponent(id) + '/revoke-sessions', {});

export const revokeCustomerSessions = (id: string) =>
  post<{ ok: boolean; revoked: number }>('/admin/users/' + encodeURIComponent(id) + '/revoke-sessions', {});

export const fetchRoles = (): Promise<RolesResponse> => get<RolesResponse>('/admin/roles');

export const createRole = (payload: { label: string; description: string; permissions: Record<string, 'r' | 'w'> }) =>
  post<{ ok: boolean; key: string }>('/admin/roles', payload);

export const updateRole = (key: string, payload: { label?: string; description?: string; permissions?: Record<string, 'r' | 'w'> }) =>
  put<{ ok: boolean }>('/admin/roles/' + encodeURIComponent(key), payload);

export const deleteRole = (key: string) => del<{ ok: boolean }>('/admin/roles/' + encodeURIComponent(key));

export const resetStaffPassword = (id: string) =>
  post<{ ok: boolean; password: string }>('/admin/staff/' + encodeURIComponent(id) + '/reset-password', {});

export const fetchAudit = (params: { page?: number; q?: string; module?: string; actor?: string; denied?: string; from?: number; to?: number }) =>
  get<AuditResponse>('/admin/audit' + qs(params as Query));

export const setOrderStatus = (code: string, status: string): Promise<{ ok: boolean; status: string; issued: number }> =>
  patch<{ ok: boolean; status: string; issued: number }>('/admin/orders/' + encodeURIComponent(code), { status });

// -------------------------------------------------------------- khách hàng

export const fetchCustomers = (page = 1, q = '', type = '', status = ''): Promise<AdminCustomersResponse> =>
  get<AdminCustomersResponse>('/admin/customers' + qs({ page, q, type, status }));

export const fetchCustomer = (id: string): Promise<AdminCustomerDetail> =>
  get<AdminCustomerDetail>('/admin/customers/' + encodeURIComponent(id));

export const updateCustomer = (
  id: string,
  payload: Partial<{ name: string; phone: string; customerType: string; companyName: string; taxCode: string; adminNote: string; status: string }>,
) => patch<AdminCustomerDetail & { revokedSessions: number }>('/admin/customers/' + encodeURIComponent(id), payload);

// ------------------------------------------------------------- vận chuyển

export const fetchShipments = (page = 1, status = ''): Promise<ShipmentsResponse> =>
  get<ShipmentsResponse>('/admin/shipments' + qs({ page, status }));

export const fetchPendingShipments = (): Promise<PendingShipmentsResponse> =>
  get<PendingShipmentsResponse>('/admin/shipments/pending');

export interface ShipmentPayload {
  orderCode: string;
  carrier: string;
  trackingCode: string;
  status: string;
  fee: number;
  province: string;
  note: string;
}

export const saveShipment = (body: ShipmentPayload): Promise<{ ok: boolean; orderCode: string; status: string }> =>
  post<{ ok: boolean; orderCode: string; status: string }>('/admin/shipments', body);

export const updateShipment = (id: string, body: Partial<Shipment>): Promise<{ ok: boolean; status: string }> =>
  patch<{ ok: boolean; status: string }>('/admin/shipments/' + encodeURIComponent(id), body);

// --------------------------------------------------------------- marketing

export const fetchCampaigns = (page = 1, status = ''): Promise<CampaignsResponse> =>
  get<CampaignsResponse>('/admin/campaigns' + qs({ page, status }));

export interface CampaignPayload {
  name: string;
  channel: string;
  status: string;
  budget: number;
  spent: number;
  orders: number;
  revenue: number;
  note: string;
}

export const createCampaign = (body: CampaignPayload): Promise<{ ok: boolean; id: string }> =>
  post<{ ok: boolean; id: string }>('/admin/campaigns', body);

export const updateCampaign = (id: string, body: Partial<CampaignPayload>): Promise<{ ok: boolean }> =>
  patch<{ ok: boolean }>('/admin/campaigns/' + encodeURIComponent(id), body);

export const fetchVouchers = (): Promise<VouchersResponse> => get<VouchersResponse>('/admin/vouchers');

export const setVoucherActive = (code: string, active: boolean): Promise<{ ok: boolean; active: boolean }> =>
  patch<{ ok: boolean; active: boolean }>('/admin/vouchers/' + encodeURIComponent(code), { active });

export const createVoucher = (body: VoucherPayload): Promise<{ ok: boolean; code: string }> =>
  post<{ ok: boolean; code: string }>('/admin/vouchers', body);

export const saveVoucher = (code: string, body: VoucherPayload): Promise<{ ok: boolean }> =>
  put<{ ok: boolean }>('/admin/vouchers/' + encodeURIComponent(code), body);

export interface ImportPreviewRow {
  row: number;
  action: 'create' | 'update' | 'same' | 'skip' | 'error';
  id?: string;
  name: string;
  errors: string[];
  changes: string[];
}
export interface ImportResponse {
  dryRun?: boolean;
  ok?: boolean;
  summary: { total: number; create: number; update: number; same: number; error: number };
  rows: ImportPreviewRow[];
}

/** Nhập sản phẩm: dryRun = true chỉ xem trước, false = ghi các dòng hợp lệ. */
export const importProducts = (rows: Record<string, string>[], dryRun: boolean): Promise<ImportResponse> =>
  post<ImportResponse>('/admin/products/import', { rows, dryRun });

export const deleteVoucher = (code: string): Promise<{ ok: boolean }> =>
  del<{ ok: boolean }>('/admin/vouchers/' + encodeURIComponent(code));

// ---------------------------------------------------------------- nội dung

export const fetchContent = (type = ''): Promise<ContentResponse> =>
  get<ContentResponse>('/admin/content' + qs({ type }));

export const updateContent = (
  id: string,
  body: Partial<Pick<ContentEntry, 'title' | 'status' | 'summary' | 'body'>>,
): Promise<{ ok: boolean }> => patch<{ ok: boolean }>('/admin/content/' + encodeURIComponent(id), body);

// ---------------------------------------------------- chương trình bảo hiểm

export const fetchPrograms = (): Promise<ProgramsResponse> => get<ProgramsResponse>('/admin/programs');

export interface ProgramPayload {
  name: string;
  code?: string;
  partner: string;
  status: string;
  quotaTotal: number;
  budgetTotal: number;
  premiumFee: number;
  benefitAmount: number;
  durationDays: number;
  minBags: number;
  minBagKg?: number;
  minOrderKg?: number;
  benefits?: ProgramBenefit[];
  endsAt?: number;
  terms: string;
}

export const createProgram = (body: ProgramPayload): Promise<{ ok: boolean; id: string }> =>
  post<{ ok: boolean; id: string }>('/admin/programs', body);

export const updateProgram = (id: string, body: Partial<ProgramPayload>): Promise<{ ok: boolean; status: string }> =>
  patch<{ ok: boolean; status: string }>('/admin/programs/' + encodeURIComponent(id), body);

export const issuePolicies = (id: string): Promise<IssueResult> =>
  post<IssueResult>('/admin/programs/' + encodeURIComponent(id) + '/issue', {});

// ------------------------------------------------------------- suất / QR

export const fetchPolicies = (
  params: { page?: number; status?: string; premium?: string; program?: string; q?: string; info?: string; source?: string; insurer?: string } = {},
): Promise<PoliciesResponse> =>
  get<PoliciesResponse>('/admin/policies' + qs({
    page: params.page || 1,
    status: params.status,
    premium: params.premium,
    program: params.program,
    q: params.q,
    info: params.info,
    source: params.source,
    insurer: params.insurer,
  }));

/** Dữ liệu điền Giấy chứng nhận Bảo Minh (Word) của một suất — có số CCCD đầy đủ. */
export const fetchPolicyCertificate = (code: string): Promise<{ certificate: BmCertificateData & { status: string } }> =>
  get<{ certificate: BmCertificateData & { status: string } }>('/admin/policies/' + encodeURIComponent(code) + '/certificate');

/** Duyệt / từ chối suất bảo hiểm kích hoạt từ QR bao bì. */
export const reviewPolicy = (code: string, action: 'approve' | 'reject', note: string): Promise<{ ok: boolean; status: string }> =>
  post<{ ok: boolean; status: string }>('/admin/policies/' + encodeURIComponent(code) + '/review', { action, note });

/** Ảnh mua hàng của suất bao bì → object URL để hiện trong thẻ <img> (API cần token nên không dùng src trực tiếp). */
export async function fetchPolicyProof(code: string, second = false): Promise<string> {
  const response = await authFetch('/admin/policies/' + encodeURIComponent(code) + '/proof' + (second ? '?n=2' : ''));
  if (!response.ok) throw new ApiError('Không tải được ảnh', response.status);
  return URL.createObjectURL(await response.blob());
}

/** Tải file CSV (mở bằng Excel) danh sách người đăng ký bảo hiểm theo bộ lọc. */
export async function downloadPoliciesCsv(params: { status?: string; q?: string; info?: string; source?: string; insurer?: string }): Promise<void> {
  const response = await authFetch('/admin/policies/export' + qs({ status: params.status, q: params.q, info: params.info, source: params.source, insurer: params.insurer }));
  if (!response.ok) {
    let message = 'Không xuất được danh sách';
    try { message = ((await response.json()) as any).error || message; } catch (_) { /* ignore */ }
    throw new ApiError(message, response.status);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'nguoi-dang-ky-bao-hiem-' + new Date().toISOString().slice(0, 10) + '.csv';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export const fetchPolicy = (code: string): Promise<{ policy: InsurancePolicy }> =>
  get<{ policy: InsurancePolicy }>('/admin/policies/' + encodeURIComponent(code));

export const updatePolicy = (
  code: string,
  body: Partial<{
    status: string;
    premiumStatus: string;
    beneficiaryName: string;
    beneficiaryId: string;
    beneficiaryDob: string;
    agentCode: string;
    customerName: string;
    customerPhone: string;
    insured: { relation: string; name: string; dob: string; idNumber: string; gender: string; phone: string; email: string };
  }>,
): Promise<{ ok: boolean; status: string; premiumStatus: string }> =>
  patch<{ ok: boolean; status: string; premiumStatus: string }>('/admin/policies/' + encodeURIComponent(code), body);

export const regeneratePolicyQr = (code: string): Promise<{ ok: boolean; token: string }> =>
  post<{ ok: boolean; token: string }>('/admin/policies/' + encodeURIComponent(code) + '/qr', {});

// ------------------------------------------------------------ phí bảo hiểm

export const fetchPremiums = (page = 1, status = ''): Promise<PremiumsResponse> =>
  get<PremiumsResponse>('/admin/premiums' + qs({ page, status }));

export const payPremiums = (codes: string[] = []): Promise<{ ok: boolean; updated: number }> =>
  post<{ ok: boolean; updated: number }>('/admin/premiums/pay', { codes });

// ------------------------------------------------------------------ đại lý

export const fetchAgents = (page = 1, q = ''): Promise<AgentsResponse> =>
  get<AgentsResponse>('/admin/agents' + qs({ page, q }));

export interface AgentPayload {
  name: string;
  code?: string;
  type: string;
  phone: string;
  email: string;
  region: string;
  tier: string;
  commissionRate: number;
  creditLimit: number;
  status: string;
  note: string;
  isPublic?: boolean;
  slug?: string;
  address?: string;
  province?: string;
  district?: string;
  hours?: string;
  intro?: string;
  logo?: string;
  photo?: string;
  zalo?: string;
  mapUrl?: string;
  publicOrder?: number;
}

export const createAgent = (body: AgentPayload): Promise<{ ok: boolean; id: string; code: string }> =>
  post<{ ok: boolean; id: string; code: string }>('/admin/agents', body);

export const updateAgent = (id: string, body: Partial<AgentPayload>): Promise<{ ok: boolean }> =>
  patch<{ ok: boolean }>('/admin/agents/' + encodeURIComponent(id), body);

// --------------------------------------------------------------- đối soát

export const fetchReconciliations = (page = 1, status = ''): Promise<ReconciliationsResponse> =>
  get<ReconciliationsResponse>('/admin/reconciliations' + qs({ page, status }));

export const createReconciliation = (body: {
  channel: string;
  from: number;
  to: number;
  partnerAmount: number;
  note: string;
}): Promise<{ ok: boolean; id: string; systemAmount: number; partnerAmount: number; variance: number; policies: number }> =>
  post<{ ok: boolean; id: string; systemAmount: number; partnerAmount: number; variance: number; policies: number }>(
    '/admin/reconciliations',
    body,
  );

export const updateReconciliation = (id: string, body: { status?: string; note?: string }): Promise<{ ok: boolean; status: string }> =>
  patch<{ ok: boolean; status: string }>('/admin/reconciliations/' + encodeURIComponent(id), body);

// ------------------------------------------------- công khai (trang kích hoạt)

export const lookupPolicy = (params: { code?: string; token?: string }): Promise<PublicPolicyResponse> =>
  get<PublicPolicyResponse>('/insurance/lookup' + qs({ code: params.code, token: params.token }));

export const activatePolicy = (body: {
  code?: string;
  token?: string;
  name: string;
  idNumber?: string;
  phone?: string;
}): Promise<ActivateResponse> => post<ActivateResponse>('/insurance/activate', body);

// ---- Đăng ký bảo hiểm theo Bản yêu cầu (mua tại cửa hàng/đại lý, quét QR trên bao bì) — cần đăng nhập.

export interface ScannedIdFields { idNumber: string; name: string; dob: string; gender: '' | 'Nam' | 'Nữ'; address: string }

/** Ảnh CCCD / VNeID (data URL đã nén) → thông tin đọc được (khi trình duyệt không đọc được mã QR). */
export const scanIdImage = (image: string) => post<{ fields: ScannedIdFields }>('/insurance/scan/id', { image });

/** Ảnh số seri trên bao bì → seri + đã được dùng chưa. */
export const scanSerialImage = (image: string) => post<{ serial: string; used: boolean }>('/insurance/scan/serial', { image });

/** Mã máy khách tự quét được (mã vạch / QR) → chuẩn hoá + đã dùng chưa (không cần AI). */
export const checkSerialCode = (serial: string) => post<{ serial: string; used: boolean }>('/insurance/serial/check', { serial });

export interface ApplyOtpResponse { otpId: string; channel?: 'sms' | 'email'; to?: string; phone: string; expiresIn: number; devCode?: string }

/** Mã OTP đăng ký bảo hiểm gửi qua SMS hay email (admin chọn). */
export const fetchApplyChannel = (): Promise<{ channel: 'sms' | 'email' }> => get<{ channel: 'sms' | 'email' }>('/insurance/apply/channel');

/** Gửi mã OTP về số điện thoại Bên mua bảo hiểm (sau khi khách xem trước và đồng ý). */
// policyCode: đăng ký cho suất của đơn hàng web (không cần ảnh seri); không có → suất theo seri bao bì.
export const requestApplyOtp = (body: { application: unknown; serialPhoto?: string; serialPhoto2?: string; policyCode?: string }) =>
  post<ApplyOtpResponse>('/insurance/apply/otp', body);

/** Xác nhận OTP → tạo suất có hiệu lực ngay (seri) hoặc ghi vào suất của đơn hàng (policyCode). */
export const confirmApply = (body: { otpId: string; code: string; application: unknown; serialPhoto?: string; serialPhoto2?: string; policyCode?: string }) =>
  post<{ ok: boolean; policy: MyPolicy & { orderCode?: string } }>('/insurance/apply/confirm', body);

/** Suất theo đơn hàng sắp đăng ký (trang /kich-hoat?suat=…). */
export interface OrderSlot { code: string; seq: number; orderCode: string; status: string; orderConfirmed?: boolean; registerBy?: number }
export const fetchOrderSlot = (code: string) =>
  get<{ slot: OrderSlot; program: PublicProgram | null; account: { name: string; phone: string } }>(
    '/insurance/policies/' + encodeURIComponent(code) + '/slot');

export const fetchMyPolicies = (): Promise<MyPoliciesResponse> => get<MyPoliciesResponse>('/insurance/mine');

export type { AdminProduct, AdminVoucher, Agent, Campaign, InsuranceProgram, InsurancePolicy, Reconciliation, Shipment };

// -------------------------------------------------------------- banner trang chủ

export const fetchBanners = (): Promise<{ banners: AdminBanner[] }> => get<{ banners: AdminBanner[] }>('/admin/banners');

export const createBanner = (body: BannerPayload) => post<{ banner: AdminBanner }>('/admin/banners', body);

export const updateBanner = (id: string, body: Partial<BannerPayload>) =>
  patch<{ banner: AdminBanner }>('/admin/banners/' + encodeURIComponent(id), body);

export const deleteBanner = (id: string) => del<{ ok: boolean }>('/admin/banners/' + encodeURIComponent(id));

export const reorderBanners = (ids: string[]) => post<{ ok: boolean }>('/admin/banners/reorder', { ids });

// ------------------------------------------------------------------ bài viết (Tin tức)
export const fetchAdminPosts = (page = 1, status = '', q = '', category = ''): Promise<AdminPostsResponse> =>
  get<AdminPostsResponse>('/admin/posts' + qs({ page, status, q, category }));
export const fetchAdminPost = (id: string): Promise<{ post: AdminPost }> => get<{ post: AdminPost }>('/admin/posts/' + encodeURIComponent(id));
export const createPost = (body: PostPayload): Promise<{ ok: boolean; post: AdminPost }> => post('/admin/posts', body);
export const updatePost = (id: string, body: PostPayload): Promise<{ ok: boolean; post: AdminPost }> =>
  put('/admin/posts/' + encodeURIComponent(id), body);
export const deletePost = (id: string): Promise<{ ok: boolean }> => del('/admin/posts/' + encodeURIComponent(id));
export const fetchAdminPostCategories = (): Promise<{ categories: AdminPostCategory[] }> => get('/admin/post-categories');
export const createPostCategory = (body: { name: string; slug?: string; description?: string; sortOrder?: number }) =>
  post<{ ok: boolean; slug: string }>('/admin/post-categories', body);
export const updatePostCategory = (slug: string, body: { name: string; description?: string; sortOrder?: number }) =>
  put<{ ok: boolean }>('/admin/post-categories/' + encodeURIComponent(slug), body);
export const deletePostCategory = (slug: string) => del<{ ok: boolean }>('/admin/post-categories/' + encodeURIComponent(slug));

// ---------------------------------------------------------------- Flash Sale
export interface FlashSaleItem {
  id?: string;
  productId: string;
  productName: string;
  productThumb: string;
  productPrice: number;
  productStock: number;
  productActive: boolean;
  flashPrice: number;
  quota: number;
  sold: number;
  perOrderLimit: number;
}
export type FlashSaleStatus = 'running' | 'scheduled' | 'paused' | 'ended' | 'sold-out';
export interface FlashSale {
  id: string;
  name: string;
  note: string;
  startsAt: number;
  endsAt: number;
  state: 'active' | 'paused' | 'ended';
  status: FlashSaleStatus;
  quota: number;
  sold: number;
  revenue: number;
  items: FlashSaleItem[];
}
export interface FlashSalePayload {
  name: string;
  note: string;
  startsAt: number;
  endsAt: number;
  items: { productId: string; flashPrice: number; quota: number; perOrderLimit: number }[];
}
export interface FlashSalesResponse {
  sales: FlashSale[];
  counts: Record<string, number>;
  serverTime: number;
}

export const fetchFlashSales = (): Promise<FlashSalesResponse> => get<FlashSalesResponse>('/admin/flash-sales');

export const createFlashSale = (body: FlashSalePayload): Promise<{ ok: boolean; sale: FlashSale }> =>
  post<{ ok: boolean; sale: FlashSale }>('/admin/flash-sales', body);

export const saveFlashSale = (id: string, body: FlashSalePayload): Promise<{ ok: boolean; sale: FlashSale }> =>
  put<{ ok: boolean; sale: FlashSale }>('/admin/flash-sales/' + encodeURIComponent(id), body);

export const setFlashSaleStatus = (id: string, action: 'pause' | 'resume' | 'end'): Promise<{ ok: boolean; sale: FlashSale }> =>
  post<{ ok: boolean; sale: FlashSale }>('/admin/flash-sales/' + encodeURIComponent(id) + '/status', { action });

export const deleteFlashSale = (id: string): Promise<{ ok: boolean }> =>
  del<{ ok: boolean }>('/admin/flash-sales/' + encodeURIComponent(id));

// ---- Thông báo khu quản trị (server/routes/admin/notifications.js) ----
export interface AdminNotification {
  id: string;
  type: string;
  module: string;
  title: string;
  body: string;
  link: string;
  createdAt: number;
}
export interface AdminNotificationsResponse {
  items: AdminNotification[];
  unread: number;
  seenAt: number;
  now: number;
}
export const fetchNotifications = (after = 0): Promise<AdminNotificationsResponse> =>
  get<AdminNotificationsResponse>('/admin/notifications' + (after > 0 ? '?after=' + after : ''));
export const markNotificationsSeen = (): Promise<{ ok: boolean; seenAt: number }> =>
  post<{ ok: boolean; seenAt: number }>('/admin/notifications/seen', {});

// Cài đặt phí giao hàng khách lẻ (server tính phí từ cấu hình này khi tạo đơn).
export interface ShippingOptionConfig {
  enabled: boolean;
  label: string;
  desc: string;
  fee: number;
}
export interface ShippingConfig {
  freeThreshold: number;
  standard: ShippingOptionConfig;
  express: ShippingOptionConfig;
}
export interface ShippingSettingsResponse {
  shipping: ShippingConfig;
  updatedAt: number | null;
  updatedBy: string | null;
}

export const fetchShippingSettings = (): Promise<ShippingSettingsResponse> =>
  get<ShippingSettingsResponse>('/admin/shipping-settings');

export const saveShippingSettings = (shipping: ShippingConfig): Promise<{ ok: boolean; shipping: ShippingConfig }> =>
  put<{ ok: boolean; shipping: ShippingConfig }>('/admin/shipping-settings', shipping);

// ---------------------------------------------------------------- Tích hợp API (AI đọc ảnh)

export type AiProvider = 'nexrall' | 'anthropic' | 'off';

export interface AiKeyInfo { set: boolean; masked: string; broken: boolean }

export interface AiSettingsView {
  provider: AiProvider | '';
  idModel: string;
  serialModel: string;
  nexrall: { baseUrl: string; key: AiKeyInfo };
  anthropic: { key: AiKeyInfo };
  env: { nexrall: boolean; anthropic: boolean };
  defaults: { nexrall: string; anthropic: string };
  active: { provider: AiProvider; idModel: string; serialModel: string; source: 'admin' | 'env' | 'none' };
  updatedAt: number;
  updatedBy: string;
}

/** Cấu hình gửi lên: newApiKey rỗng = giữ khoá đã lưu; clearKey = xoá khoá. */
export interface AiSettingsInput {
  provider: AiProvider;
  idModel: string;
  serialModel: string;
  nexrall: { baseUrl: string; newApiKey?: string; clearKey?: boolean };
  anthropic: { newApiKey?: string; clearKey?: boolean };
}

export interface AiModelRow {
  id: string; name: string; provider: string; mode: string; priceLabel: string; vision: boolean | null;
}

export interface AiModelsResponse {
  ok: boolean;
  error?: string;
  provider?: AiProvider;
  account?: { balanceUsd: number | null; monthSpendUsd: number | null; name: string };
  models?: AiModelRow[];
  modelsError?: string;
  note?: string;
}

export interface AiTestMeta { provider?: string; model?: string; chargeUsd?: number | null; latencyMs?: number; raw?: string }

export interface AiTestResponse {
  ok: boolean;
  kind: 'id' | 'serial';
  result?: any;
  error?: string;
  code?: string;
  meta?: AiTestMeta;
}

export interface SmsSettingsView {
  apiKey: { set: boolean; masked: string; broken: boolean };
  secretKey: { set: boolean; masked: string; broken: boolean };
  brandname: string;
  template: string;
  sandbox: boolean;
  env: boolean;
  defaults: { template: string; baotrixemay: string };
  active: { mode: 'live' | 'sandbox' | 'dev' | 'off'; brandname: string; source: 'admin' | 'env' | 'none' };
  updatedAt: number;
  updatedBy: string;
}

export interface SmsSettingsInput {
  newApiKey?: string;
  newSecretKey?: string;
  clearKeys?: boolean;
  brandname: string;
  template: string;
  sandbox: boolean;
}

export interface MailSettingsView {
  user: string;
  appPassword: { set: boolean; masked: string; broken: boolean };
  fromName: string;
  env: boolean;
  defaults: { fromName: string };
  active: { ready: boolean; user: string; source: string };
  updatedAt: number;
  updatedBy: string;
}
export interface MailSettingsInput { user: string; newAppPassword?: string; clearPassword?: boolean; fromName: string }
export type OtpChannel = 'sms' | 'email';
export interface IntegrationsView { ai: AiSettingsView; sms: SmsSettingsView; mail: MailSettingsView; otp: { channel: OtpChannel } }

export const saveMailSettings = (mail: MailSettingsInput, otp?: { channel: OtpChannel }): Promise<{ ok: boolean } & IntegrationsView> =>
  put<{ ok: boolean } & IntegrationsView>('/admin/integrations', otp ? { mail, otp } : { mail });

export const saveOtpChannel = (channel: OtpChannel): Promise<{ ok: boolean } & IntegrationsView> =>
  put<{ ok: boolean } & IntegrationsView>('/admin/integrations', { otp: { channel } });

export const testMail = (to: string, mail?: MailSettingsInput): Promise<{ ok: boolean; code: string; error: string }> =>
  post<{ ok: boolean; code: string; error: string }>('/admin/integrations/mail/test', mail ? { to, mail } : { to });

export const fetchAiSettings = (): Promise<IntegrationsView> => get<IntegrationsView>('/admin/integrations');

export const saveAiSettings = (ai: AiSettingsInput): Promise<{ ok: boolean } & IntegrationsView> =>
  put<{ ok: boolean } & IntegrationsView>('/admin/integrations', { ai });

export const saveSmsSettings = (sms: SmsSettingsInput): Promise<{ ok: boolean } & IntegrationsView> =>
  put<{ ok: boolean } & IntegrationsView>('/admin/integrations', { sms });

export interface SmsCheckResponse { ok: boolean; error?: string; balance?: number; brandnames?: { name: string; type: number }[] }

export const checkSms = (sms?: SmsSettingsInput): Promise<SmsCheckResponse> =>
  post<SmsCheckResponse>('/admin/integrations/sms/check', sms ? { sms } : {});

export type SmsTestResponse = { ok: boolean; mode: string; code: string; smsId?: string; content: string; error: string };
export const testSms = (phone: string, sms?: SmsSettingsInput): Promise<SmsTestResponse> =>
  post<SmsTestResponse>('/admin/integrations/sms/test', sms ? { phone, sms } : { phone });

export type SmsDeliveryStatus = { state: 'pending' | 'delivered' | 'failed'; network: string; price: number };
export const smsDeliveryStatus = (smsId: string, sms?: SmsSettingsInput): Promise<SmsDeliveryStatus> =>
  post<SmsDeliveryStatus>('/admin/integrations/sms/status', sms ? { smsId, sms } : { smsId });

export const checkAiModels = (ai?: AiSettingsInput): Promise<AiModelsResponse> =>
  post<AiModelsResponse>('/admin/integrations/ai/models', ai ? { ai } : {});

export const testAiRead = (kind: 'id' | 'serial', image: string, ai?: AiSettingsInput): Promise<AiTestResponse> =>
  post<AiTestResponse>('/admin/integrations/ai/test', ai ? { kind, image, ai } : { kind, image });
