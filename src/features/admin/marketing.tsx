// Phân hệ 7 — Marketing: chiến dịch theo kênh (ngân sách / chi phí / ROAS) và mã giảm giá.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import {
  createCampaign,
  fetchCampaigns,
  fetchVouchers,
  setVoucherActive,
  updateCampaign,
} from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { CHANNEL_LABEL, CAMPAIGN_STATUS, labelOf } from './labels.ts';
import { compactMoney, percent } from './format.ts';
import { Chip, EmptyRow, ExportBar, Kpi, Meter, Modal, ModuleHead, Pager, collectAll } from './ui.tsx';
import type { Campaign, CampaignsResponse, VouchersResponse } from '../../types/admin.ts';

const CHANNELS = ['facebook', 'tiktok', 'google', 'zalo', 'email', 'kol', 'offline'];
const STATUSES = ['planned', 'running', 'paused', 'ended'];

function CampaignForm({ campaign, onClose, onSaved }: { campaign: Campaign | null; onClose: () => void; onSaved: () => void }) {
  const isEdit = !!campaign;
  const [form, setForm] = React.useState({
    name: campaign ? campaign.name : '',
    channel: campaign ? campaign.channel : 'facebook',
    status: campaign ? campaign.status : 'planned',
    budget: campaign ? String(campaign.budget) : '',
    spent: campaign ? String(campaign.spent) : '0',
    orders: campaign ? String(campaign.orders) : '0',
    revenue: campaign ? String(campaign.revenue) : '0',
    note: campaign ? campaign.note : '',
  });
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: any) => setForm((current) => ({ ...current, [key]: event.target.value })),
  });

  const save = async () => {
    setError('');
    setSaving(true);
    const body = {
      name: form.name.trim(),
      channel: form.channel,
      status: form.status,
      budget: Number(form.budget),
      spent: Number(form.spent),
      orders: Number(form.orders),
      revenue: Number(form.revenue),
      note: form.note.trim(),
    };
    try {
      if (isEdit && campaign) await updateCampaign(campaign.id, body);
      else await createCampaign(body);
      toast(isEdit ? 'Đã lưu chiến dịch' : 'Đã tạo chiến dịch', 'ok');
      onSaved();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEdit ? 'Sửa chiến dịch' : 'Thêm chiến dịch'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
          <button className="btn" type="button" id="campaign-save" disabled={saving} onClick={save}>
            {saving ? 'Đang lưu…' : isEdit ? 'Lưu thay đổi' : 'Tạo chiến dịch'}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="cp-name">Tên chiến dịch</label>
        <input className="input" id="cp-name" {...field('name')} />
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="cp-channel">Kênh</label>
          <select className="select" id="cp-channel" value={form.channel} onChange={(event: any) => setForm((current) => ({ ...current, channel: event.target.value }))}>
            {CHANNELS.map((channel) => (
              <option value={channel} key={channel}>{CHANNEL_LABEL[channel]}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="cp-status">Trạng thái</label>
          <select className="select" id="cp-status" value={form.status} onChange={(event: any) => setForm((current) => ({ ...current, status: event.target.value }))}>
            {STATUSES.map((status) => (
              <option value={status} key={status}>{labelOf(CAMPAIGN_STATUS, status).label}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="cp-budget">Ngân sách (₫)</label>
          <input className="input" id="cp-budget" type="number" min={0} {...field('budget')} />
        </div>
        <div className="field">
          <label htmlFor="cp-spent">Đã chi (₫)</label>
          <input className="input" id="cp-spent" type="number" min={0} {...field('spent')} />
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="cp-orders">Số đơn mang về</label>
          <input className="input" id="cp-orders" type="number" min={0} {...field('orders')} />
        </div>
        <div className="field">
          <label htmlFor="cp-revenue">Doanh thu mang về (₫)</label>
          <input className="input" id="cp-revenue" type="number" min={0} {...field('revenue')} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="cp-note">Ghi chú</label>
        <input className="input" id="cp-note" {...field('note')} />
      </div>
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  );
}

export function MarketingModule() {
  const [page, setPage] = React.useState(1);
  const [rows, setRows] = React.useState<Campaign[]>([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [modal, setModal] = React.useState<{ campaign: Campaign | null } | null>(null);

  const { data, error, loading, reload } = useLoad<CampaignsResponse>(() => fetchCampaigns(1), []);
  const vouchers = useLoad<VouchersResponse>(() => fetchVouchers(), []);

  React.useEffect(() => {
    if (!data) return;
    setRows(data.campaigns || []);
    setPage(1);
    setHasMore(!!data.hasMore);
  }, [data]);

  if (loading && !data) return <LoadingRow text="Đang tải marketing…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchCampaigns(next);
      setRows((current) => [...current, ...(result.campaigns || [])]);
      setPage(next);
      setHasMore(!!result.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  const toggleVoucher = async (code: string, active: boolean) => {
    try {
      await setVoucherActive(code, active);
      toast(active ? 'Đã bật mã ' + code : 'Đã tạm dừng mã ' + code, 'ok');
      vouchers.reload();
    } catch (toggleError) {
      toast(errorMessage(toggleError), 'err');
    }
  };

  const summary = data.summary;

  return (
    <>
      <ModuleHead title="Marketing" sub="Theo dõi ngân sách, chi phí và hiệu quả trên từng kênh; quản lý mã giảm giá đang chạy.">
        <ExportBar
          filename="vietcam-marketing"
          title="Báo cáo chiến dịch marketing"
          columns={[
            { key: 'name', label: 'Chiến dịch' },
            { key: 'channel', label: 'Kênh' },
            { key: 'status', label: 'Trạng thái' },
            { key: 'budget', label: 'Ngân sách', type: 'number' },
            { key: 'spent', label: 'Đã chi', type: 'number' },
            { key: 'revenue', label: 'Doanh thu', type: 'number' },
            { key: 'roas', label: 'ROAS', type: 'number' },
          ]}
          items={rows}
          mapRow={(campaign) => ({
            name: campaign.name,
            channel: CHANNEL_LABEL[campaign.channel] || campaign.channel,
            status: labelOf(CAMPAIGN_STATUS, campaign.status).label,
            budget: campaign.budget,
            spent: campaign.spent,
            revenue: campaign.revenue,
            roas: campaign.roas,
          })}
          loadAll={() => collectAll((page) => fetchCampaigns(page), 'campaigns')}
        />
        <button className="btn btn-sm" type="button" id="add-campaign" onClick={() => setModal({ campaign: null })}>
          <Icon name="plus" size={15} /> Thêm chiến dịch
        </button>
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Ngân sách" value={compactMoney(summary.budget)} icon="wallet" />
        <Kpi label="Đã chi" value={compactMoney(summary.spent)} sub={'còn ' + compactMoney(summary.budgetLeft)} tone="accent" icon="trending-down" />
        <Kpi label="Doanh thu mang về" value={compactMoney(summary.revenue)} tone="green" icon="trending-up" />
        <Kpi label="ROAS" value={summary.roas ? summary.roas.toFixed(2).replace('.', ',') + 'x' : '—'} sub={'CPO ' + compactMoney(summary.cpo)} tone="dark" icon="sparkles" />
      </div>

      <div className="adm-split">
        <section className="adm-panel adm-table-tight">
          <div className="adm-panel-head">
            <h2>Chiến dịch ({data.total})</h2>
          </div>
          <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Chiến dịch</th>
                  <th>Ngân sách</th>
                  <th>ROAS</th>
                  <th>Trạng thái</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((campaign) => (
                  <tr key={campaign.id}>
                    <td>
                      <div className="bold" style={{ fontSize: 12.5 }}>{campaign.name}</div>
                      <div className="tiny muted">{CHANNEL_LABEL[campaign.channel] || campaign.channel} · {campaign.orders} đơn</div>
                    </td>
                    <td>
                      {compactMoney(campaign.spent)}
                      <div className="tiny muted">/ {compactMoney(campaign.budget)}</div>
                      <div style={{ marginTop: 4, width: 90 }}>
                        <Meter label="" value="" percent={percent(campaign.spent, campaign.budget)} />
                      </div>
                    </td>
                    <td>
                      <b>{campaign.roas ? campaign.roas.toFixed(2).replace('.', ',') + 'x' : '—'}</b>
                      <div className="tiny muted">{compactMoney(campaign.revenue)}</div>
                    </td>
                    <td><Chip tone={labelOf(CAMPAIGN_STATUS, campaign.status).tone}>{labelOf(CAMPAIGN_STATUS, campaign.status).label}</Chip></td>
                    <td>
                      <button className="btn btn-ghost btn-sm" type="button" data-edit-campaign={campaign.id} onClick={() => setModal({ campaign })}>
                        Sửa
                      </button>
                    </td>
                  </tr>
                ))}
                {!rows.length ? <EmptyRow colSpan={5} text="Chưa có chiến dịch nào." /> : null}
              </tbody>
            </table>
          </div>
          <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
        </section>

        <section className="adm-panel">
          <div className="adm-panel-head">
            <h2>Mã giảm giá</h2>
            {vouchers.data ? <span className="tiny muted">{vouchers.data.vouchers.length + ' mã'}</span> : null}
          </div>
          <div className="adm-panel-body">
            {vouchers.loading && !vouchers.data ? (
              <p className="tiny muted">Đang tải…</p>
            ) : (
              <div className="adm-list">
                {(vouchers.data ? vouchers.data.vouchers : []).map((voucher) => (
                  <div className="adm-list-row" key={voucher.code}>
                    <span style={{ minWidth: 0 }}>
                      <b className="adm-code">{voucher.code}</b>
                      <div className="tiny muted">
                        {voucher.label || (voucher.kind === 'percent' ? 'Giảm ' + voucher.value + '%' : money(voucher.value))}
                        {voucher.minOrder ? ' · từ ' + money(voucher.minOrder) : ''}
                        {voucher.expiresAt ? ' · đến ' + formatDate(voucher.expiresAt) : ''}
                      </div>
                    </span>
                    <button
                      className={'btn btn-sm ' + (voucher.active ? 'btn-ghost' : 'btn-green')}
                      type="button"
                      data-voucher={voucher.code}
                      onClick={() => toggleVoucher(voucher.code, !voucher.active)}
                    >
                      {voucher.active ? 'Tạm dừng' : 'Bật'}
                    </button>
                  </div>
                ))}
                {vouchers.data && !vouchers.data.vouchers.length ? <p className="tiny muted">Chưa có mã giảm giá.</p> : null}
              </div>
            )}
          </div>
        </section>
      </div>

      {modal ? (
        <CampaignForm
          campaign={modal.campaign}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            reload();
          }}
        />
      ) : null}
    </>
  );
}
