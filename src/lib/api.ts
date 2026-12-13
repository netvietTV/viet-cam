// Lớp gọi /api/* — gắn access token (JWT trong bộ nhớ), tự làm mới khi hết hạn, chuẩn hoá lỗi.

export class ApiError extends Error {
  status?: number;
  missingSecret?: string;
  /** Toàn bộ nội dung lỗi server trả về (vd { field, suggestion } khi trùng đường dẫn). */
  data?: any;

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

// ---------------------------------------------------------------- phiên đăng nhập (JWT)
//
// Access Token (JWT, sống ~15 phút) chỉ nằm trong BIẾN NÀY — không lưu localStorage/sessionStorage.
// Refresh Token nằm trong cookie HttpOnly do server đặt (JS không đọc được). Khi access token hết hạn
// (API trả 401) hoặc khi mở lại trang, gọi /api/auth/refresh để lấy token mới (server xoay vòng
// refresh token mỗi lần). Trang bán hàng ('shop') và /admin ('admin') là hai phiên tách biệt.

type Audience = 'shop' | 'admin';

let audience: Audience = 'shop';
let accessToken = '';
let refreshing: Promise<boolean> | null = null;
const lostListeners = new Set<() => void>();

// Bản trước lưu token trong localStorage — xoá đi (token cũ cũng không còn được server chấp nhận).
try {
  localStorage.removeItem('vietcam.token');
  localStorage.removeItem('vietcam.admin.token');
} catch (_) {
  /* private mode */
}

export function setAuthAudience(value: Audience): void {
  audience = value;
}

export function getAuthAudience(): Audience {
  return audience;
}

export function getToken(): string {
  return accessToken;
}

export function setToken(token: string): void {
  accessToken = token || '';
}

/** Đăng ký hàm được gọi khi phiên mất hẳn (refresh thất bại) — store cập nhật giao diện. */
export function onSessionLost(listener: () => void): () => void {
  lostListeners.add(listener);
  return () => {
    lostListeners.delete(listener);
  };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function callRefresh(): Promise<Response | null> {
  try {
    return await fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-VC-CSRF': '1' },
      body: JSON.stringify({ audience }),
    });
  } catch (_) {
    return null;
  }
}

/**
 * Lấy access token mới từ refresh cookie. Nhiều request cùng gặp 401 chỉ gọi refresh MỘT lần.
 * Trả true nếu có token mới.
 */
export function refreshAccessToken(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await callRefresh();
      if (!response) return false; // mất mạng: giữ nguyên trạng thái, không coi là hết phiên
      // 409 = tab khác vừa làm mới cùng lúc → cookie mới đã về, thử lại sau chốc lát.
      if (response.status === 409) {
        await wait(250 * (attempt + 1));
        continue;
      }
      if (!response.ok) {
        accessToken = '';
        return false;
      }
      try {
        const data = await response.json();
        accessToken = (data && data.accessToken) || '';
        return !!accessToken;
      } catch (_) {
        return false;
      }
    }
    return false;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

function notifyLost(): void {
  lostListeners.forEach((listener) => {
    try {
      listener();
    } catch (_) {
      /* ignore */
    }
  });
}

/**
 * fetch tới /api kèm access token; gặp 401 thì làm mới token một lần rồi gửi lại.
 * Dùng chung cho JSON (api) và upload file (multipart).
 */
export async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const send = () => {
    const headers = new Headers(init.headers || {});
    if (accessToken) headers.set('Authorization', 'Bearer ' + accessToken);
    return fetch('/api' + path, { ...init, headers, credentials: 'same-origin' });
  };
  let response = await send();
  const isAuthCall = path.startsWith('/auth/login') || path.startsWith('/auth/signup') || path.startsWith('/auth/refresh');
  if (response.status === 401 && !isAuthCall) {
    const hadToken = !!accessToken;
    const renewed = await refreshAccessToken();
    if (renewed) response = await send();
    else if (hadToken) notifyLost();
  }
  return response;
}

export async function api<T = any>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await authFetch(path, {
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
    error.data = data;
    throw error;
  }

  return data as T;
}

export const get = <T = any>(path: string) => api<T>(path);
export const post = <T = any>(path: string, body: unknown) => api<T>(path, { method: 'POST', body });
export const patch = <T = any>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body });
export const put = <T = any>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body });
export const del = <T = any>(path: string) => api<T>(path, { method: 'DELETE' });

export function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return 'Vui lòng thử lại.';
}
