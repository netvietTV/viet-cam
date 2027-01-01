// Khung chọn đẹp thay cho <select> mặc định của trình duyệt: có nhóm, ảnh, dòng phụ và giá bên phải.
// Dùng được bằng chuột, cảm ứng và bàn phím (mũi tên, Home/End, Enter, Esc, gõ chữ để nhảy tới tên).

import { Icon } from './icon.tsx';

export interface PickOption { value: string; label: string; note?: string; side?: string; thumb?: string; group?: string }

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

export function PickList({ id, label, options, value, onChange, placeholder = 'Chọn…', hideLabel = false }: {
  id: string; label: string; options: PickOption[]; value: string; onChange: (value: string) => void; placeholder?: string; hideLabel?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const [place, setPlace] = React.useState({ up: false, max: 340 });
  const wrap = React.useRef<HTMLDivElement | null>(null);
  const button = React.useRef<HTMLButtonElement | null>(null);
  const typed = React.useRef({ text: '', at: 0 });
  const selected = options.find((o) => o.value === value) || null;

  React.useEffect(() => {
    if (!open) return undefined;
    const outside = (event: any) => { if (wrap.current && !wrap.current.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  // Chỉ cuộn bên trong danh sách, không kéo cả trang.
  React.useEffect(() => {
    if (!open) return;
    const list = document.getElementById(id + '-list');
    const row = document.getElementById(id + '-o' + active);
    if (!list || !row) return;
    const head = 36;
    if (row.offsetTop - head < list.scrollTop) list.scrollTop = row.offsetTop - head;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight + 6;
  }, [open, active]);

  const show = () => {
    const box = button.current ? button.current.getBoundingClientRect() : null;
    if (box) {
      const below = window.innerHeight - box.bottom - 16;
      const above = box.top - 140; // chừa thanh đầu trang cố định
      const up = below < 260 && above > below;
      setPlace({ up, max: Math.max(180, Math.min(340, up ? above : below)) });
    }
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const choose = (index: number) => {
    const option = options[index];
    setOpen(false);
    if (option) onChange(option.value);
    if (button.current) button.current.focus();
  };
  const onKeyDown = (event: any) => {
    const key = event.key;
    if (!open) {
      if (key === 'ArrowDown' || key === 'ArrowUp') { event.preventDefault(); show(); }
      return;
    }
    if (key === 'Escape') { event.preventDefault(); setOpen(false); }
    else if (key === 'Tab') setOpen(false);
    else if (key === 'ArrowDown') { event.preventDefault(); setActive((i) => Math.min(options.length - 1, i + 1)); }
    else if (key === 'ArrowUp') { event.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (key === 'Home') { event.preventDefault(); setActive(0); }
    else if (key === 'End') { event.preventDefault(); setActive(options.length - 1); }
    else if (key === 'Enter' || (key === ' ' && !typed.current.text)) { event.preventDefault(); choose(active); }
    else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 900 ? typed.current.text : '') + fold(key), at: now };
      const hit = options.findIndex((o) => fold(o.label).includes(typed.current.text));
      if (hit >= 0) setActive(hit);
    }
  };

  return (
    <div className={'pkl' + (open ? ' open' : '')} ref={wrap}>
      <span className={hideLabel ? 'qt-sr' : 'pkl-label'} id={id + '-label'}>{label}</span>
      <button
        ref={button} id={id} type="button" className="pkl-btn" role="combobox" aria-haspopup="listbox" aria-expanded={open}
        aria-controls={id + '-list'} aria-labelledby={id + '-label ' + id + '-value'} aria-activedescendant={open ? id + '-o' + active : undefined}
        onClick={() => { typed.current.text = ''; if (open) setOpen(false); else show(); }} onKeyDown={onKeyDown}
      >
        {selected && selected.thumb ? <img src={selected.thumb} alt="" width={28} height={28} /> : null}
        <span className={'pkl-value' + (selected ? '' : ' empty')} id={id + '-value'}>{selected ? selected.label : placeholder}</span>
        <Icon name="chevron-down" size={18} />
      </button>
      {open ? (
        <div className={'pkl-pop' + (place.up ? ' up' : '')}>
          <div className="pkl-list" id={id + '-list'} role="listbox" aria-labelledby={id + '-label'} style={{ maxHeight: place.max }}>
            {options.map((o, i) => (
              <React.Fragment key={o.value}>
                {o.group && (i === 0 || options[i - 1].group !== o.group) ? <div className="pkl-group" role="presentation">{o.group}</div> : null}
                <div
                  id={id + '-o' + i} role="option" aria-selected={o.value === value}
                  className={'pkl-opt' + (i === active ? ' active' : '') + (o.value === value ? ' on' : '')}
                  onPointerMove={(e: any) => { if (e.pointerType === 'mouse' && i !== active) setActive(i); }} onClick={() => choose(i)}
                >
                  {o.thumb ? <img src={o.thumb} alt="" width={36} height={36} loading="lazy" /> : null}
                  <span className="pkl-main"><b>{o.label}</b>{o.note ? <small>{o.note}</small> : null}</span>
                  {o.side ? <span className="pkl-side">{o.side}</span> : null}
                </div>
              </React.Fragment>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
