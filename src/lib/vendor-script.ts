// Nạp thư viện UMD tự phục vụ trong /vendor (scripts/build.mjs chép vào dist/vendor) khi cần — không gọi CDN ngoài.
// Mỗi file chỉ nạp một lần; lỗi thì lần gọi sau thử lại.

const loaders: Record<string, Promise<void>> = {};

export function loadVendorScript(src: string, timeoutMs = 15000): Promise<void> {
  if (loaders[src]) return loaders[src];
  loaders[src] = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    const timer = setTimeout(() => reject(new Error('Tải thư viện quá lâu, vui lòng thử lại')), timeoutMs);
    script.onload = () => { clearTimeout(timer); resolve(); };
    script.onerror = () => { clearTimeout(timer); reject(new Error('Không tải được thư viện, vui lòng kiểm tra mạng')); };
    document.head.appendChild(script);
  }).catch((error) => {
    delete loaders[src];
    throw error;
  });
  return loaders[src];
}
