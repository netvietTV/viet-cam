// Nén ảnh ngay trên trình duyệt trước khi gửi (ảnh chụp điện thoại thường 3–8MB): thu cạnh dài về tối đa `maxSide`,
// xuất JPEG. Trả data URL để gửi kèm JSON (request nhỏ, vừa giới hạn dung lượng của máy chủ).

export async function compressImage(file: File, maxSide = 1600, quality = 0.8): Promise<string> {
  if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
    throw new Error('Vui lòng chọn tệp ảnh (JPG, PNG).');
  }
  const url = URL.createObjectURL(file);
  try {
    const img: HTMLImageElement = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không đọc được ảnh này. Vui lòng chụp lại hoặc chọn ảnh JPG / PNG.'));
      el.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}
