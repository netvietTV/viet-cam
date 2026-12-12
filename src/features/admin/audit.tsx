// Phân hệ Hệ thống — Nhật ký thao tác: ai, lúc nào, làm gì. Chỉ xem: nhật ký không sửa / xoá được
// (trigger trong Postgres chặn UPDATE / DELETE bảng audit_logs).

import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { fetchAudit } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { Chip, EmptyRow, ExportBar, ModuleHead, Pager, SearchBox, collectAll } from './ui.tsx';
import type { AuditLog, AuditResponse } from '../../types/admin.ts';

const MODULE_NAMES: Record<string, string> = {
  auth: 'Đăng nhập', products: 'Sản phẩm', upload: 'Tải ảnh', inventory: 'Tồn kho', orders: 'Đơn hàng',
  shipments: 'Vận chuyển', campaigns: 'Chiến dịch', vouchers: 'Mã giảm giá', content: 'Nội dung',
  programs: 'Chương trình BH', policies: 'Suất bảo hiểm', premiums: 'Phí bảo hiểm', agents: 'Đại lý',
  reconciliations: 'Đối soát', staff: 'Nhân viên', export: 'Sao lưu', banners: 'Banner', posts: 'Bài viết',
  'post-categories': 'Chuyên mục bài viết',
};

const RANGES: [string, string][] = [
  ['1', 'Hôm nay'],
  ['7', '7 ngày'],
  ['30', '30 ngày'],
  ['90', '90 ngày'],
  ['365', '1 năm'],
];

function statusChip(log: AuditLog) {
  if (log.status === 403) return <Chip tone="red">Bị từ chối</Chip>;
  if (log.status === 401) return <Chip tone="red">Sai mật khẩu</Chip>;
  if (log.status >= 400) return <Chip tone="grey">{'Lỗi ' + log.status}</Chip>;
  return <Chip tone="green">Thành công</Chip>;
}

function DetailCell({ detail }: { detail: string }) {
  const [open, setOpen] = React.useState(false);
  if (!detail) return <span className="muted">—</span>;
  let pretty = detail;
  try { pretty = JSON.stringify(JSON.parse(detail), null, 2); } catch (_) { /* giữ nguyên */ }
  return open ? (
    <div>
      <pre style={{ maxWidth: 360, maxHeight: 220, overflow: 'auto', fontSize: 11, margin: 0, whiteSpace: 'pre-wrap' }}>{pretty}</pre>
      <button className="link-btn tiny" type="button" onClick={() => setOpen(false)}>Thu gọn</button>
    </div>
  ) : (
    <button className="link-btn tiny" type="button" onClick={() => setOpen(true)}>Xem dữ liệu</button>
  );
}

export function AuditModule() {
  const [input, setInput] = React.useState('');
  const [applied, setApplied] = React.useState('');
  const [module, setModule] = React.useState('');
  const [days, setDays] = React.useState('30');
  const [denied, setDenied] = React.useState(false);
  const [rows, setRows] = React.useState<AuditLog[]>([]);
  const [page, setPage] = React.useState(1);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);

  const params = (p: number) => {
    const to = Math.floor(Date.now() / 1000);
    const from = days === '1' ? Math.floor(new Date().setHours(0, 0, 0, 0) / 1000) : to - Number(days) * 86400;
    return { page: p, q: applied, module, denied: denied ? '1' : '', from, to };
  };
  const key = [applied, module, days, denied].join('|');
  const { data, error, loading } = useLoad<AuditResponse>(() => fetchAudit(params(1)), [key]);

  React.useEffect(() => {
    if (!data) return;
    setRows(data.logs || []);
    setPage(1);
    setHasMore(!!data.hasMore);
  }, [data]);

  if (loading && !data) return <LoadingRow text="Đang tải nhật ký…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchAudit(params(next));
      setRows((current) => [...current, ...(result.logs || [])]);
      setPage(next);
      setHasMore(!!result.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <>
      <ModuleHead title="Nhật ký thao tác" sub={data.total + ' thao tác trong bộ lọc. Nhật ký chỉ được ghi thêm, không ai sửa hoặc xoá được.'}>
        <SearchBox id="adm-audit-search" value={input} onChange={setInput} onSubmit={() => setApplied(input.trim())} placeholder="Email / mã đơn / nội dung" />
        <ExportBar
          filename="vietcam-nhat-ky"
          title="Nhật ký thao tác"
          columns={[
            { key: 'time', label: 'Thời gian' },
            { key: 'actor', label: 'Người thực hiện' },
            { key: 'role', label: 'Chức vụ' },
            { key: 'module', label: 'Mục' },
            { key: 'summary', label: 'Thao tác' },
            { key: 'status', label: 'Kết quả' },
            { key: 'ip', label: 'IP' },
          ]}
          items={rows}
          mapRow={(log) => ({
            time: formatDate(log.createdAt, true),
            actor: log.actorEmail,
            role: log.actorRoleLabel,
            module: MODULE_NAMES[log.module] || log.module,
            summary: log.summary,
            status: String(log.status),
            ip: log.ip,
          })}
          loadAll={() => collectAll((page) => fetchAudit(params(page)), 'logs')}
        />
      </ModuleHead>

      <div className="adm-tabs">
        {RANGES.map(([value, label]) => (
          <button key={value} type="button" className={days === value ? 'active' : ''} onClick={() => setDays(value)}>
            {label}
          </button>
        ))}
        <select
          className="select"
          id="adm-audit-module"
          value={module}
          onChange={(event: any) => setModule(event.target.value)}
          style={{ marginLeft: 'auto', width: 'auto', padding: '6px 8px', fontSize: 12.5 }}
          aria-label="Lọc theo mục"
        >
          <option value="">Mọi mục</option>
          {data.modules.map((value) => (
            <option key={value} value={value}>{MODULE_NAMES[value] || value}</option>
          ))}
        </select>
        <label className="tiny" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input type="checkbox" checked={denied} onChange={(event: any) => setDenied(event.target.checked)} /> Chỉ thao tác bị từ chối
        </label>
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl" id="audit-table">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Người thực hiện</th>
                <th>Thao tác</th>
                <th>Kết quả</th>
                <th>Dữ liệu gửi lên</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((log) => (
                <tr key={log.id}>
                  <td className="tiny muted adm-nowrap">{formatDate(log.createdAt, true)}</td>
                  <td>
                    <div style={{ fontSize: 12.5 }}>{log.actorEmail || '—'}</div>
                    <div className="tiny muted">{log.actorRoleLabel}{log.ip ? ' · ' + log.ip : ''}</div>
                  </td>
                  <td>
                    <div style={{ fontSize: 12.5 }}>{log.summary}</div>
                    <div className="tiny muted">{MODULE_NAMES[log.module] || log.module}</div>
                  </td>
                  <td>{statusChip(log)}</td>
                  <td><DetailCell detail={log.detail} /></td>
                </tr>
              ))}
              {!rows.length ? <EmptyRow colSpan={5} text="Không có thao tác nào trong bộ lọc này." /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>
    </>
  );
}
