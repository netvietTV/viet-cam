// Tài khoản khách (GĐ2): hồ sơ, sổ địa chỉ, đổi mật khẩu — server/routes/account.js.

import { api, get, post, put } from '../lib/api.ts';

export type CustomerType = 'individual' | 'business';

export interface CustomerProfile {
  id: string;
  email: string;
  name: string;
  phone: string;
  customerType: CustomerType;
  companyName: string;
  taxCode: string;
  /** Loại khách hiển thị: cá nhân / doanh nghiệp, hoặc sỉ / đại lý / NPP khi đã được duyệt. */
  type: string;
  typeLabel: string;
  status: 'active' | 'locked';
  createdAt: number;
}

export interface Address {
  id: string;
  label: string;
  recipient: string;
  phone: string;
  province: string;
  district: string;
  ward: string;
  detail: string;
  isDefault: boolean;
  fullText: string;
  updatedAt: number;
}

export type AddressInput = Omit<Address, 'id' | 'fullText' | 'updatedAt'>;

export interface ProfileResponse {
  profile: CustomerProfile;
  addresses: Address[];
  stats: { orders: number; spend: number; lastOrder: number | null };
}

export interface ProfileInput {
  name: string;
  phone: string;
  customerType: CustomerType;
  companyName: string;
  taxCode: string;
}

export const fetchProfile = (): Promise<ProfileResponse> => get<ProfileResponse>('/account/profile');
export const saveProfile = (body: ProfileInput): Promise<ProfileResponse> => put<ProfileResponse>('/account/profile', body);
export const changePassword = (currentPassword: string, newPassword: string) =>
  post<{ ok: boolean; revokedSessions: number }>('/account/password', { currentPassword, newPassword });

export const fetchAddresses = (): Promise<{ addresses: Address[] }> => get<{ addresses: Address[] }>('/account/addresses');
export const addAddress = (body: AddressInput) => post<{ addresses: Address[]; id: string }>('/account/addresses', body);
export const updateAddress = (id: string, body: AddressInput) =>
  put<{ addresses: Address[] }>('/account/addresses/' + encodeURIComponent(id), body);
export const deleteAddress = (id: string) =>
  api<{ addresses: Address[] }>('/account/addresses/' + encodeURIComponent(id), { method: 'DELETE' });
export const setDefaultAddress = (id: string) =>
  post<{ addresses: Address[] }>('/account/addresses/' + encodeURIComponent(id) + '/default', {});
