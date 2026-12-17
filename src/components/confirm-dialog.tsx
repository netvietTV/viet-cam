// Hộp xác nhận dạng modal (thay cho window.confirm của trình duyệt) — dùng ở cửa hàng.
// Esc / bấm nền = Huỷ; Enter = đồng ý; khoá cuộn trang khi mở; trả focus về nút cũ khi đóng.

import { Icon } from './icon.tsx';

type Props = {
  open: boolean;
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  icon?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({ open, title, message, confirmText = 'Đồng ý', cancelText = 'Huỷ', danger, icon, onConfirm, onCancel }: Props) {
  const okRef = React.useRef<HTMLButtonElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="cf-backdrop" onMouseDown={(e: any) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="cf-modal" role="alertdialog" aria-modal="true" aria-labelledby="cf-title" aria-describedby={message ? 'cf-msg' : undefined}>
        <span className={'cf-icon' + (danger ? ' danger' : '')} aria-hidden="true"><Icon name={icon || (danger ? 'trash-2' : 'alert-circle')} size={26} /></span>
        <h2 id="cf-title">{title}</h2>
        {message ? <p id="cf-msg">{message}</p> : null}
        <div className="cf-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>{cancelText}</button>
          <button type="button" ref={okRef} className="btn" id="cf-ok" onClick={onConfirm}>{confirmText}</button>
        </div>
      </div>
    </div>
  );
}
