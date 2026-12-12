// Price formatting helper.

export const money = (value: number | string | null | undefined): string =>
  (Number(value) || 0).toLocaleString('vi-VN') + '₫';
