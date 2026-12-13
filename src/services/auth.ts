// Auth API — endpoint paths unchanged from the previous build.

import { api, get, getAuthAudience, post } from '../lib/api.ts';
import type { AuthResponse, MeResponse } from '../types/index.ts';

export const fetchMe = (): Promise<MeResponse> => get<MeResponse>('/auth/me');

export const login = (email: string, password: string): Promise<AuthResponse> =>
  post<AuthResponse>('/auth/login', { email, password, audience: getAuthAudience() });

/** Thu hồi phiên trên server và xoá refresh cookie (cần header chống CSRF). */
export async function logout(token: string): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-VC-CSRF': '1' };
  if (token) headers.Authorization = 'Bearer ' + token;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify({ audience: getAuthAudience() }),
    });
  } catch (_) {
    /* mất mạng: phía trình duyệt vẫn đăng xuất; refresh cookie tự hết hạn */
  }
}

export interface SessionInfo {
  id: string;
  audience: 'shop' | 'admin';
  device: string;
  ip: string;
  createdAt: number;
  lastUsedAt: number;
  expiresAt: number;
  current: boolean;
}

export const fetchMySessions = (): Promise<{ sessions: SessionInfo[] }> => get('/auth/sessions');
export const revokeMySession = (id: string) => api<{ ok: boolean; current: boolean }>('/auth/sessions/' + encodeURIComponent(id), { method: 'DELETE' });
export const revokeOtherSessions = () => post<{ ok: boolean; revoked: number }>('/auth/sessions/revoke-others', {});

export interface SignupBody {
  name: string;
  email: string;
  phone: string;
  password: string;
}

export const signup = (body: SignupBody): Promise<AuthResponse> => post<AuthResponse>('/auth/signup', body);
