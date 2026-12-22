// Đọc mã QR trên CCCD gắn chip (mặt trước, góc trên bên phải) hoặc mã QR trên thẻ căn cước điện tử của VNeID —
// chạy ngay trên trình duyệt (jsQR), ảnh không rời máy khách.
//
// Nội dung QR: "Số CCCD|Số CMND cũ|Họ và tên|Ngày sinh ddmmyyyy|Giới tính|Nơi thường trú|Ngày cấp ddmmyyyy".
// Ảnh chụp cả thẻ thì mã QR khá nhỏ → thử nhiều cỡ và nhiều vùng cắt (cả ảnh, nửa trên, góc trên phải…).

import { loadVendorScript } from './vendor-script.ts';

export interface IdCardFields {
  idNumber: string;
  name: string;
  dob: string; // YYYY-MM-DD
  gender: '' | 'Nam' | 'Nữ';
  address: string;
}

function ddmmyyyy(value: string): string {
  const m = /^(\d{2})(\d{2})(\d{4})$/.exec(value.trim());
  return m ? m[3] + '-' + m[2] + '-' + m[1] : '';
}

/** Chuỗi trong QR → thông tin; không đúng định dạng CCCD → null. */
export function parseCccdQr(text: string): IdCardFields | null {
  const parts = String(text || '').split('|');
  if (parts.length < 6) return null;
  const idNumber = parts[0].replace(/\D/g, '');
  if (!/^\d{12}$/.test(idNumber)) return null;
  const gender = /^n[ữu]$/i.test(parts[4].trim()) ? 'Nữ' : /^nam$/i.test(parts[4].trim()) ? 'Nam' : '';
  return {
    idNumber,
    name: parts[2].replace(/\s+/g, ' ').trim(),
    dob: ddmmyyyy(parts[3]),
    gender,
    address: parts[5].replace(/\s+/g, ' ').trim(),
  };
}

async function bitmapOf(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file); } catch (_) { /* thử cách dưới */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** Thử đọc QR CCCD trong ảnh. Trả thông tin hoặc null (không thấy QR / không phải QR CCCD). */
export async function readCccdQr(file: Blob): Promise<IdCardFields | null> {
  await loadVendorScript('/vendor/jsqr/jsQR.min.js');
  const jsQR = (window as any).jsQR;
  if (typeof jsQR !== 'function') return null;
  const img = await bitmapOf(file);
  const w = (img as any).width as number;
  const h = (img as any).height as number;
  if (!w || !h) return null;
  // [x, y, rộng, cao] theo tỉ lệ ảnh: cả ảnh, nửa trên, góc trên phải (vị trí QR trên CCCD), nửa phải.
  const regions: [number, number, number, number][] = [
    [0, 0, 1, 1], [0, 0, 1, 0.6], [0.45, 0, 0.55, 0.6], [0.5, 0, 0.5, 1], [0.25, 0.1, 0.5, 0.8],
  ];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true } as any) as CanvasRenderingContext2D | null;
  if (!ctx) return null;
  for (const maxSide of [1400, 900, 2000]) {
    for (const [rx, ry, rw, rh] of regions) {
      const sw = w * rw;
      const sh = h * rh;
      const scale = Math.min(1, maxSide / Math.max(sw, sh));
      canvas.width = Math.max(1, Math.round(sw * scale));
      canvas.height = Math.max(1, Math.round(sh * scale));
      ctx.drawImage(img as any, w * rx, h * ry, sw, sh, 0, 0, canvas.width, canvas.height);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const found = jsQR(data.data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' });
      const parsed = found && parseCccdQr(found.data);
      if (parsed) return parsed;
    }
  }
  return null;
}
