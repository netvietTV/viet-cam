// Affiliate (KOC) referral capture: ?ref=CODE anywhere in the URL or hash query.
// One click is counted per browser session, never once per render.

import { STORAGE_KEYS } from '../../constants/index.ts';
import { api } from '../../lib/api.ts';

export function captureRef(): void {
  let ref = '';
  try {
    ref = new URLSearchParams(location.search).get('ref') || '';
    if (!ref && location.hash.indexOf('?') > -1) {
      ref = new URLSearchParams(location.hash.slice(location.hash.indexOf('?') + 1)).get('ref') || '';
    }
  } catch (_) {
    ref = '';
  }

  if (ref && /^[A-Za-z0-9]{4,20}$/.test(ref)) {
    try {
      localStorage.setItem(STORAGE_KEYS.ref, ref.toUpperCase());
    } catch (_) {
      /* ignore */
    }
  }
}

export function getRef(): string {
  try {
    return localStorage.getItem(STORAGE_KEYS.ref) || '';
  } catch (_) {
    return '';
  }
}

export function trackRefClick(): void {
  const ref = getRef();
  if (!ref) return;
  try {
    if (sessionStorage.getItem(STORAGE_KEYS.refClicked) === ref) return;
    sessionStorage.setItem(STORAGE_KEYS.refClicked, ref);
  } catch (_) {
    /* ignore */
  }
  api('/affiliate/click', { method: 'POST', body: { ref } }).catch(() => {
    /* never break the page because a click could not be recorded */
  });
}
