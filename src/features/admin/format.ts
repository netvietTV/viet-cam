// Định dạng số lớn cho thẻ KPI (doanh thu, ngân sách 1,5 tỷ…) — gọn mà vẫn đọc được.

export function compact(value: number | string | null | undefined): string {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  if (abs >= 1000000000) return (n / 1000000000).toFixed(abs >= 10000000000 ? 0 : 1).replace('.', ',') + ' tỷ';
  if (abs >= 1000000) return (n / 1000000).toFixed(abs >= 100000000 ? 0 : 1).replace('.', ',') + ' tr';
  if (abs >= 1000) return (n / 1000).toFixed(0) + 'K';
  return String(n);
}

export function compactMoney(value: number | string | null | undefined): string {
  return compact(value) + '₫';
}

export function percent(part: number, total: number): number {
  if (!total) return 0;
  return Math.min(100, Math.round((Number(part) / Number(total)) * 100));
}

export function dateRangeLabel(from: number, to: number): string {
  const format = (value: number) => {
    const date = new Date(Number(value) * 1000);
    return String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0') + '/' + date.getFullYear();
  };
  return format(from) + ' – ' + format(to);
}

/** yyyy-mm-dd cho <input type="date">. */
export function toDateInput(unixSeconds: number): string {
  const date = new Date(Number(unixSeconds) * 1000);
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}

/** Ngày đầu/cuối của một ngày yyyy-mm-dd (unix giây, giờ máy). */
export function fromDateInput(value: string, endOfDay = false): number {
  const parts = String(value || '').split('-');
  if (parts.length !== 3) return 0;
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0);
  return Math.floor(date.getTime() / 1000);
}
