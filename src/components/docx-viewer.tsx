// Hiển thị file .docx ngay trên trang (docx-preview + JSZip, tự phục vụ trong /vendor, chỉ nạp khi cần).
// Trang A4 rộng ~794px → tự thu nhỏ cho vừa khung (điện thoại), giữ đúng bố cục của mẫu Word.

import { loadVendorScript } from '../lib/vendor-script.ts';

async function loadDocxPreview(): Promise<any> {
  await loadVendorScript('/vendor/jszip/jszip.min.js');
  await loadVendorScript('/vendor/docx-preview/docx-preview.min.js');
  const lib = (window as any).docx;
  if (!lib || typeof lib.renderAsync !== 'function') throw new Error('Không tải được trình xem tài liệu');
  return lib;
}

export function DocxViewer({ blob, id }: { blob: Blob | null; id?: string }) {
  const host = React.useRef<HTMLDivElement | null>(null);
  const [state, setState] = React.useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    let cancelled = false;
    const el = host.current;
    if (!el || !blob) return undefined;
    setState('loading');
    const fit = () => {
      const wrapper = el.querySelector('.docx-wrapper') as HTMLElement | null;
      const page = el.querySelector('section.docx') as HTMLElement | null;
      if (!wrapper || !page) return;
      (wrapper.style as any).zoom = '';
      const scale = Math.min(1, (el.clientWidth - 8) / (page.offsetWidth + 16));
      (wrapper.style as any).zoom = String(scale);
    };
    loadDocxPreview()
      .then((lib) => lib.renderAsync(blob, el, undefined, {
        className: 'docx', inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: true,
        renderHeaders: true, renderFooters: true, useBase64URL: true, experimental: false,
      }))
      .then(() => {
        if (cancelled) return;
        fit();
        setState('ready');
      })
      .catch((e: any) => {
        if (cancelled) return;
        setError((e && e.message) || 'Không hiển thị được tài liệu');
        setState('error');
      });
    window.addEventListener('resize', fit);
    return () => {
      cancelled = true;
      window.removeEventListener('resize', fit);
      el.innerHTML = '';
    };
  }, [blob]);

  return (
    <div className="docx-view" id={id}>
      {state === 'loading' ? <div className="docx-view-status tiny muted">Đang dựng bản xem trước…</div> : null}
      {state === 'error' ? <div className="form-error">{error}</div> : null}
      <div ref={host} className="docx-view-host" />
    </div>
  );
}
