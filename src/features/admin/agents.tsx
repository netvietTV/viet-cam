// Phân hệ 11 — Đại lý / điểm bán / KOC: hạn mức công nợ, chiết khấu và sản lượng bán ra.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { createAgent, fetchAgents, updateAgent } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { AGENT_TYPE } from './labels.ts';
import { compactMoney } from './format.ts';
import { Chip, EmptyRow, ExportBar, Kpi, Modal, ModuleHead, Pager, SearchBox, collectAll } from './ui.tsx';
import type { Agent, AgentsResponse } from '../../types/admin.ts';

const TYPES = ['dealer', 'koc', 'ctv'];

function AgentForm({ agent, onClose, onSaved }: { agent: Agent | null; onClose: () => void; onSaved: () => void }) {
  const isEdit = !!agent;
  const [form, setForm] = React.useState({
    name: agent ? agent.name : '',
    code: agent ? agent.code : '',
    type: agent ? agent.type : 'dealer',
    phone: agent ? agent.phone : '',
    email: agent ? agent.email : '',
    region: agent ? agent.region : '',
    tier: agent ? agent.tier : '',
    commissionRate: agent ? String(agent.commissionRate) : '8',
    creditLimit: agent ? String(agent.creditLimit) : '0',
    status: agent ? agent.status : 'active',
    note: agent ? agent.note : '',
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
      code: form.code.trim().toUpperCase(),
      type: form.type,
      phone: form.phone.trim(),
      email: form.email.trim(),
      region: form.region.trim(),
      tier: form.tier.trim(),
      commissionRate: Number(form.commissionRate),
      creditLimit: Number(form.creditLimit),
      status: form.status,
      note: form.note.trim(),
    };
    try {
      if (isEdit && agent) {
        const { code, ...patch } = body;
        void code;
        await updateAgent(agent.id, patch);
      } else {
        await createAgent(body);
      }
      toast(isEdit ? 'Đã lưu đại lý' : 'Đã tạo đại lý', 'ok');
      onSaved();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEdit ? 'Sửa đại lý' : 'Thêm đại lý / KOC'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
          <button className="btn" type="button" id="agent-save" disabled={saving} onClick={save}>
            {saving ? 'Đang lưu…' : isEdit ? 'Lưu thay đổi' : 'Tạo đại lý'}
          </button>
        </>
      }
    >
      <div className="grid-2">
        <div className="field">
          <label htmlFor="ag-name">Tên đại lý / KOC</label>
          <input className="input" id="ag-name" {...field('name')} />
        </div>
        <div className="field">
          <label htmlFor="ag-code">Mã đại lý</label>
          <input className="input" id="ag-code" disabled={isEdit} placeholder="Để trống để tự sinh" {...field('code')} />
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="ag-type">Loại</label>
          <select className="select" id="ag-type" value={form.type} onChange={(event: any) => setForm((current) => ({ ...current, type: event.target.value }))}>
            {TYPES.map((type) => (
              <option value={type} key={type}>{AGENT_TYPE[type]}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ag-status">Trạng thái</label>
          <select className="select" id="ag-status" value={form.status} onChange={(event: any) => setForm((current) => ({ ...current, status: event.target.value }))}>
            <option value="active">Đang hợp tác</option>
            <option value="paused">Tạm dừng</option>
          </select>
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="ag-phone">Điện thoại</label>
          <input className="input" id="ag-phone" {...field('phone')} />
        </div>
        <div className="field">
          <label htmlFor="ag-email">Email</label>
          <input className="input" id="ag-email" {...field('email')} />
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="ag-region">Khu vực</label>
          <input className="input" id="ag-region" {...field('region')} />
        </div>
        <div className="field">
          <label htmlFor="ag-tier">Nhóm / hạng</label>
          <input className="input" id="ag-tier" {...field('tier')} />
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="ag-rate">Chiết khấu (%)</label>
          <input className="input" id="ag-rate" type="number" min={0} max={100} step="0.5" {...field('commissionRate')} />
        </div>
        <div className="field">
          <label htmlFor="ag-credit">Hạn mức công nợ (₫)</label>
          <input className="input" id="ag-credit" type="number" min={0} {...field('creditLimit')} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="ag-note">Ghi chú</label>
        <input className="input" id="ag-note" {...field('note')} />
      </div>
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  );
}

export function AgentsModule() {
  const [input, setInput] = React.useState('');
  const [applied, setApplied] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [rows, setRows] = React.useState<Agent[]>([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [modal, setModal] = React.useState<{ agent: Agent | null } | null>(null);

  const { data, error, loading, reload } = useLoad<AgentsResponse>(() => fetchAgents(1, applied), [applied]);

  React.useEffect(() => {
    if (!data) return;
    setRows(data.agents || []);
    setPage(1);
    setHasMore(!!data.hasMore);
  }, [data]);

  if (loading && !data) return <LoadingRow text="Đang tải đại lý…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchAgents(next, applied);
      setRows((current) => [...current, ...(result.agents || [])]);
      setPage(next);
      setHasMore(!!result.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  const totalPolicies = rows.reduce((sum, agent) => sum + agent.policies, 0);
  const totalPremium = rows.reduce((sum, agent) => sum + agent.premium, 0);

  return (
    <>
      <ModuleHead title="Đại lý & KOC" sub="Đại lý nhập túi gạo kèm quyền lợi bảo hiểm; suất phát sinh từ đại lý được gắn mã đại lý để đối soát.">
        <SearchBox id="adm-agent-search" value={input} onChange={setInput} onSubmit={() => setApplied(input.trim())} placeholder="Tên / mã / khu vực" />
        <ExportBar
          filename="vietcam-dai-ly"
          title="Danh sách đại lý"
          columns={[
            { key: 'code', label: 'Mã' },
            { key: 'name', label: 'Đại lý' },
            { key: 'type', label: 'Loại' },
            { key: 'region', label: 'Khu vực' },
            { key: 'commission', label: 'Chiết khấu (%)', type: 'number' },
            { key: 'credit', label: 'Hạn mức', type: 'number' },
            { key: 'policies', label: 'Suất BH', type: 'number' },
            { key: 'premium', label: 'Phí BH', type: 'number' },
          ]}
          items={rows}
          mapRow={(agent) => ({
            code: agent.code,
            name: agent.name,
            type: AGENT_TYPE[agent.type] || agent.type,
            region: agent.region,
            commission: agent.commissionRate,
            credit: agent.creditLimit,
            policies: agent.policies,
            premium: agent.premium,
          })}
          loadAll={() => collectAll((page) => fetchAgents(page, applied), 'agents')}
        />
        <button className="btn btn-sm" type="button" id="add-agent" onClick={() => setModal({ agent: null })}>
          <Icon name="plus" size={15} /> Thêm đại lý
        </button>
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Đại lý" value={data.summary.agents} tone="accent" icon="handshake" />
        <Kpi label="Đang hợp tác" value={data.summary.active} tone="green" icon="circle-check" />
        <Kpi label="Tổng hạn mức công nợ" value={compactMoney(data.summary.credit)} tone="blue" icon="wallet" />
        <Kpi label="Suất phát sinh" value={totalPolicies} sub={compactMoney(totalPremium) + ' phí BH'} icon="shield-check" />
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Đại lý</th>
                <th>Khu vực</th>
                <th>Chiết khấu</th>
                <th>Hạn mức</th>
                <th>Suất BH</th>
                <th>Trạng thái</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((agent) => (
                <tr key={agent.id}>
                  <td>
                    <div className="bold" style={{ fontSize: 12.5 }}>{agent.name}</div>
                    <div className="tiny muted">{agent.code + ' · ' + (AGENT_TYPE[agent.type] || agent.type)}</div>
                  </td>
                  <td className="tiny">
                    {agent.region || '—'}
                    <div className="muted">{agent.phone || agent.email || ''}</div>
                  </td>
                  <td>{agent.commissionRate + '%'}</td>
                  <td>{money(agent.creditLimit)}</td>
                  <td>
                    <b>{agent.policies}</b>
                    <div className="tiny muted">{compactMoney(agent.premium)}</div>
                  </td>
                  <td>
                    <Chip tone={agent.status === 'active' ? 'green' : 'grey'}>
                      {agent.status === 'active' ? 'Đang hợp tác' : 'Tạm dừng'}
                    </Chip>
                  </td>
                  <td>
                    <button className="btn btn-ghost btn-sm" type="button" data-edit-agent={agent.id} onClick={() => setModal({ agent })}>
                      Sửa
                    </button>
                  </td>
                </tr>
              ))}
              {!rows.length ? <EmptyRow colSpan={7} text="Chưa có đại lý nào." /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>

      <p className="adm-note">Ngày tạo gần nhất: {rows.length ? formatDate(rows[0].createdAt) : '—'}</p>

      {modal ? (
        <AgentForm
          agent={modal.agent}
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
