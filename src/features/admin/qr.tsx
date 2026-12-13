// Phân hệ 10 — QR: mỗi suất bảo hiểm có một mã QR in trên túi gạo để khách tự kích hoạt.
// QR trỏ tới trang công khai #/kich-hoat?code=<token> nên khách không cần đăng nhập.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import {
  fetchPolicies,
  regeneratePolicyQr,
  updatePolicy,
} from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import { POLICY_STATUS, PREMIUM_STATUS, labelOf } from './labels.ts';
import { compactMoney } from './format.ts';
import { activationUrl, loadQrLib, qrSvg } from '../../lib/qr-code.ts';
import { Chip, EmptyRow, ExportBar, Kpi, Modal, ModuleHead, Pager, SearchBox, collectAll, confirmDialog, promptDialog } from './ui.tsx';
import type { InsurancePolicy, PoliciesResponse } from '../../types/admin.ts';

const STATUS_TABS: [string, string][] = [
  ['', 'Tất cả'],
  ['issued', 'Đã cấp'],
  ['activated', 'Đã kích hoạt'],
  ['expired', 'Hết hạn'],
  ['cancelled', 'Đã huỷ'],
];

function PolicyPanel({ policy, onClose, onSaved }: { policy: InsurancePolicy; onClose: () => void; onSaved: () => void }) {
  const [token, setToken] = React.useState(policy.token);
  const [svg, setSvg] = React.useState('');
  const [qrError, setQrError] = React.useState('');
  const [beneficiary, setBeneficiary] = React.useState({
    name: policy.beneficiaryName,
    id: policy.beneficiaryId,
    phone: policy.customerPhone,
  });
  const [saving, setSaving] = React.useState(false);
  // Trạng thái cục bộ: PATCH xong panel phải đổi chip ngay, không chờ đóng/mở lại.
  const [status, setStatus] = React.useState(policy.status);

  const link = activationUrl(token);

  React.useEffect(() => {
    let alive = true;
    setSvg('');
    setQrError('');
    loadQrLib()
      .then(() => {
        if (!alive) return;
        setSvg(qrSvg(link));
      })
      .catch(() => {
        if (alive) setQrError('Không nạp được thư viện QR (cần mạng). Mã suất vẫn dùng được bằng tay.');
      });
    return () => {
      alive = false;
    };
  }, [link]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast('Đã copy link kích hoạt', 'ok');
    } catch (_) {
      await promptDialog({ title: 'Copy link kích hoạt', message: 'Trình duyệt không cho tự copy — hãy chọn và copy thủ công.', initial: link, confirmLabel: 'Đóng' });
    }
  };

  const download = () => {
    if (!svg) return;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'vietcam-qr-' + policy.code + '.svg';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const regenerate = async () => {
    const ok = await confirmDialog({
      title: 'Tạo mã QR mới cho suất ' + policy.code + '?',
      message: 'Mã QR cũ (đã in hoặc đã gửi khách) sẽ không còn hiệu lực.',
      confirmLabel: 'Tạo mã mới',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      const result = await regeneratePolicyQr(policy.code);
      setToken(result.token);
      toast('Đã tạo QR mới', 'ok');
      onSaved();
    } catch (regenerateError) {
      toast(errorMessage(regenerateError), 'err');
    }
  };

  const saveBeneficiary = async (next?: string) => {
    setSaving(true);
    const target = next || (status === 'issued' && beneficiary.name.trim() ? 'activated' : status);
    try {
      const result = await updatePolicy(policy.code, {
        beneficiaryName: beneficiary.name.trim(),
        beneficiaryId: beneficiary.id.trim(),
        customerPhone: beneficiary.phone.trim(),
        status: target,
      });
      setStatus(result.status);
      toast('Đã cập nhật suất ' + policy.code + ' · ' + labelOf(POLICY_STATUS, result.status).label, 'ok');
      onSaved();
    } catch (saveError) {
      toast(errorMessage(saveError), 'err');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={'Suất bảo hiểm ' + policy.code}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Đóng</button>
          <button className="btn" type="button" id="policy-save" disabled={saving} onClick={() => saveBeneficiary()}>
            {saving ? 'Đang lưu…' : 'Lưu hồ sơ'}
          </button>
        </>
      }
    >
      <div className="adm-qr-box">
        {svg ? (
          <div id="policy-qr" dangerouslySetInnerHTML={{ __html: svg }} />
        ) : (
          <div className="adm-qr-empty">{qrError || 'Đang tạo mã QR…'}</div>
        )}
        <div className="adm-code">{link}</div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button className="btn btn-ghost btn-sm" type="button" onClick={copy} disabled={!svg}>
            <Icon name="copy" size={14} /> Copy link
          </button>
          <button className="btn btn-ghost btn-sm" type="button" onClick={download} disabled={!svg}>
            <Icon name="download" size={14} /> Tải QR
          </button>
          <button className="btn btn-ghost btn-sm" type="button" onClick={regenerate}>
            <Icon name="rotate-ccw" size={14} /> Tạo lại
          </button>
        </div>
      </div>

      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Chip tone={labelOf(POLICY_STATUS, status).tone}>{labelOf(POLICY_STATUS, status).label}</Chip>
        <Chip tone={labelOf(PREMIUM_STATUS, policy.premiumStatus).tone}>{labelOf(PREMIUM_STATUS, policy.premiumStatus).label}</Chip>
        <span className="chip chip-grey">{policy.source === 'packaging' ? 'Kích hoạt từ QR bao bì (mua ngoài)' : 'Đơn ' + (policy.orderCode || '—')}</span>
        <span className="chip chip-grey">{money(policy.premiumFee) + ' phí'}</span>
      </div>

      <div className="tiny muted">
        {'Cấp ngày ' + formatDate(policy.issuedAt, true)}
        {policy.activatedAt ? ' · kích hoạt ' + formatDate(policy.activatedAt, true) : ''}
        {policy.expiresAt ? ' · hết hạn ' + formatDate(policy.expiresAt) : ''}
      </div>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="pl-name">Người được bảo hiểm</label>
          <input className="input" id="pl-name" value={beneficiary.name} onChange={(event: any) => setBeneficiary((current) => ({ ...current, name: event.target.value }))} />
        </div>
        <div className="field">
          <label htmlFor="pl-id">CCCD / hộ chiếu</label>
          <input className="input" id="pl-id" value={beneficiary.id} onChange={(event: any) => setBeneficiary((current) => ({ ...current, id: event.target.value }))} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="pl-phone">Số điện thoại liên hệ</label>
        <input className="input" id="pl-phone" value={beneficiary.phone} onChange={(event: any) => setBeneficiary((current) => ({ ...current, phone: event.target.value }))} />
      </div>

      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button
          className="btn btn-green btn-sm"
          type="button"
          data-activate={policy.code}
          disabled={status === 'activated' || saving}
          onClick={() => saveBeneficiary('activated')}
        >
          <Icon name="check" size={14} /> {status === 'activated' ? 'Đã kích hoạt' : 'Đánh dấu đã kích hoạt'}
        </button>
        <button className="btn btn-ghost btn-sm" type="button" data-cancel={policy.code} onClick={() => saveBeneficiary('cancelled')}>
          Huỷ suất này
        </button>
      </div>
      <p className="adm-note">Khách tự kích hoạt bằng cách quét QR trên túi gạo; hồ sơ chỉ có hiệu lực sau khi đơn vị bảo hiểm chấp thuận.</p>
    </Modal>
  );
}

export function QrModule() {
  const [status, setStatus] = React.useState('');
  const [input, setInput] = React.useState('');
  const [applied, setApplied] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [rows, setRows] = React.useState<InsurancePolicy[]>([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [selected, setSelected] = React.useState<InsurancePolicy | null>(null);

  const key = status + '|' + applied;
  const { data, error, loading, reload } = useLoad<PoliciesResponse>(
    () => fetchPolicies({ page: 1, status, q: applied }),
    [key],
  );

  React.useEffect(() => {
    if (!data) return;
    setRows(data.policies || []);
    setPage(1);
    setHasMore(!!data.hasMore);
  }, [data]);

  if (loading && !data) return <LoadingRow text="Đang tải suất bảo hiểm…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchPolicies({ page: next, status, q: applied });
      setRows((current) => [...current, ...(result.policies || [])]);
      setPage(next);
      setHasMore(!!result.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  const summary = data.summary;

  return (
    <>
      <ModuleHead title="Mã QR & suất bảo hiểm" sub="Quét QR trên túi gạo để kích hoạt quyền lợi; mỗi suất gắn với một người được bảo hiểm.">
        <SearchBox
          id="adm-qr-search"
          value={input}
          onChange={setInput}
          onSubmit={() => setApplied(input.trim())}
          placeholder="Mã suất / mã đơn / SĐT"
        />
        <ExportBar
          filename="vietcam-suat-bao-hiem"
          title="Danh sách suất bảo hiểm"
          columns={[
            { key: 'code', label: 'Mã suất' },
            { key: 'order', label: 'Đơn hàng' },
            { key: 'customer', label: 'Khách' },
            { key: 'beneficiary', label: 'Người được BH' },
            { key: 'status', label: 'Trạng thái' },
            { key: 'premium', label: 'Phí BH', type: 'number' },
            { key: 'issuedAt', label: 'Cấp ngày' },
          ]}
          items={rows}
          mapRow={(policy) => ({
            code: policy.code,
            order: policy.orderCode,
            customer: policy.customerName,
            beneficiary: policy.beneficiaryName,
            status: labelOf(POLICY_STATUS, policy.status).label,
            premium: policy.premiumFee,
            issuedAt: formatDate(policy.issuedAt, true),
          })}
          loadAll={() => collectAll((page) => fetchPolicies({ page, status, q: applied }), 'policies')}
        />
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Suất đã cấp" value={summary.issued} tone="accent" icon="qr-code" />
        <Kpi label="Đã kích hoạt" value={summary.activated} sub={summary.issued ? Math.round((summary.activated / summary.issued) * 100) + '% tỷ lệ' : '—'} tone="green" icon="badge-check" />
        <Kpi label="Đã huỷ" value={summary.cancelled} tone="dark" icon="x-circle" />
        <Kpi label="Phí bảo hiểm" value={compactMoney(summary.premium)} tone="blue" icon="wallet" />
      </div>

      <div className="adm-tabs">
        {STATUS_TABS.map(([value, label]) => (
          <button key={value || 'all'} className={status === value ? 'active' : ''} type="button" onClick={() => setStatus(value)}>
            {label}
          </button>
        ))}
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Mã suất</th>
                <th>Đơn hàng</th>
                <th>Khách hàng</th>
                <th>Trạng thái</th>
                <th>Phí BH</th>
                <th>Cấp ngày</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((policy) => (
                <tr key={policy.id}>
                  <td>
                    <b className="adm-code">{policy.code}</b>
                    <div className="tiny muted">{policy.programName}</div>
                  </td>
                  <td>
                    {policy.source === 'packaging' ? <span className="chip chip-blue">QR bao bì</span> : policy.orderCode || '—'}
                    <div className="tiny muted">{policy.source === 'packaging' ? (policy.relation === 'relative' ? 'Khai cho người thân' : 'Khai cho bản thân') : policy.productName}</div>
                  </td>
                  <td>
                    {policy.beneficiaryName || policy.customerName}{policy.status === 'activated' && !policy.beneficiaryId ? <span className="chip chip-amber" style={{ marginLeft: 6 }}>Thiếu CCCD</span> : null}
                    <div className="tiny muted">{policy.customerPhone}</div>
                  </td>
                  <td>
                    <Chip tone={labelOf(POLICY_STATUS, policy.status).tone}>{labelOf(POLICY_STATUS, policy.status).label}</Chip>
                    <div className="tiny muted" style={{ marginTop: 3 }}>
                      {labelOf(PREMIUM_STATUS, policy.premiumStatus).label}
                    </div>
                  </td>
                  <td>{money(policy.premiumFee)}</td>
                  <td className="tiny muted adm-nowrap">{formatDate(policy.issuedAt, true)}</td>
                  <td>
                    <button className="btn btn-ghost btn-sm" type="button" data-qr={policy.code} onClick={() => setSelected(policy)}>
                      <Icon name="qr-code" size={14} /> QR
                    </button>
                  </td>
                </tr>
              ))}
              {!rows.length ? <EmptyRow colSpan={7} text="Chưa có suất bảo hiểm nào. Xác nhận đơn hàng hoặc bấm “Cấp suất còn thiếu” ở mục Chương trình." /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>

      {selected ? (
        <PolicyPanel
          policy={selected}
          onClose={() => setSelected(null)}
          onSaved={reload}
        />
      ) : null}
    </>
  );
}
