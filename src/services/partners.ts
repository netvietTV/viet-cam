// Hồ sơ đăng ký đối tác (khách mua sỉ / đại lý / nhà phân phối) — server/routes/partners.js.

import { get, post } from '../lib/api.ts';

export type PartnerType = 'wholesale' | 'agent' | 'distributor';
export type ApplicationStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'revoked';

export interface PartnerApplication {
  id: string;
  code: string;
  requestedType: PartnerType;
  requestedTypeLabel: string;
  approvedType: PartnerType | null;
  approvedTypeLabel: string | null;
  legalName: string;
  storeName: string;
  representative: string;
  phone: string;
  email: string;
  businessAddress: string;
  province: string;
  taxCode: string;
  businessArea: string;
  demand: string;
  monthlyKg: number | null;
  note: string;
  status: ApplicationStatus;
  statusLabel: string;
  reviewNote: string;
  reviewedAt: number | null;
  createdAt: number;
}

export interface ApplicationInput {
  requestedType: PartnerType;
  legalName: string;
  storeName: string;
  representative: string;
  phone: string;
  email: string;
  businessAddress: string;
  province: string;
  taxCode: string;
  businessArea: string;
  demand: string;
  monthlyKg: string;
  note: string;
}

export interface MyApplications {
  applications: PartnerApplication[];
  partnerRoles: { key: PartnerType; label: string }[];
}

export const fetchMyApplications = () => get<MyApplications>('/partner-applications/mine');
export const submitApplication = (input: ApplicationInput) =>
  post<{ application: PartnerApplication }>('/partner-applications', input);
export const cancelApplication = (id: string) =>
  post<MyApplications>('/partner-applications/' + encodeURIComponent(id) + '/cancel', {});

export const PARTNER_OPTIONS: { key: PartnerType; label: string; hint: string }[] = [
  { key: 'wholesale', label: 'Khách mua sỉ', hint: 'Bếp ăn, nhà hàng, cửa hàng mua số lượng lớn để sử dụng hoặc bán lẻ' },
  { key: 'agent', label: 'Đại lý', hint: 'Điểm bán gạo Việt Cam tại địa phương, có thể được giới thiệu trên trang Đại lý' },
  { key: 'distributor', label: 'Nhà phân phối', hint: 'Phân phối gạo Việt Cam tới nhiều điểm bán trong khu vực' },
];
