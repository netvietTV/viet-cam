// Auth API — endpoint paths unchanged from the previous build.

import { get, post } from '../lib/api.ts';
import type { AuthResponse, MeResponse } from '../types/index.ts';

export const fetchMe = (): Promise<MeResponse> => get<MeResponse>('/auth/me');

export const login = (email: string, password: string): Promise<AuthResponse> =>
  post<AuthResponse>('/auth/login', { email, password });

export interface SignupBody {
  name: string;
  email: string;
  phone: string;
  password: string;
}

export const signup = (body: SignupBody): Promise<AuthResponse> => post<AuthResponse>('/auth/signup', body);
