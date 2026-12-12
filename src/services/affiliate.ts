// Affiliate / KOC API.

import { get, post } from '../lib/api.ts';
import type { AffiliateJoinResponse, AffiliateMe } from '../types/index.ts';

export const fetchAffiliateMe = (): Promise<AffiliateMe> => get<AffiliateMe>('/affiliate/me');

export const joinAffiliate = (tier: string, social: string): Promise<AffiliateJoinResponse> =>
  post<AffiliateJoinResponse>('/affiliate/join', { tier, social });
