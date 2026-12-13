// DatePicker — ô chọn ngày tiếng Việt thay cho <input type="date"> của trình duyệt
// (lịch mặc định hiện tiếng Anh, không chỉnh được giao diện).
// Gõ nhanh dd/mm/yyyy (tự chèn dấu /) hoặc bấm biểu tượng lịch để chọn.
// Giá trị vào/ra luôn là 'YYYY-MM-DD' (hoặc '' khi trống) — giống <input type="date">.

import { Icon } from './icon.tsx';

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export interface DatePickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  /** 'YYYY-MM-DD' — ngày nhỏ nhất được chọn. */
  min?: string;
  /** 'YYYY-MM-DD' — ngày lớn nhất được chọn. */
  max?: string;
  invalid?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

/**
 * Vị trí bảng chọn: 'fixed' theo ô nhập để không bị khung cha (overflow) cắt mất;
 * thiếu chỗ phía dưới thì lật lên trên, sát mép phải thì dịch vào trong.
 */
function usePopoverPos(anchor: { current: HTMLElement | null }, open: boolean, width: number, height: number, align: 'left' | 'right' = 'left') {
  const [pos, setPos] = React.useState<any>(null);
  React.useLayoutEffect(() => {
    if (!open) { setPos(null); return undefined; }
    const place = () => {
      const el = anchor.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const vw = window.innerWidth, vh = window.innerHeight;
      const w = Math.min(width, vw - 16);
      let left = align === 'right' ? r.right - w : r.left;
      left = Math.max(8, Math.min(left, vw - w - 8));
      const below = vh - r.bottom;
      const top = below >= height + 12 || below >= r.top ? r.bottom + 8 : Math.max(8, r.top - height - 8);
      setPos({ position: 'fixed', top, left, width: w });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);
  return pos;
}

const pad = (n: number) => (n < 10 ? '0' : '') + n;
const iso = (y: number, m: number, d: number) => y + '-' + pad(m + 1) + '-' + pad(d);
const toDisplay = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? value.slice(8, 10) + '/' + value.slice(5, 7) + '/' + value.slice(0, 4) : '');

export function todayIso(): string {
  const now = new Date();
  return iso(now.getFullYear(), now.getMonth(), now.getDate());
}

/** 'dd/mm/yyyy' hợp lệ (có thật trên lịch) → 'YYYY-MM-DD'; sai → ''. */
function parseDisplay(text: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!m) return '';
  const d = Number(m[1]), mo = Number(m[2]) - 1, y = Number(m[3]);
  const date = new Date(y, mo, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo || date.getDate() !== d) return '';
  return iso(y, mo, d);
}

/** Tự chèn dấu '/' khi gõ: 01011990 → 01/01/1990. */
function maskTyping(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return digits.slice(0, 2) + '/' + digits.slice(2);
  return digits.slice(0, 2) + '/' + digits.slice(2, 4) + '/' + digits.slice(4);
}

export function DatePicker({ id, value, onChange, min, max, invalid, disabled, placeholder = 'dd/mm/yyyy', className }: DatePickerProps) {
  const [text, setText] = React.useState(toDisplay(value));
  const [open, setOpen] = React.useState(false);
  const base = value || (max && max < todayIso() ? max : min && min > todayIso() ? min : todayIso());
  const [view, setView] = React.useState({ y: Number(base.slice(0, 4)), m: Number(base.slice(5, 7)) - 1 });
  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  const fieldRef = React.useRef<HTMLDivElement | null>(null);
  const popPos = usePopoverPos(fieldRef, open, 320, 400, className && className.includes('dp-compact') ? 'right' : 'left');

  // Giá trị đổi từ ngoài (reset form…) → đồng bộ ô chữ.
  React.useEffect(() => {
    if (parseDisplay(text) !== value) setText(toDisplay(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  React.useEffect(() => {
    if (!open) return undefined;
    const onDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const allowed = (day: string) => (!min || day >= min) && (!max || day <= max);

  const openCalendar = () => {
    const anchor = value || base;
    setView({ y: Number(anchor.slice(0, 4)), m: Number(anchor.slice(5, 7)) - 1 });
    setOpen((o) => !o);
  };

  const typed = (event: any) => {
    const next = maskTyping(event.target.value);
    setText(next);
    const parsed = parseDisplay(next);
    onChange(parsed && allowed(parsed) ? parsed : '');
  };

  const pick = (day: string) => {
    onChange(day);
    setText(toDisplay(day));
    setOpen(false);
  };

  const shift = (delta: number) => setView((v) => {
    const d = new Date(v.y, v.m + delta, 1);
    return { y: d.getFullYear(), m: d.getMonth() };
  });

  // Lưới 6 tuần, bắt đầu từ thứ Hai.
  const first = new Date(view.y, view.m, 1);
  const lead = (first.getDay() + 6) % 7;
  const cells = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(view.y, view.m, 1 - lead + i);
    return { key: iso(d.getFullYear(), d.getMonth(), d.getDate()), day: d.getDate(), inMonth: d.getMonth() === view.m };
  });

  const minYear = min ? Number(min.slice(0, 4)) : new Date().getFullYear() - 120;
  const maxYear = max ? Number(max.slice(0, 4)) : new Date().getFullYear() + 5;
  const years: number[] = [];
  for (let y = maxYear; y >= minYear; y--) years.push(y);
  const today = todayIso();
  const textInvalid = text.length === 10 && (!parseDisplay(text) || !allowed(parseDisplay(text)));

  return (
    <div className={'dp' + (open ? ' open' : '') + (className ? ' ' + className : '')} ref={wrapRef}>
      <div className="dp-field" ref={fieldRef}>
        <input
          className="input dp-input"
          id={id}
          inputMode="numeric"
          autoComplete="off"
          placeholder={placeholder}
          maxLength={10}
          value={text}
          disabled={disabled}
          onChange={typed}
          aria-invalid={invalid || textInvalid}
        />
        <button className="dp-toggle" type="button" onClick={openCalendar} disabled={disabled} aria-label="Mở lịch chọn ngày" aria-expanded={open}>
          <Icon name="calendar-days" size={18} />
        </button>
      </div>
      {textInvalid ? <small className="dp-hint">Ngày không hợp lệ</small> : null}
      {open ? (
        <div className="dp-pop" role="dialog" aria-label="Chọn ngày" style={popPos || { visibility: 'hidden' }}>
          <div className="dp-head">
            <button className="dp-nav" type="button" onClick={() => shift(-1)} aria-label="Tháng trước"><Icon name="chevron-left" size={18} /></button>
            <div className="dp-selects">
              <select className="dp-select" aria-label="Tháng" value={view.m} onChange={(e: any) => setView((v) => ({ ...v, m: Number(e.target.value) }))}>
                {Array.from({ length: 12 }, (_, m) => <option key={m} value={m}>{'Tháng ' + (m + 1)}</option>)}
              </select>
              <select className="dp-select" aria-label="Năm" value={view.y} onChange={(e: any) => setView((v) => ({ ...v, y: Number(e.target.value) }))}>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <button className="dp-nav" type="button" onClick={() => shift(1)} aria-label="Tháng sau"><Icon name="chevron-right" size={18} /></button>
          </div>
          <div className="dp-grid dp-week">
            {WEEKDAYS.map((w) => <span key={w} className={w === 'CN' ? 'sun' : ''}>{w}</span>)}
          </div>
          <div className="dp-grid">
            {cells.map((cell) => {
              const ok = allowed(cell.key);
              const cls = 'dp-day' + (cell.inMonth ? '' : ' out') + (cell.key === value ? ' on' : '') + (cell.key === today ? ' today' : '');
              return (
                <button key={cell.key} type="button" className={cls} disabled={!ok} onClick={() => pick(cell.key)} aria-label={toDisplay(cell.key)} aria-pressed={cell.key === value}>
                  {cell.day}
                </button>
              );
            })}
          </div>
          <div className="dp-foot">
            <button type="button" className="dp-link" onClick={() => { onChange(''); setText(''); setOpen(false); }}>Xoá</button>
            {allowed(today) ? <button type="button" className="dp-link strong" onClick={() => pick(today)}>Hôm nay</button> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Gõ giờ nhanh: 0830 → 08:30. */
function maskTime(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  return digits.length <= 2 ? digits : digits.slice(0, 2) + ':' + digits.slice(2);
}
const validTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const TIMES = Array.from({ length: 48 }, (_, i) => pad(Math.floor(i / 2)) + ':' + (i % 2 ? '30' : '00'));

export interface DateTimePickerProps {
  id?: string;
  /** 'YYYY-MM-DDTHH:mm' (giống <input type="datetime-local">) hoặc ''. */
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  invalid?: boolean;
  disabled?: boolean;
  /** Giờ dùng khi mới chọn ngày mà chưa chọn giờ. */
  defaultTime?: string;
}

/** Chọn ngày (lịch tiếng Việt) + giờ (gõ hh:mm hoặc chọn mốc 30 phút). */
export function DateTimePicker({ id, value, onChange, min, max, invalid, disabled, defaultTime = '08:00' }: DateTimePickerProps) {
  const date = value ? value.slice(0, 10) : '';
  const time = value && value.length >= 16 ? value.slice(11, 16) : '';
  const [text, setText] = React.useState(time);
  const [open, setOpen] = React.useState(false);
  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  const listRef = React.useRef<HTMLDivElement | null>(null);
  const listPos = usePopoverPos(wrapRef, open, 132, 252, 'right');

  React.useEffect(() => { if (time !== text && (validTime(text) || !text)) setText(time); /* eslint-disable-line */ }, [value]);

  React.useEffect(() => {
    if (!open) return undefined;
    const onDown = (event: MouseEvent) => { if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    const on = listRef.current && (listRef.current.querySelector('.on') || listRef.current.querySelector('[data-t="' + (text || defaultTime).slice(0, 2) + ':00"]'));
    if (on && listRef.current) listRef.current.scrollTop = (on as HTMLElement).offsetTop - 60;
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const emit = (d: string, t: string) => onChange(d ? d + 'T' + (validTime(t) ? t : defaultTime) : '');

  return (
    <div className="dtp">
      <DatePicker id={id} value={date} min={min ? min.slice(0, 10) : undefined} max={max ? max.slice(0, 10) : undefined} invalid={invalid} disabled={disabled} onChange={(d) => emit(d, text)} />
      <div className={'dtp-time' + (open ? ' open' : '')} ref={wrapRef}>
        <input
          className="input dp-input"
          inputMode="numeric"
          placeholder={defaultTime}
          maxLength={5}
          aria-label="Giờ"
          value={text}
          disabled={disabled}
          aria-invalid={text.length === 5 && !validTime(text)}
          onChange={(event: any) => {
            const next = maskTime(event.target.value);
            setText(next);
            if (validTime(next) && date) emit(date, next);
          }}
          onBlur={() => { if (text && !validTime(text)) setText(time); }}
        />
        <button className="dp-toggle" type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} aria-label="Chọn giờ" aria-expanded={open}>
          <Icon name="clock" size={17} />
        </button>
        {open ? (
          <div className="dtp-list" ref={listRef} role="listbox" aria-label="Chọn giờ" style={listPos || { visibility: 'hidden' }}>
            {TIMES.map((t) => (
              <button key={t} type="button" data-t={t} className={t === text ? 'on' : ''} onClick={() => { setText(t); setOpen(false); emit(date || todayIso(), t); }}>
                {t}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
