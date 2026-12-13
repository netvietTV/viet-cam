// Authentication session store — reads /api/auth/me and keeps the public user in memory.

import { getToken, onSessionLost, refreshAccessToken, setToken } from '../../lib/api.ts';
import * as authService from '../../services/auth.ts';
import type { SessionState, PublicUser } from '../../types/index.ts';

const listeners = new Set<() => void>();

let state: SessionState = { user: null, isAdmin: false, loaded: false };

function emit(): void {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch (_) {
      /* ignore listener errors */
    }
  });
}

export function subscribeSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getSession = (): SessionState => state;

// Sequence guard. Two refreshes can be in flight at once — the boot() call fired on mount and the
// one login()/signup() fires after saving the token. Without this, whichever response ARRIVES last
// wins, so a boot response describing the anonymous state could land after the post-login response
// and wipe a freshly signed-in admin (leaving the admin page on its Gate). Only the newest request
// may write state; an older response is discarded.
let requestSeq = 0;

export async function refreshSession(force = false): Promise<SessionState> {
  if (state.loaded && !force) return state;
  const seq = ++requestSeq;
  let next: SessionState;
  try {
    // Mở lại trang: access token chỉ ở bộ nhớ nên đã mất → khôi phục từ refresh cookie (nếu còn phiên).
    if (!getToken()) await refreshAccessToken();
    const data = await authService.fetchMe();
    next = {
      user: data.user || null,
      isAdmin: !!data.isAdmin,
      isStaff: !!data.isStaff,
      loaded: true,
      role: data.role,
      roleLabel: data.roleLabel,
      permissions: data.permissions || {},
    };
  } catch (_) {
    next = { user: null, isAdmin: false, loaded: true };
  }
  // A newer refresh (or a logout) started while this one was in flight — its result is authoritative.
  if (seq !== requestSeq) return state;
  state = next;
  emit();
  return state;
}

export async function login(email: string, password: string): Promise<SessionState> {
  const data = await authService.login(email, password);
  setToken(data.accessToken);
  await refreshSession(true);
  return state;
}

export interface SignupPayload {
  name: string;
  email: string;
  phone: string;
  password: string;
}

export async function signup(payload: SignupPayload): Promise<SessionState> {
  const data = await authService.signup(payload);
  setToken(data.accessToken);
  await refreshSession(true);
  return state;
}

export function logout(): void {
  void authService.logout(getToken());
  setToken('');
  // Invalidate any in-flight refresh so a response started before logout cannot resurrect the user.
  requestSeq += 1;
  state = { user: null, isAdmin: false, loaded: true };
  emit();
}

/** Update the in-memory user after an affiliate join, without a round-trip. */
export function patchSessionUser(patch: Partial<PublicUser>): void {
  if (!state.user) return;
  state = { ...state, user: { ...state.user, ...patch } };
  emit();
}

// Refresh token hết hạn / bị thu hồi (đăng xuất ở thiết bị khác, admin khoá tài khoản…) → về trạng thái khách.
onSessionLost(() => {
  if (!state.user && !state.isAdmin) return;
  requestSeq += 1;
  state = { user: null, isAdmin: false, loaded: true };
  emit();
});
