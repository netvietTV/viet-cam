// Khối UI dùng lại trong mọi phân hệ của dashboard (KPI, bảng, phân trang, xuất file…).

import { Icon } from '../../components/icon.tsx';
import { downloadCsv, downloadExcel, printReport, type ExportColumn, type ExportRow } from '../../lib/export.ts';
import { errorMessage } from '../../lib/api.ts';
import { toast } from '../toast/store.ts';
import { withExportPageSize } from '../../services/admin.ts';

export function ModuleHead({ title, sub, children }: { title: string; sub?: string; children?: any }) {
  return (
    <div className="row-between" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
      <div>
        <h2 style={{ fontSize: 17 }}>{title}</h2>
        {sub ? <p className="tiny muted" style={{ marginTop: 3, maxWidth: 720 }}>{sub}</p> : null}
      </div>
      {children ? <div className="adm-toolbar">{children}</div> : null}
    </div>
  );
}

export interface KpiProps {
  label: string;
  value: any;
  sub?: string;
  tone?: 'plain' | 'accent' | 'green' | 'blue' | 'dark';
  icon?: string;
}

export function Kpi({ label, value, sub, tone = 'plain', icon }: KpiProps) {
  return (
    <div className={'kpi' + (tone === 'plain' ? '' : ' ' + tone)}>
      <span className="k">
        {icon ? <Icon name={icon} size={13} /> : null}
        {label}
      </span>
      <span className="v">{value}</span>
      {sub ? <span className="s">{sub}</span> : null}
    </div>
  );
}

export function Chip({ tone = 'grey', children }: { tone?: string; children?: any }) {
  return <span className={'chip chip-' + tone}>{children}</span>;
}

export function Progress({ value, tone = '' }: { value: number; tone?: '' | 'green' | 'blue' | 'amber' }) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  return (
    <div className={'adm-progress' + (tone ? ' ' + tone : '')}>
      <i style={{ width: clamped + '%' }} />
    </div>
  );
}

export function Meter({ label, value, percent, tone }: { label: string; value: string; percent: number; tone?: '' | 'green' | 'blue' | 'amber' }) {
  return (
    <div className="adm-meter">
      <div className="mt">
        <span>{label}</span>
        <b>{value}</b>
      </div>
      <Progress value={percent} tone={tone} />
    </div>
  );
}

export function Pager({
  page,
  hasMore,
  loading,
  onMore,
  total,
}: {
  page: number;
  hasMore: boolean;
  loading?: boolean;
  onMore: () => void;
  total?: number;
}) {
  if (!hasMore) {
    return total ? <div className="tiny muted center" style={{ padding: '10px 0' }}>{'Đã hiển thị toàn bộ ' + total + ' dòng'}</div> : null;
  }
  return (
    <div className="center" style={{ padding: '12px 0' }}>
      <button className="btn btn-ghost btn-sm" type="button" data-page={page} disabled={loading} onClick={onMore}>
        {loading ? 'Đang tải…' : 'Tải thêm'}
      </button>
    </div>
  );
}

export function SearchBox({
  id,
  value,
  onChange,
  placeholder,
  onSubmit,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  onSubmit?: () => void;
}) {
  return (
    <form
      className="adm-search"
      onSubmit={(event) => {
        event.preventDefault();
        if (onSubmit) onSubmit();
      }}
    >
      <input
        className="input"
        id={id}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      <button className="btn btn-ghost btn-sm" type="submit" aria-label="Tìm">
        <Icon name="search" size={15} />
      </button>
    </form>
  );
}

/**
 * Popup dùng chung của trang quản trị.
 *  - Esc hoặc nút × để đóng; nền phía sau bị khoá cuộn khi popup mở.
 *  - Bấm ra ngoài KHÔNG đóng popup biểu mẫu (tránh mất dữ liệu đang nhập); hộp xác nhận thì có.
 *  - Đầu & chân popup cố định, chỉ phần thân cuộn khi nội dung dài.
 */
export function Modal({
  title,
  onClose,
  children,
  footer,
  size = 'md',
}: {
  title: string;
  onClose: () => void;
  children?: any;
  footer?: any;
  size?: 'sm' | 'md' | 'lg';
}) {
  useModalBehaviour(onClose);
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className={'modal modal-' + size}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="modal-x" type="button" onClick={onClose} aria-label="Đóng">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

/** Esc để đóng + khoá cuộn trang nền (đếm số popup đang mở để popup lồng nhau không mở khoá sớm). */
let openModals = 0;
function useModalBehaviour(onClose: () => void) {
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;
  React.useEffect(() => {
    openModals += 1;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      openModals -= 1;
      if (!openModals) document.body.style.overflow = '';
    };
  }, []);
}

// ---------------------------------------------------------------- hộp xác nhận / nhập liệu
// Thay window.confirm / window.prompt (giao diện của trình duyệt, lệch hẳn design system).
// Dùng: if (!(await confirmDialog({ title, message, tone: 'danger' }))) return;

interface DialogRequest {
  kind: 'confirm' | 'prompt';
  title: string;
  message?: string | string[];
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  label?: string;
  placeholder?: string;
  initial?: string;
  required?: boolean;
  maxLength?: number;
  resolve: (value: any) => void;
}

let pushDialog: ((request: DialogRequest) => void) | null = null;

export function confirmDialog(options: Omit<DialogRequest, 'kind' | 'resolve' | 'label' | 'placeholder' | 'initial' | 'required' | 'maxLength'>): Promise<boolean> {
  return new Promise((resolve) => {
    if (!pushDialog) return resolve(window.confirm(options.title));
    pushDialog({ ...options, kind: 'confirm', resolve });
  });
}

/** Trả về chuỗi đã nhập (đã trim), hoặc null nếu huỷ. */
export function promptDialog(options: Omit<DialogRequest, 'kind' | 'resolve' | 'tone'>): Promise<string | null> {
  return new Promise((resolve) => {
    if (!pushDialog) return resolve(window.prompt(options.title, options.initial || ''));
    pushDialog({ ...options, kind: 'prompt', resolve });
  });
}

/** Gắn một lần ở gốc ứng dụng quản trị. */
export function DialogHost() {
  const [request, setRequest] = React.useState<DialogRequest | null>(null);
  React.useEffect(() => {
    pushDialog = (next) => setRequest(next);
    return () => {
      pushDialog = null;
    };
  }, []);
  if (!request) return null;
  return <DialogView request={request} onDone={() => setRequest(null)} key={request.title + String(request.message)} />;
}

function DialogView({ request, onDone }: { request: DialogRequest; onDone: () => void }) {
  const [value, setValue] = React.useState(request.initial || '');
  const [touched, setTouched] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const okRef = React.useRef<HTMLButtonElement | null>(null);
  const isPrompt = request.kind === 'prompt';

  const finish = (result: any) => {
    request.resolve(result);
    onDone();
  };
  const cancel = () => finish(isPrompt ? null : false);
  useModalBehaviour(cancel);

  React.useEffect(() => {
    const target = isPrompt ? inputRef.current : okRef.current;
    if (target) target.focus();
  }, []);

  const trimmed = value.trim();
  const invalid = isPrompt && request.required && !trimmed;
  const submit = (event?: any) => {
    if (event) event.preventDefault();
    if (invalid) {
      setTouched(true);
      return;
    }
    finish(isPrompt ? trimmed : true);
  };

  const lines = Array.isArray(request.message) ? request.message : request.message ? [request.message] : [];
  const danger = request.tone === 'danger';

  return (
    <div
      className="modal-backdrop"
      role="alertdialog"
      aria-modal="true"
      aria-label={request.title}
      onMouseDown={(event: any) => {
        if (event.target === event.currentTarget) cancel();
      }}
    >
      <form className="modal modal-sm modal-dialog" onSubmit={submit}>
        <div className="modal-body">
          <div className={'dialog-ico' + (danger ? ' danger' : '')}>
            <Icon name={danger ? 'triangle-alert' : isPrompt ? 'pencil-line' : 'circle-help'} size={22} />
          </div>
          <h3 className="dialog-title">{request.title}</h3>
          {lines.map((line, index) =>
            line.startsWith('• ') ? (
              <p className="dialog-bullet" key={index}>{line.slice(2)}</p>
            ) : (
              <p className="dialog-text" key={index}>{line}</p>
            ),
          )}
          {isPrompt ? (
            <div className="field">
              {request.label ? <label htmlFor="dlg-input">{request.label}</label> : null}
              <input
                ref={inputRef}
                id="dlg-input"
                className={'input' + (touched && invalid ? ' input-error' : '')}
                value={value}
                maxLength={request.maxLength || 200}
                placeholder={request.placeholder || ''}
                onChange={(event: any) => setValue(event.target.value)}
              />
              {touched && invalid ? <span className="field-error">Vui lòng nhập thông tin này</span> : null}
            </div>
          ) : null}
        </div>
        <div className="modal-foot">
          <button className="btn btn-ghost" type="button" onClick={cancel}>
            {request.cancelLabel || 'Huỷ'}
          </button>
          <button ref={okRef} className={'btn' + (danger ? ' btn-danger' : '')} type="submit">
            {request.confirmLabel || 'Xác nhận'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function EmptyRow({ colSpan, text }: { colSpan: number; text: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="tiny muted center" style={{ padding: 22 }}>
        {text}
      </td>
    </tr>
  );
}

/**
 * Gom TOÀN BỘ bản ghi của một danh sách phân trang (theo đúng bộ lọc đang chọn) để xuất file.
 * Mỗi lần xin 500 dòng; dừng khi server báo hết (hasMore = false). Giới hạn an toàn 100 trang.
 */
export async function collectAll<T>(fetchPage: (page: number) => Promise<any>, listKey: string): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; page <= 100; page += 1) {
    const result = await withExportPageSize(() => fetchPage(page));
    const items: T[] = (result && result[listKey]) || [];
    all.push(...items);
    if (!result || !result.hasMore || !items.length) break;
  }
  return all;
}

type ExportFormat = 'excel' | 'csv' | 'pdf';

/**
 * Nút xuất Excel / CSV / PDF.
 *  - `items` + `mapRow`: danh sách đang hiển thị và cách đổi một bản ghi thành một dòng file.
 *  - `loadAll`: tải toàn bộ bản ghi theo bộ lọc hiện tại (không chỉ trang đang xem). Có loadAll
 *    thì file luôn đủ dữ liệu; số dòng được báo lại sau khi xuất.
 *  - `rows`: dữ liệu đã có sẵn đầy đủ (bảng tổng hợp, báo cáo) — xuất nguyên như vậy.
 */
export function ExportBar({
  filename,
  title,
  subtitle,
  columns,
  rows,
  items,
  mapRow,
  loadAll,
  summary,
  disabled,
}: {
  filename: string;
  title: string;
  subtitle?: string;
  columns: ExportColumn[];
  rows?: ExportRow[];
  items?: any[];
  mapRow?: (item: any) => ExportRow;
  loadAll?: () => Promise<any[]>;
  summary?: [string, string][];
  disabled?: boolean;
}) {
  const [busy, setBusy] = React.useState<ExportFormat | ''>('');
  const visible: ExportRow[] = rows || (items && mapRow ? items.map(mapRow) : []);
  const empty = !visible.length;

  const run = async (format: ExportFormat) => {
    setBusy(format);
    try {
      let data = visible;
      if (loadAll && mapRow) data = (await loadAll()).map(mapRow);
      if (!data.length) {
        toast('Không có dữ liệu để xuất', 'err');
        return;
      }
      if (format === 'excel') downloadExcel(filename, title, columns, data);
      else if (format === 'csv') downloadCsv(filename, columns, data);
      else printReport({ title, subtitle, columns, rows: data, summary });
      if (format !== 'pdf') toast('Đã xuất ' + data.length.toLocaleString('vi-VN') + ' dòng', 'ok');
    } catch (exportError) {
      toast('Xuất file thất bại: ' + errorMessage(exportError), 'err');
    } finally {
      setBusy('');
    }
  };

  const button = (format: ExportFormat, icon: string, label: string, hint: string) => (
    <button
      className="btn btn-ghost btn-sm"
      type="button"
      disabled={disabled || empty || !!busy}
      onClick={() => run(format)}
      title={hint}
    >
      <Icon name={busy === format ? 'loader' : icon} size={15} className={busy === format ? 'spin' : undefined} /> {label}
    </button>
  );

  return (
    <>
      {button('excel', 'file-spreadsheet', 'Excel', 'Tải file Excel (.xls) — toàn bộ dữ liệu theo bộ lọc')}
      {button('csv', 'file-text', 'CSV', 'Tải file CSV (UTF-8) — toàn bộ dữ liệu theo bộ lọc')}
      {button('pdf', 'printer', 'PDF', 'In / Lưu thành PDF')}
    </>
  );
}
