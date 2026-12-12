// Khối UI dùng lại trong mọi phân hệ của dashboard (KPI, bảng, phân trang, xuất file…).

import { Icon } from '../../components/icon.tsx';
import { downloadExcel, printReport, type ExportColumn, type ExportRow } from '../../lib/export.ts';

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

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children?: any; footer?: any }) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal" style={{ maxWidth: 620 }}>
        <div className="modal-head">
          <h3 style={{ fontSize: 15.5 }}>{title}</h3>
          <button className="link-btn" type="button" onClick={onClose} aria-label="Đóng">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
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

export function ExportBar({
  filename,
  title,
  subtitle,
  columns,
  rows,
  summary,
  disabled,
}: {
  filename: string;
  title: string;
  subtitle?: string;
  columns: ExportColumn[];
  rows: ExportRow[];
  summary?: [string, string][];
  disabled?: boolean;
}) {
  return (
    <>
      <button
        className="btn btn-ghost btn-sm"
        type="button"
        disabled={disabled || !rows.length}
        onClick={() => downloadExcel(filename, title, columns, rows)}
        title="Tải file Excel (.xls)"
      >
        <Icon name="file-spreadsheet" size={15} /> Excel
      </button>
      <button
        className="btn btn-ghost btn-sm"
        type="button"
        disabled={disabled || !rows.length}
        onClick={() => printReport({ title, subtitle, columns, rows, summary })}
        title="In / Lưu thành PDF"
      >
        <Icon name="printer" size={15} /> PDF
      </button>
    </>
  );
}
