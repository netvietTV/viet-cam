// Ảnh đại diện tài khoản + khung đổi ảnh (cắt vuông, kéo để chọn vùng, phóng to).
// Ảnh được cắt và thu nhỏ còn 512×512 ngay trên trình duyệt rồi mới gửi lên (POST /api/account/avatar),
// server kiểm tra lại chữ ký tệp. Dùng chung cho cửa hàng (header, tài khoản) và khu quản trị.

import { Icon } from './icon.tsx';
import { patchSessionUser } from '../features/auth/store.ts';
import { toast } from '../features/toast/store.ts';
import { ApiError, authFetch, del, errorMessage } from '../lib/api.ts';
import { initials } from '../lib/format.ts';
import type { PublicUser } from '../types/index.ts';

export function UserAvatar({ user, size = 32, className = '' }: { user: Pick<PublicUser, 'name' | 'avatarUrl'>; size?: number; className?: string }) {
  const [broken, setBroken] = React.useState(false);
  React.useEffect(() => setBroken(false), [user.avatarUrl]);
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) };
  if (user.avatarUrl && !broken) {
    return <img className={'u-avatar ' + className} src={user.avatarUrl} width={size} height={size} style={style} alt="" onError={() => setBroken(true)} />;
  }
  return <span className={'u-avatar u-avatar-txt ' + className} style={style} aria-hidden="true">{initials(user.name)}</span>;
}

const VIEW = 280;
const OUT = 512;
const MAX_INPUT = 25 * 1024 * 1024;

export function AvatarEditor({ user, onClose }: { user: PublicUser; onClose: () => void }) {
  const [src, setSrc] = React.useState('');
  const [natural, setNatural] = React.useState({ w: 0, h: 0 });
  const [zoom, setZoom] = React.useState(1);
  const [pos, setPos] = React.useState({ x: 0, y: 0 });
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const imgRef = React.useRef<HTMLImageElement | null>(null);
  const drag = React.useRef<{ id: number; x: number; y: number; px: number; py: number } | null>(null);

  React.useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const base = natural.w ? VIEW / Math.min(natural.w, natural.h) : 1;
  const scale = base * zoom;
  const clamp = (x: number, y: number, s = scale) => ({
    x: Math.min(0, Math.max(VIEW - natural.w * s, x)),
    y: Math.min(0, Math.max(VIEW - natural.h * s, y)),
  });

  const pick = (event: any) => {
    const file: File | undefined = event.target.files && event.target.files[0];
    event.target.value = '';
    setError('');
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setError('Chọn ảnh JPG, PNG hoặc WEBP.'); return; }
    if (file.size > MAX_INPUT) { setError('Ảnh quá lớn (tối đa 25MB).'); return; }
    setSrc(URL.createObjectURL(file));
    setNatural({ w: 0, h: 0 });
  };

  const onLoad = () => {
    const img = imgRef.current as HTMLImageElement;
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const s = VIEW / Math.min(w, h);
    setNatural({ w, h });
    setZoom(1);
    setPos({ x: (VIEW - w * s) / 2, y: (VIEW - h * s) / 2 });
  };

  const changeZoom = (next: number) => {
    const z = Math.min(4, Math.max(1, next));
    const newScale = base * z;
    // Giữ nguyên điểm đang ở giữa khung khi phóng to / thu nhỏ.
    const cx = (VIEW / 2 - pos.x) / scale;
    const cy = (VIEW / 2 - pos.y) / scale;
    setZoom(z);
    setPos(clamp(VIEW / 2 - cx * newScale, VIEW / 2 - cy * newScale, newScale));
  };

  const down = (e: any) => {
    if (!natural.w) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, px: pos.x, py: pos.y };
  };
  const move = (e: any) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    setPos(clamp(d.px + e.clientX - d.x, d.py + e.clientY - d.y));
  };
  const up = () => { drag.current = null; };
  const nudge = (e: any) => {
    const step = 12;
    const map: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (map[e.key]) { e.preventDefault(); setPos(clamp(pos.x + map[e.key][0], pos.y + map[e.key][1])); }
    if (e.key === '+' || e.key === '=') changeZoom(zoom + 0.1);
    if (e.key === '-') changeZoom(zoom - 0.1);
  };

  const save = async () => {
    if (!natural.w || !imgRef.current) return;
    setBusy(true);
    setError('');
    try {
      const canvas = document.createElement('canvas');
      canvas.width = OUT;
      canvas.height = OUT;
      const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(imgRef.current, -pos.x / scale, -pos.y / scale, VIEW / scale, VIEW / scale, 0, 0, OUT, OUT);
      const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      if (!blob) throw new ApiError('Không xử lý được ảnh, vui lòng thử ảnh khác.');
      const form = new FormData();
      form.append('file', blob, 'avatar.jpg');
      const response = await authFetch('/account/avatar', { method: 'POST', body: form });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new ApiError(data.error || 'Tải ảnh thất bại', response.status);
      patchSessionUser({ avatarUrl: data.avatarUrl });
      toast('Đã cập nhật ảnh đại diện', 'ok');
      onClose();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await del('/account/avatar');
      patchSessionUser({ avatarUrl: '' });
      toast('Đã gỡ ảnh đại diện', '');
      onClose();
    } catch (removeError) {
      setError(errorMessage(removeError));
      setBusy(false);
    }
  };

  return (
    <div className="av-backdrop" onMouseDown={(e: any) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="av-modal" role="dialog" aria-modal="true" aria-labelledby="av-title">
        <header className="av-head">
          <h2 id="av-title">Ảnh đại diện</h2>
          <button type="button" className="av-x" aria-label="Đóng" onClick={onClose}><Icon name="x" size={18} /></button>
        </header>

        {src ? (
          <>
            <div
              className="av-stage"
              style={{ width: VIEW, height: VIEW }}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onWheel={(e: any) => changeZoom(zoom - e.deltaY * 0.002)}
              onKeyDown={nudge}
              tabIndex={0}
              aria-label="Kéo để chọn vùng ảnh, phím mũi tên để dịch, + / - để phóng to"
            >
              <img
                ref={imgRef}
                src={src}
                alt=""
                draggable={false}
                onLoad={onLoad}
                onError={() => { setError('Không đọc được ảnh này.'); setSrc(''); }}
                style={natural.w ? { width: natural.w * scale, height: natural.h * scale, transform: 'translate(' + pos.x + 'px,' + pos.y + 'px)' } : { opacity: 0 }}
              />
              <span className="av-ring" aria-hidden="true" />
            </div>
            <div className="av-zoom">
              <Icon name="zoom-out" size={16} />
              <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e: any) => changeZoom(Number(e.target.value))} aria-label="Phóng to" id="av-zoom" />
              <Icon name="zoom-in" size={16} />
            </div>
            <p className="av-hint">Kéo ảnh để chọn vùng hiển thị trong khung tròn.</p>
          </>
        ) : (
          <div className="av-empty">
            <UserAvatar user={user} size={120} />
            <p>Ảnh JPG, PNG hoặc WEBP. Sau khi chọn, bạn có thể kéo và phóng to để lấy đúng khuôn mặt.</p>
          </div>
        )}

        {error ? <p className="field-error" role="alert">{error}</p> : null}

        <footer className="av-foot">
          {user.avatarUrl && !src ? (
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={remove}>Gỡ ảnh</button>
          ) : <span />}
          <div className="av-foot-r">
            <label className="btn btn-outline btn-sm av-pick">
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} id="av-file" />
              <Icon name="image-plus" size={15} /> {src ? 'Chọn ảnh khác' : 'Chọn ảnh'}
            </label>
            {src ? <button type="button" className="btn btn-sm" id="av-save" disabled={busy || !natural.w} onClick={save}>{busy ? 'Đang lưu…' : 'Lưu ảnh'}</button> : null}
          </div>
        </footer>
      </div>
    </div>
  );
}
