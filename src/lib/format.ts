// Small formatting helpers used across views.

export function initials(name: string | null | undefined): string {
  return String(name || 'V')
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export function stars(rating: number | string | null | undefined): string {
  const r = Math.round(Number(rating) || 0);
  return '★★★★★'.slice(0, r) + '☆☆☆☆☆'.slice(0, 5 - r);
}

export function formatDate(unixSeconds: number | string | null | undefined, withTime = false): string {
  if (!unixSeconds) return '—';
  const date = new Date(Number(unixSeconds) * 1000);
  const options: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' };
  if (withTime) {
    options.hour = '2-digit';
    options.minute = '2-digit';
  }
  return date.toLocaleString('vi-VN', options);
}

export function soldLabel(value: number | string | null | undefined): string {
  const n = Number(value) || 0;
  if (n >= 1000) return (n / 1000).toFixed(1).replace('.0', '') + 'k';
  return String(n);
}

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** Navigate a hash-router page (assignment to the same hash does not fire hashchange). */
export function navigate(hash: string): void {
  location.hash = hash;
}

/** Ask the layout to re-run the current page (same contract as the previous build). */
export function refreshApp(): void {
  window.dispatchEvent(new Event('vietcam:refresh'));
}
