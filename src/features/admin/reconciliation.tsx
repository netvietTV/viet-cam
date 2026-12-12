// Phân hệ 13 — Đối soát: so số liệu hệ thống với báo cáo của đối tác (COD, ngân hàng, đơn vị bảo hiểm).

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { createReconciliation, fetchReconciliations, updateReconciliation } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { RECON_CHANNEL } from './labels.ts';
import { compactMoney, dateRangeLabel, fromDateInput, toDateInput } from './format.ts';
import { Chip, EmptyRow, ExportBar, Kpi, Modal, ModuleHead, Pager, collectAll, confirmDialog } from './ui.tsx';
import type { Reconciliation, ReconciliationsResponse } from '../../types/admin.ts';

const CHANNELS: [string, string][] = [
  ['cod', 'COD — đơn vị vận chuyển'],
  ['bank', 'Chuyển khoản / VietQR'],
  ['insurer', 'Phí bảo hiểm — đơn vị bảo hiểm'],
];

function ReconciliationForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const now = Math.floor(Date.now() / 1000);
  const [form, setForm] = React.useState({
    channel: 'cod',
    from: toDateInput(now - 29 * 86400),
    to: toDateInput(now),
    partnerAmount: '',
    note: '',
  });
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    setError('');
    setSaving(true);
    try {
      const result = await createReconciliation({
        channel: form.channel,
        from: fromDateInput(form.from),
        to: fromDateInput(form.to, true),
        partnerAmount: Number(form.partnerAmount || 0),
        note: form.note.trim(),
      });
      toast(
        'Đã tạo bản đối soát · hệ thống ' + money(result.systemAmount) + ' · chênh lệch ' + money(result.variance),
        'ok',
      );
      onSaved();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Tạo bản đối soát"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
          <button className="btn" type="button" id="recon-save" disabled={saving} onClick={save}>
            {saving ? 'Đang tính…' : 'Tạo đối soát'}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="rc-channel">Đối soát với</label>
        <select
          className="select"
          id="rc-channel"
          value={form.channel}
          onChange={(event: any) => setForm((current) => ({ ...current, channel: event.target.value }))}
        >
          {CHANNELS.map(([value, label]) => (
            <option value={value} key={value}>{label}</option>
          ))}
        </select>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="rc-from">Từ ngày</label>
          <input className="input" id="rc-from" type="date" value={form.from} onChange={(event: any) => setForm((current) => ({ ...current, from: event.target.value }))} />
        </div>
        <div className="field">
          <label htmlFor="rc-to">Đến ngày</label>
          <input className="input" id="rc-to" type="date" value={form.to} onChange={(event: any) => setForm((current) => ({ ...current, to: event.target.value }))} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="rc-partner">Số tiền đối tác báo (₫)</label>
        <input className="input" id="rc-partner" type="number" min={0} value={form.partnerAmount} onChange={(event: any) => setForm((current) => ({ ...current, partnerAmount: event.target.value }))} placeholder="Để trống nếu chỉ đối chiếu nội bộ" />
      </div>
      <div className="field">
        <label htmlFor="rc-note">Ghi chú</label>
        <input className="input" id="rc-note" value={form.note} onChange={(event: any) => setForm((current) => ({ ...current, note: event.target.value }))} />
      </div>
      <p className="adm-note">
        Hệ thống tự tính số tiền theo dữ liệu thật: đơn hoàn thành theo kênh thanh toán, hoặc tổng phí bảo hiểm đã cấp trong kỳ.
      </p>
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  );
}

export function ReconciliationModule() {
  const [status, setStatus] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [rows, setRows] = React.useState<Reconciliation[]>([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [creating, setCreating] = React.useState(false);

  const { data, error, loading, reload } = useLoad<ReconciliationsResponse>(() => fetchReconciliations(1, status), [status]);

  React.useEffect(() => {
    if (!data) return;
    setRows(data.reconciliations || []);
    setPage(1);
    setHasMore(!!data.hasMore);
  }, [data]);

  if (loading && !data) return <LoadingRow text="Đang tải đối soát…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchReconciliations(next, status);
      setRows((current) => [...current, ...(result.reconciliations || [])]);
      setPage(next);
      setHasMore(!!result.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  const confirm = async (row: Reconciliation, next: string) => {
    if (
      next === 'confirmed' &&
      !(await confirmDialog({
        title: 'Chốt đối soát ' + row.code + '?',
        message: 'Số liệu kỳ này được khoá làm căn cứ thanh toán với đối tác. Có thể mở lại nếu cần sửa.',
        confirmLabel: 'Chốt đối soát',
      }))
    ) return;
    try {
      await updateReconciliation(row.id, { status: next });
      toast(next === 'confirmed' ? 'Đã xác nhận đối soát ' + row.code : 'Đã mở lại đối soát ' + row.code, 'ok');
      reload();
    } catch (confirmError) {
      toast(errorMessage(confirmError), 'err');
    }
  };

  return (
    <>
      <ModuleHead title="Đối soát" sub="Chốt số theo kỳ với từng đối tác; chênh lệch = số đối tác báo − số hệ thống.">
        <ExportBar
          filename="vietcam-doi-soat"
          title="Bảng đối soát"
          columns={[
            { key: 'code', label: 'Mã' },
            { key: 'channel', label: 'Đối tác' },
            { key: 'period', label: 'Kỳ' },
            { key: 'system', label: 'Hệ thống', type: 'number' },
            { key: 'partner', label: 'Đối tác', type: 'number' },
            { key: 'variance', label: 'Chênh lệch', type: 'number' },
            { key: 'status', label: 'Trạng thái' },
          ]}
          items={rows}
          mapRow={(row) => ({
            code: row.code,
            channel: RECON_CHANNEL[row.channel] || row.channel,
            period: dateRangeLabel(row.periodFrom, row.periodTo),
            system: row.systemAmount,
            partner: row.partnerAmount,
            variance: row.variance,
            status: row.status === 'confirmed' ? 'Đã xác nhận' : 'Bản nháp',
          })}
          loadAll={() => collectAll((page) => fetchReconciliations(page, status), 'reconciliations')}
        />
        <button className="btn btn-sm" type="button" id="add-recon" onClick={() => setCreating(true)}>
          <Icon name="plus" size={15} /> Tạo đối soát
        </button>
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Bản đối soát" value={data.summary.total} tone="accent" icon="scale" />
        <Kpi label="Đã xác nhận" value={data.summary.confirmed} tone="green" icon="circle-check" />
        <Kpi label="Bản nháp" value={data.summary.draft} tone="dark" icon="file-pen" />
        <Kpi label="Tổng chênh lệch" value={compactMoney(data.summary.variance)} tone="blue" icon="triangle-alert" />
      </div>

      <div className="adm-tabs">
        <button className={status === '' ? 'active' : ''} type="button" onClick={() => setStatus('')}>Tất cả</button>
        <button className={status === 'draft' ? 'active' : ''} type="button" onClick={() => setStatus('draft')}>Bản nháp</button>
        <button className={status === 'confirmed' ? 'active' : ''} type="button" onClick={() => setStatus('confirmed')}>Đã xác nhận</button>
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Mã</th>
                <th>Đối tác</th>
                <th>Kỳ</th>
                <th>Hệ thống</th>
                <th>Đối tác báo</th>
                <th>Chênh lệch</th>
                <th>Trạng thái</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <b>{row.code}</b>
                    <div className="tiny muted">{row.policies + ' bản ghi'}</div>
                  </td>
                  <td className="tiny">{RECON_CHANNEL[row.channel] || row.channel}</td>
                  <td className="tiny muted adm-nowrap">{dateRangeLabel(row.periodFrom, row.periodTo)}</td>
                  <td>{money(row.systemAmount)}</td>
                  <td>{money(row.partnerAmount)}</td>
                  <td>
                    <b style={{ color: row.variance === 0 ? 'var(--green-600)' : 'var(--danger)' }}>
                      {(row.variance > 0 ? '+' : '') + money(row.variance)}
                    </b>
                  </td>
                  <td>
                    <Chip tone={row.status === 'confirmed' ? 'green' : 'grey'}>
                      {row.status === 'confirmed' ? 'Đã xác nhận' : 'Bản nháp'}
                    </Chip>
                    {row.confirmedAt ? <div className="tiny muted">{formatDate(row.confirmedAt)}</div> : null}
                  </td>
                  <td>
                    {row.status === 'confirmed' ? (
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => confirm(row, 'draft')}>
                        Mở lại
                      </button>
                    ) : (
                      <button className="btn btn-sm" type="button" data-confirm-recon={row.code} onClick={() => confirm(row, 'confirmed')}>
                        Xác nhận
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!rows.length ? <EmptyRow colSpan={8} text="Chưa có bản đối soát nào." /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>

      {creating ? (
        <ReconciliationForm
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            reload();
          }}
        />
      ) : null}
    </>
  );
}
