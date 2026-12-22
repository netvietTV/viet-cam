// Camera có khung ngắm để chụp số seri trên bao bì (/kich-hoat bước 1).
//  - Mở camera sau ngay trên trang (getUserMedia), bật lấy nét liên tục nếu máy hỗ trợ; chạm vào hình để lấy nét lại;
//    có thanh phóng to (zoom) khi máy hỗ trợ — chụp từ xa hơn một chút + zoom giúp điện thoại lấy nét chữ nhỏ.
//  - Khách đưa dãy số / mã vạch vào khung. Bấm chụp → cắt ĐÚNG vùng trong khung (độ phân giải gốc của camera) để AI đọc,
//    kèm ảnh toàn khung hình (bằng chứng lưu cùng suất bảo hiểm).
//  - Máy có BarcodeDetector (Chrome Android…): tự nhận mã vạch / QR trong khung, không cần AI.
// Không mở được camera (chặn quyền, trình duyệt cũ, không phải https) → onUnavailable để trang dùng ô chọn ảnh thường.

import { Icon } from './icon.tsx';

export interface SerialCapture {
  /** Ảnh toàn khung hình, JPEG data URL đã nén (≤ ~280.000 ký tự — vừa giới hạn gửi AI / lưu bằng chứng). */
  photo: string;
  /** Ảnh cắt đúng vùng trong khung ngắm (gửi AI đọc). */
  crop: string;
  /** Mã đọc được ngay trên máy (BarcodeDetector), nếu có. */
  code?: string;
}

const FRAME_W = 0.84; // khung ngắm: 84% bề ngang khung hình
const FRAME_RATIO = 0.42; // cao = 42% rộng (vừa một dòng số hoặc một mã vạch)
const MAX_CHARS = 280_000;

function frameRect(el: HTMLElement) {
  const w = el.clientWidth * FRAME_W;
  const h = w * FRAME_RATIO;
  return { x: (el.clientWidth - w) / 2, y: (el.clientHeight - h) / 2, w, h };
}

/** Vùng khung ngắm (toạ độ trên màn hình) → toạ độ trong khung hình video (object-fit: cover), nới thêm 8%. */
function cropInVideo(video: HTMLVideoElement) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const ew = video.clientWidth;
  const eh = video.clientHeight;
  const scale = Math.max(ew / vw, eh / vh);
  const ox = (ew - vw * scale) / 2;
  const oy = (eh - vh * scale) / 2;
  const r = frameRect(video);
  const padX = r.w * 0.08;
  const padY = r.h * 0.08;
  const x = Math.max(0, (r.x - padX - ox) / scale);
  const y = Math.max(0, (r.y - padY - oy) / scale);
  const w = Math.min(vw - x, (r.w + 2 * padX) / scale);
  const h = Math.min(vh - y, (r.h + 2 * padY) / scale);
  return { x, y, w, h };
}

function toJpeg(src: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, maxSide: number): string {
  let side = maxSide;
  let quality = 0.85;
  let out = '';
  for (let i = 0; i < 6; i++) {
    const scale = Math.min(1, side / Math.max(sw, sh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    out = canvas.toDataURL('image/jpeg', quality);
    if (out.length <= MAX_CHARS) return out;
    side = Math.round(side * 0.85);
    quality = Math.max(0.6, quality - 0.06);
  }
  return out;
}

export function cameraSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function'
    && typeof window !== 'undefined' && window.isSecureContext !== false;
}

export function SerialCamera({ onCapture, onClose, onUnavailable }: {
  onCapture: (shot: SerialCapture) => void;
  onClose: () => void;
  onUnavailable: (reason: string) => void;
}) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const trackRef = React.useRef<MediaStreamTrack | null>(null);
  const doneRef = React.useRef(false);
  const [ready, setReady] = React.useState(false);
  const [zoom, setZoom] = React.useState<{ min: number; max: number; step: number; value: number } | null>(null);
  const [hint, setHint] = React.useState('');
  const [detected, setDetected] = React.useState('');

  const capture = React.useCallback((code?: string) => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || doneRef.current) return;
    doneRef.current = true;
    const c = cropInVideo(video);
    const shot: SerialCapture = {
      photo: toJpeg(video, 0, 0, video.videoWidth, video.videoHeight, 1280),
      crop: toJpeg(video, c.x, c.y, c.w, c.h, 1400),
      code: code || undefined,
    };
    if (navigator.vibrate) { try { navigator.vibrate(40); } catch { /* bỏ qua */ } }
    onCapture(shot);
  }, [onCapture]);

  // Mở camera sau
  React.useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
      } catch (e: any) {
        if (cancelled) return;
        const name = String((e && e.name) || '');
        onUnavailable(name === 'NotAllowedError' || name === 'SecurityError'
          ? 'Bạn chưa cho phép dùng camera. Hãy cho phép trong cài đặt trình duyệt, hoặc chọn ảnh có sẵn.'
          : 'Không mở được camera trên trình duyệt này. Hãy chụp bằng ứng dụng camera rồi chọn ảnh có sẵn.');
        return;
      }
      if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play().catch(() => {});
      const track = stream.getVideoTracks()[0];
      trackRef.current = track;
      const caps: any = track && typeof (track as any).getCapabilities === 'function' ? (track as any).getCapabilities() : {};
      if (caps.focusMode && caps.focusMode.includes('continuous')) {
        await track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as any] }).catch(() => {});
      }
      if (caps.zoom && caps.zoom.max > caps.zoom.min) {
        const settings: any = track.getSettings ? track.getSettings() : {};
        setZoom({ min: caps.zoom.min, max: Math.min(caps.zoom.max, caps.zoom.min * 6), step: caps.zoom.step || 0.1, value: settings.zoom || caps.zoom.min });
      }
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
      if (stream) stream.getTracks().forEach((t) => t.stop());
      trackRef.current = null;
    };
  }, []);

  // Tự nhận mã vạch / QR trong khung (máy có BarcodeDetector)
  React.useEffect(() => {
    if (!ready) return undefined;
    const BD = (window as any).BarcodeDetector;
    if (!BD) return undefined;
    let stop = false;
    let timer = 0;
    (async () => {
      let formats: string[] = [];
      try { formats = await BD.getSupportedFormats(); } catch { return; }
      const want = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'codabar', 'qr_code', 'data_matrix'].filter((f) => formats.includes(f));
      if (!want.length) return;
      const detector = new BD({ formats: want });
      const canvas = document.createElement('canvas');
      const tick = async () => {
        if (stop || doneRef.current) return;
        const video = videoRef.current;
        if (video && video.videoWidth) {
          const c = cropInVideo(video);
          canvas.width = Math.round(c.w);
          canvas.height = Math.round(c.h);
          (canvas.getContext('2d') as CanvasRenderingContext2D).drawImage(video, c.x, c.y, c.w, c.h, 0, 0, canvas.width, canvas.height);
          try {
            const found = await detector.detect(canvas);
            const value = found && found[0] ? String(found[0].rawValue || '').trim() : '';
            if (value && !stop) { setDetected(value); capture(value); return; }
          } catch { /* thử lại khung hình sau */ }
        }
        timer = window.setTimeout(tick, 250);
      };
      tick();
    })();
    return () => { stop = true; window.clearTimeout(timer); };
  }, [ready, capture]);

  const refocus = async () => {
    const track = trackRef.current;
    if (!track) return;
    const caps: any = typeof (track as any).getCapabilities === 'function' ? (track as any).getCapabilities() : {};
    if (caps.focusMode && caps.focusMode.includes('single-shot')) {
      await track.applyConstraints({ advanced: [{ focusMode: 'single-shot' } as any] }).catch(() => {});
      if (caps.focusMode.includes('continuous')) {
        window.setTimeout(() => { track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as any] }).catch(() => {}); }, 900);
      }
      setHint('Đang lấy nét…');
      window.setTimeout(() => setHint(''), 1200);
    } else {
      setHint('Mờ? Lùi điện thoại ra xa một chút' + (zoom ? ' rồi phóng to' : '') + '.');
      window.setTimeout(() => setHint(''), 2200);
    }
  };

  const setZoomValue = (value: number) => {
    const track = trackRef.current;
    if (!track || !zoom) return;
    setZoom({ ...zoom, value });
    track.applyConstraints({ advanced: [{ zoom: value } as any] }).catch(() => {});
  };

  return (
    <div className="scam" role="dialog" aria-modal="true" aria-label="Chụp số seri" id="ap-serial-camera">
      <div className="scam-view">
        <video ref={videoRef} className="scam-video" playsInline muted autoPlay onClick={refocus} />
        <div className="scam-frame" aria-hidden="true" style={{ width: FRAME_W * 100 + '%', aspectRatio: String(1 / FRAME_RATIO) }}>
          <span /><span /><span /><span />
        </div>
        <p className="scam-tip">
          {detected ? 'Đã nhận mã: ' + detected : hint || 'Đưa số seri (hoặc mã vạch) vào giữa khung · chạm màn hình để lấy nét'}
        </p>
        {!ready ? <div className="scam-wait"><span className="spinner" aria-hidden="true" /> Đang mở camera…</div> : null}
      </div>
      <div className="scam-bar">
        {zoom ? (
          <label className="scam-zoom">
            <Icon name="zoom-out" size={16} />
            <input type="range" min={zoom.min} max={zoom.max} step={zoom.step} value={zoom.value} aria-label="Phóng to"
              onChange={(e: any) => setZoomValue(Number(e.target.value))} />
            <Icon name="zoom-in" size={16} />
          </label>
        ) : null}
        <div className="scam-actions">
          <button type="button" className="btn btn-ghost scam-close" id="ap-serial-camera-close" onClick={onClose}>Huỷ</button>
          <button type="button" className="scam-shutter" id="ap-serial-shutter" aria-label="Chụp" disabled={!ready} onClick={() => capture()} />
          <span className="scam-spacer" />
        </div>
      </div>
    </div>
  );
}
