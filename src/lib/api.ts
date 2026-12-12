// Thin fetch wrapper for /api/* — attaches the app session token and normalises errors.
// The endpoint surface is unchanged from the pre-migration build.

import { STORAGE_KEYS } from '../constants/index.ts';

export class ApiError extends Error {
  status?: number;
  missingSecret?: string;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
}

export function getToken(): string {
  try {
    return localStorage.getItem(STORAGE_KEYS.token) || '';
  } catch (_) {
    return '';
  }
}

export function setToken(token: string): void {
  try {
    if (token) localStorage.setItem(STORAGE_KEYS.token, token);
    else localStorage.removeItem(STORAGE_KEYS.token);
  } catch (_) {
    /* private mode — session just won't persist */
  }
}

export async function api<T = any>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = 'Bearer ' + token;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch('/api' + path, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (_) {
    throw new ApiError('Không kết nối được tới Việt Cam. Vui lòng kiểm tra mạng.');
  }

  let data: any = null;
  try {
    data = await response.json();
  } catch (_) {
    data = null;
  }

  if (!response.ok) {
    const error = new ApiError((data && data.error) || 'Có lỗi xảy ra, vui lòng thử lại', response.status);
    if (data && data.missingSecret) error.missingSecret = data.missingSecret;
    // Only drop the session when the 401 actually applies to the token we are holding now.
    // Requests overlap (a page render fires several in parallel, and a request issued just
    // before login/logout can answer after it); clearing unconditionally let one straggler
    // 401 wipe a token that had just been issued — which made later calls silently anonymous.
    if (response.status === 401 && (!token || getToken() === token)) setToken('');
    throw error;
  }

  return data as T;
}

export const get = <T = any>(path: string) => api<T>(path);
export const post = <T = any>(path: string, body: unknown) => api<T>(path, { method: 'POST', body });
export const patch = <T = any>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body });
export const del = <T = any>(path: string) => api<T>(path, { method: 'DELETE' });

export function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return 'Vui lòng thử lại.';
}
