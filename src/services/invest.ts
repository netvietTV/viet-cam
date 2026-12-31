// API website Việt Cam Đầu Tư: phần công khai (/api/invest) và phần quản trị (/api/admin/invest).
import { del, get, patch, post, put } from '../lib/api.ts';

export interface Pair { label: string; value: string }
export interface InvestProject {
  id: string; slug: string; title: string; category: string; phase: string; location: string; summary: string; body: string;
  cover: string; gallery: string[]; facts: Pair[]; milestones: Pair[]; progress: number | null; calling: boolean; offer: string;
  updatedAt: number; published?: boolean;
}
export interface InvestPartner { id: string; name: string; field: string; role: string; logo: string; link: string; published?: boolean }
export interface InvestLead {
  id: string; name: string; phone: string; email: string; company: string; investorType: string; projectId: string; projectTitle: string;
  message: string; status: string; note: string; createdAt: number; updatedBy: string;
}
export interface InvestDoc {
  id: string; title: string; kind: string; category: string; issuer: string; issuedOn: string; summary: string; pages: string[];
  partnerId: string; projectId: string; published?: boolean;
}
export interface InvestNews { id: string; slug: string; title: string; summary: string; body: string; cover: string; postedOn: string; published?: boolean }
export interface InvestSettings { headline?: string; intro?: string; about?: string; phone?: string; email?: string; workHours?: string; heroImage?: string }
export interface InvestSite { projects: InvestProject[]; partners: InvestPartner[]; docs: InvestDoc[]; news: InvestNews[]; settings: InvestSettings }
export interface InvestAdmin extends InvestSite { leads: InvestLead[] }

export const CATEGORY_LABELS: Record<string, string> = {
  industrial: 'Khu công nghiệp', factory: 'Nhà máy', agri: 'Nông nghiệp', realestate: 'Bất động sản', trade: 'Thương mại', other: 'Lĩnh vực khác',
};
export const PHASE_LABELS: Record<string, string> = {
  planning: 'Đang chuẩn bị', active: 'Đang triển khai', operating: 'Đang vận hành', done: 'Đã hoàn thành',
};
export const INVESTOR_LABELS: Record<string, string> = {
  personal: 'Cá nhân', company: 'Doanh nghiệp', fund: 'Quỹ đầu tư', bank: 'Ngân hàng', other: 'Khác',
};
export const DOC_GROUP_LABELS: Record<string, string> = {
  license: 'Giấy phép', partner: 'Xác nhận đối tác', quality: 'Kiểm nghiệm', project: 'Hồ sơ dự án', other: 'Khác',
};
export const LEAD_LABELS: Record<string, string> = { new: 'Mới', contacted: 'Đã liên hệ', meeting: 'Đang trao đổi', closed: 'Đã kết thúc' };

export const fetchInvestSite = () => get<InvestSite>('/invest');
export const sendInquiry = (body: object) => post<{ ok: boolean }>('/invest/inquiries', body);

export type InvestKind = 'projects' | 'partners' | 'docs' | 'news';
const ROOT = '/admin/invest';
export const fetchInvestAdmin = () => get<InvestAdmin>(ROOT);
export const saveInvest = (kind: InvestKind, id: string, body: object) =>
  (id ? put(ROOT + '/' + kind + '/' + id, body) : post(ROOT + '/' + kind, body)) as Promise<unknown>;
export const deleteInvest = (kind: InvestKind | 'leads', id: string) => del(ROOT + '/' + kind + '/' + id);
export const reorderInvest = (kind: InvestKind, ids: string[]) => post(ROOT + '/' + kind + '/reorder', { ids });
export const saveInvestSettings = (body: InvestSettings) => put(ROOT + '/settings', body);
export const updateLead = (id: string, body: { status: string; note: string }) => patch(ROOT + '/leads/' + id, body);
