// Trang công khai mở từ mã QR in trên túi gạo — khách kích hoạt quyền lợi bảo hiểm.
// Không cần đăng nhập: chỉ cần mã suất (trong QR) + họ tên người được bảo hiểm.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { activatePolicy, lookupPolicy } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import type { PageProps } from '../../types/index.ts';
import type { PublicPolicy } from '../../types/admin.ts';

const STATUS_LABEL: Record<string, string> = {
  issued: 'Chờ kích hoạt',
  activated: 'Đã kích hoạt',
  expired: 'Đã hết hạn',
  cancelled: 'Đã huỷ',
};

export default function ActivatePage({ query }: PageProps) {
  const code = query.code || '';
  const [input, setInput] = React.useState(code);
  const [policy, setPolicy] = React.useState<PublicPolicy | null>(null);
  const [form, setForm] = React.useState({ name: '', idNumber: '', phone: '' });
  const [error, setError] = React.useState('');
  const [done, setDone] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const lookup = useLoad<{ policy: PublicPolicy } | null>(
    async () => (code ? lookupPolicy({ token: code }) : null),
    [code],
  );

  React.useEffect(() => {
    if (lookup.data && lookup.data.policy) {
      setPolicy(lookup.data.policy);
      setDone(lookup.data.policy.status === 'activated');
    }
  }, [lookup.data]);

  const search = async () => {
    setError('');
    setPolicy(null);
    setDone(false);
    if (!input.trim()) {
      setError('Vui lòng nhập mã suất bảo hiểm in trên túi gạo.');
      return;
    }
    setBusy(true);
    try {
      const result = await lookupPolicy({ token: input.trim() });
      setPolicy(result.policy);
      setDone(result.policy.status === 'activated');
    } catch (lookupError) {
      setError(errorMessage(lookupError));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event: any) => {
    event.preventDefault();
    setError('');
    if (form.name.trim().length < 2) {
      setError('Vui lòng nhập họ tên người được bảo hiểm.');
      return;
    }
    setBusy(true);
    try {
      const result = await activatePolicy({
        token: input.trim(),
        name: form.name.trim(),
        idNumber: form.idNumber.trim(),
        phone: form.phone.trim(),
      });
      setPolicy(result.policy);
      setDone(true);
      toast('Kích hoạt quyền lợi bảo hiểm thành công', 'ok');
    } catch (activateError) {
      setError(errorMessage(activateError));
    } finally {
      setBusy(false);
    }
  };

  if (code && lookup.loading && !policy) return <LoadingRow text="Đang tra cứu suất bảo hiểm…" />;

  return (
    <div className="container page" style={{ maxWidth: 640 }}>
      <nav className="breadcrumb">
        <a href="#/">Trang chủ</a> <span>/</span> <span>Kích hoạt quyền lợi bảo hiểm</span>
      </nav>

      <div className="card pad" style={{ display: 'grid', gap: 14 }}>
        <div>
          <h1 style={{ fontSize: 21 }}>Kích hoạt quyền lợi bảo hiểm</h1>
          <p className="tiny muted" style={{ marginTop: 4 }}>
            Quét mã QR trên túi gạo hoặc nhập mã suất in kèm để khai báo người được bảo hiểm.
          </p>
        </div>

        <div className="field">
          <label htmlFor="activate-code">Mã suất bảo hiểm</label>
          <div className="row" style={{ gap: 8 }}>
            <input
              className="input"
              id="activate-code"
              value={input}
              placeholder="VD: BH250612-A1B2-1"
              onChange={(event: any) => setInput(event.target.value)}
            />
            <button className="btn btn-ghost" type="button" id="activate-search" disabled={busy} onClick={search}>
              <Icon name="search" size={15} /> Tra cứu
            </button>
          </div>
        </div>

        {error ? <div className="form-error" id="activate-error">{error}</div> : null}

        {policy ? (
          <div style={{ display: 'grid', gap: 12 }}>
            <div className="notice">
              <b>{policy.programName}</b>
              <div className="tiny" style={{ marginTop: 4 }}>
                Quyền lợi {money(policy.benefitAmount)} · thời hạn {policy.durationDays} ngày
                {policy.productName ? ' · ' + policy.productName : ''}
              </div>
              <div className="tiny" style={{ marginTop: 4 }}>
                {'Trạng thái: ' + (STATUS_LABEL[policy.status] || policy.status)}
                {policy.customerName ? ' · khách: ' + policy.customerName : ''}
              </div>
            </div>

            {done ? (
              <div className="adm-ok" id="activate-done">
                <b>Quyền lợi đã được kích hoạt.</b>
                <div className="tiny" style={{ marginTop: 4 }}>
                  {policy.beneficiaryName ? 'Người được bảo hiểm: ' + policy.beneficiaryName + '. ' : ''}
                  {policy.expiresAt ? 'Hiệu lực đến ' + formatDate(policy.expiresAt) + '. ' : ''}
                  Hồ sơ sẽ được đối chiếu với đơn vị bảo hiểm.
                </div>
              </div>
            ) : (
              <form style={{ display: 'grid', gap: 12 }} onSubmit={submit} id="activate-form">
                <div className="field">
                  <label htmlFor="activate-name">Họ tên người được bảo hiểm</label>
                  <input
                    className="input"
                    id="activate-name"
                    value={form.name}
                    onChange={(event: any) => setForm((current) => ({ ...current, name: event.target.value }))}
                  />
                </div>
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="activate-id">CCCD / hộ chiếu</label>
                    <input
                      className="input"
                      id="activate-id"
                      value={form.idNumber}
                      onChange={(event: any) => setForm((current) => ({ ...current, idNumber: event.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="activate-phone">Số điện thoại</label>
                    <input
                      className="input"
                      id="activate-phone"
                      value={form.phone}
                      onChange={(event: any) => setForm((current) => ({ ...current, phone: event.target.value }))}
                    />
                  </div>
                </div>
                <button className="btn btn-lg" type="submit" id="activate-submit" disabled={busy}>
                  {busy ? 'Đang kích hoạt…' : 'Kích hoạt quyền lợi'}
                </button>
                <p className="adm-note">
                  Hồ sơ chỉ có hiệu lực sau khi được đơn vị bảo hiểm chấp thuận. Mỗi túi gạo tương ứng một suất; vui lòng
                  khai báo đúng thông tin người được bảo hiểm.
                </p>
              </form>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
