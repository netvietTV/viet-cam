// Nạp thư viện QR (qrcode-generator, ~10KB, UMD) theo nhu cầu rồi dựng SVG.
// Không nạp sẵn trong index.html vì chỉ trang poster bảo hiểm và phân hệ QR mới cần.
// Thư viện được build chép vào dist/vendor (scripts/build.mjs) — không gọi CDN ngoài.

const SRC = '/vendor/qrcode-generator/qrcode.js';
let loader: Promise<any> | null = null;

export function loadQrLib(): Promise<any> {
  const existing = (window as any).qrcode;
  if (existing) return Promise.resolve(existing);
  if (loader) return loader;

  loader = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SRC;
    script.async = true;
    script.onload = () => {
      const lib = (window as any).qrcode;
      if (lib) resolve(lib);
      else reject(new Error('QR library unavailable'));
    };
    script.onerror = () => reject(new Error('QR library failed to load'));
    document.head.appendChild(script);
    setTimeout(() => reject(new Error('QR library timeout')), 8000);
  }).catch((error) => {
    loader = null;
    throw error;
  });

  return loader;
}

/** SVG string cho một chuỗi bất kỳ. Ném lỗi nếu chưa nạp được thư viện. */
export function qrSvg(text: string, cellSize = 4, margin = 2): string {
  const lib = (window as any).qrcode;
  if (!lib) throw new Error('QR library unavailable');
  const qr = lib(0, 'M');
  qr.addData(text);
  qr.make();
  return String(qr.createSvgTag(cellSize, margin));
}

export function activationUrl(token: string): string {
  return location.origin + '/kich-hoat?code=' + encodeURIComponent(token);
}
