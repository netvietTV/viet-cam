// /kich-hoat — kích hoạt quyền lợi bảo hiểm.
//
//  - Không có ?code (khách mua ngoài, quét QR trên bao bì): bắt buộc đăng nhập; đăng ký theo Bản yêu cầu bảo hiểm
//    — chọn bảo hiểm, ảnh CCCD + số seri → form → xem trước → OTP (application-wizard.tsx). Mỗi seri dùng 1 lần.
//  - ?code=<mã suất riêng> (QR cũ in theo đơn hàng web): tra cứu / khai báo suất đó như trước.
//  - ?suat=<mã suất của đơn hàng web> (nút "Đăng ký bảo hiểm" ở trang đơn hàng / Bảo hiểm của tôi): cùng Bản yêu cầu
//    như trên nhưng bỏ bước chụp seri — Bản yêu cầu được ghi vào suất có sẵn của đơn.

import { ruleText } from '../../lib/insurance-rule.js';
import { ApplicationWizard } from './application-wizard.tsx';
import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { useStore } from '../../hooks/use-store.ts';
import { getSession, subscribeSession } from '../../features/auth/store.ts';
import { activatePolicy, fetchMyPolicies, fetchOrderSlot, lookupPolicy } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage, get } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import type { PageProps } from '../../types/index.ts';
import type { MyPolicy, PublicPolicy, PublicProgram } from '../../types/admin.ts';

const STATUS_LABEL: Record<string, string> = {
  issued: 'Chờ duyệt',
  activated: 'Đang hiệu lực',
  expired: 'Đã hết hạn',
  cancelled: 'Đã huỷ',
};

function BenefitList({ program }: { program: PublicProgram }) {
  const all = program.benefitMode === 'all' && program.benefits.length > 1;
  return (
    <div className="ka-benefits">
      <p className="ka-benefits-head">
        {all
          ? 'Mỗi suất được hưởng đồng thời ' + program.benefits.length + ' quyền lợi bảo hiểm'
          : program.benefits.length > 1 ? 'Chọn 1 trong ' + program.benefits.length + ' gói bảo hiểm' : 'Quyền lợi bảo hiểm'}
      </p>
      <ul>
        {program.benefits.map((benefit) => (
          <li key={benefit.title}>
            <Icon name={benefit.icon || 'shield-check'} size={18} />
            <span>{benefit.title}</span>
            {benefit.amount > 0 ? <b>{'đến ' + money(benefit.amount)}</b> : null}
          </li>
        ))}
      </ul>
      <p className="tiny muted">{ruleText(program.minOrderKg, program.minBagKg) + ' Hiệu lực ' + program.durationDays + ' ngày.'}</p>
    </div>
  );
}

function MyPolicyList({ policies }: { policies: MyPolicy[] }) {
  if (!policies.length) return null;
  return (
    <section className="card pad ka-mine" id="ka-mine">
      <b style={{ fontSize: 15 }}>Suất bảo hiểm bạn đã đăng ký</b>
      <ul>
        {policies.map((p) => (
          <li key={p.code}>
            <div>
              <b>{p.beneficiaryName}</b>
              <span className="tiny muted">
                {(p.relation === 'relative' ? 'Người thân' : 'Bản thân') + ' · CCCD ' + p.beneficiaryId + ' · mã ' + p.code + (p.serial ? ' · seri ' + p.serial : '')}
              </span>
            </div>
            <div className="ka-mine-right">
              <span className={'chip ' + (p.status === 'activated' ? 'chip-green' : p.status === 'issued' ? 'chip-amber' : '')}>
                {p.status === 'cancelled' && p.reviewNote ? 'Không được duyệt' : STATUS_LABEL[p.status] || p.status}
              </span>
              {p.expiresAt ? <span className="tiny muted">{'đến ' + formatDate(p.expiresAt)}</span> : null}
              {p.status === 'cancelled' && p.reviewNote ? <span className="tiny muted">{'Lý do: ' + p.reviewNote}</span> : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Mua ngoài (QR trên bao bì): đăng nhập → đăng ký theo Bản yêu cầu bảo hiểm (application-wizard.tsx). */
function PackagingActivate({ program }: { program: PublicProgram }) {
  const session = useStore(subscribeSession, getSession);
  const user = session.user;
  const [mine, setMine] = React.useState<MyPolicy[]>([]);
  const [account, setAccount] = React.useState({ name: '', phone: '', email: '' });

  const loadMine = () =>
    fetchMyPolicies()
      .then((r) => {
        setMine(r.policies);
        setAccount({ name: r.account.name || '', phone: r.account.phone || '', email: (user && user.email) || '' });
        return r;
      })
      .catch(() => null);

  React.useEffect(() => {
    if (user) loadMine();
  }, [user && user.id]);

  const next = '/kich-hoat';

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <section className="card pad" style={{ display: 'grid', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 18 }}>{program.name}</h2>
        </div>
        <BenefitList program={program} />
      </section>

      {!session.loaded ? (
        <LoadingRow text="Đang kiểm tra đăng nhập…" />
      ) : !user ? (
        <section className="card pad pa-cta" id="ka-login">
          <Icon name="lock-keyhole" size={28} />
          <h2>Đăng nhập để đăng ký</h2>
          <p>
            Suất bảo hiểm được gắn với tài khoản Việt Cam: bạn xem lại Giấy chứng nhận và các suất đã đăng ký bất cứ lúc nào.
            {ruleText(program.minOrderKg, program.minBagKg)} Mỗi số seri trên bao bì chỉ dùng được 01 lần.
          </p>
          <div className="dl-actions">
            <a className="btn" href={'/dang-nhap?next=' + encodeURIComponent(next)}>Đăng nhập</a>
            <a className="btn btn-outline" href={'/dang-ky?next=' + encodeURIComponent(next)}>Tạo tài khoản</a>
          </div>
        </section>
      ) : (
        <ApplicationWizard program={program} account={account} onDone={() => { toast('Đăng ký bảo hiểm thành công', 'ok'); loadMine(); }} />
      )}

      {user ? <MyPolicyList policies={mine} /> : null}
    </div>
  );
}

/** Đăng ký Bản yêu cầu cho một suất của đơn hàng web (?suat=MÃ SUẤT). */
function OrderSlotActivate({ code }: { code: string }) {
  const session = useStore(subscribeSession, getSession);
  const user = session.user;
  const slot = useLoad(async () => (user ? fetchOrderSlot(code) : null), [code, user && user.id]);
  const next = '/kich-hoat?suat=' + encodeURIComponent(code);
  if (!session.loaded) return <LoadingRow text="Đang kiểm tra đăng nhập…" />;
  if (!user) {
    return (
      <section className="card pad pa-cta" id="ka-login">
        <Icon name="lock-keyhole" size={28} />
        <h2>Đăng nhập để đăng ký bảo hiểm</h2>
        <p>Đăng nhập bằng tài khoản đã đặt đơn hàng để đăng ký người được bảo hiểm cho suất của đơn.</p>
        <div className="dl-actions">
          <a className="btn" href={'/dang-nhap?next=' + encodeURIComponent(next)}>Đăng nhập</a>
        </div>
      </section>
    );
  }
  if (slot.loading && !slot.data) return <LoadingRow text="Đang tải suất bảo hiểm…" />;
  if (slot.error) {
    return (
      <div className="notice" id="ka-slot-error">
        {slot.error} <a href="/tai-khoan?muc=bao-hiem">Xem Bảo hiểm của tôi</a>
      </div>
    );
  }
  if (!slot.data || !slot.data.program) return null;
  const { slot: s, program, account } = slot.data;
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <section className="card pad" style={{ display: 'grid', gap: 12 }} id="ka-slot">
        <div>
          <h2 style={{ fontSize: 18 }}>{program.name}</h2>
          <p className="tiny muted" style={{ marginTop: 4 }}>
            Đơn hàng <a href={'/don-hang/' + encodeURIComponent(s.orderCode)}><b>{s.orderCode}</b></a> · suất {s.seq} · mã {s.code}
            {s.status === 'issued' ? ' · có hiệu lực khi Việt Cam xác nhận đơn' : ''}
          </p>
        </div>
        <BenefitList program={program} />
      </section>
      <ApplicationWizard
        program={program}
        orderSlot={s}
        account={{ name: account.name || '', phone: account.phone || '', email: user.email || '' }}
        onDone={() => toast('Đăng ký bảo hiểm thành công', 'ok')}
      />
    </div>
  );
}

/** Mã suất riêng cấp theo đơn hàng web (luồng cũ). */
function PolicyActivate({ token, initial }: { token: string; initial: PublicPolicy }) {
  const [policy, setPolicy] = React.useState<PublicPolicy>(initial);
  const [form, setForm] = React.useState({ name: '', idNumber: '', phone: '' });
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const done = policy.status === 'activated';

  const submit = async (event: any) => {
    event.preventDefault();
    setError('');
    if (form.name.trim().length < 2) {
      setError('Vui lòng nhập họ tên người được bảo hiểm.');
      return;
    }
    setBusy(true);
    try {
      const result = await activatePolicy({ token, name: form.name.trim(), idNumber: form.idNumber.trim(), phone: form.phone.trim() });
      setPolicy(result.policy);
      toast('Kích hoạt quyền lợi bảo hiểm thành công', 'ok');
    } catch (activateError) {
      setError(errorMessage(activateError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card pad" style={{ display: 'grid', gap: 12 }}>
      <div className="notice">
        <b>{policy.programName}</b>
        <div className="tiny" style={{ marginTop: 4 }}>
          {'Mã suất ' + policy.code + ' · thời hạn ' + policy.durationDays + ' ngày'}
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
          </div>
        </div>
      ) : (
        <form style={{ display: 'grid', gap: 12 }} onSubmit={submit} id="activate-form">
          <div className="field">
            <label htmlFor="activate-name">Họ tên người được bảo hiểm</label>
            <input className="input" id="activate-name" value={form.name} onChange={(e: any) => setForm((c) => ({ ...c, name: e.target.value }))} />
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="activate-id">Số CCCD</label>
              <input className="input" id="activate-id" inputMode="numeric" value={form.idNumber} onChange={(e: any) => setForm((c) => ({ ...c, idNumber: e.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="activate-phone">Số điện thoại</label>
              <input className="input" id="activate-phone" type="tel" value={form.phone} onChange={(e: any) => setForm((c) => ({ ...c, phone: e.target.value }))} />
            </div>
          </div>
          {error ? <div className="form-error" id="activate-error">{error}</div> : null}
          <button className="btn btn-lg" type="submit" id="activate-submit" disabled={busy}>
            {busy ? 'Đang kích hoạt…' : 'Kích hoạt quyền lợi'}
          </button>
        </form>
      )}
    </div>
  );
}

export default function ActivatePage({ query }: PageProps) {
  const code = (query.code || '').trim();
  const slotCode = (query.suat || '').trim().toUpperCase();

  React.useEffect(() => {
    document.title = 'Kích hoạt bảo hiểm — Việt Cam';
  }, []);

  // Có ?code → mã suất riêng (QR cũ theo đơn web); không có → khai báo khi mua ngoài.
  const lookup = useLoad(async () => (code ? lookupPolicy({ token: code }) : null), [code]);
  const program = useLoad(async () => get<{ program: PublicProgram | null }>('/insurance/program'), []);
  // Chương trình có link đăng ký của đơn vị bảo hiểm → đưa khách thẳng tới đó, không qua form trên web.
  const registerUrl = (program.data && program.data.program && program.data.program.registerUrl) || '';
  React.useEffect(() => { if (registerUrl && !slotCode) location.replace(registerUrl); }, [registerUrl]);
  if (slotCode) {
    return (
      <div className="container page" style={{ maxWidth: 720 }}>
        <nav className="breadcrumb">
          <a href="/">Trang chủ</a> <span>/</span> <a href="/tai-khoan?muc=bao-hiem">Bảo hiểm của tôi</a> <span>/</span> <span>Đăng ký</span>
        </nav>
        <div style={{ display: 'grid', gap: 14 }}>
          <h1 style={{ fontSize: 22 }}>Đăng ký bảo hiểm</h1>
          <OrderSlotActivate code={slotCode} />
        </div>
      </div>
    );
  }
  if (registerUrl || (program.loading && !program.data)) {
    return (
      <div className="container page" style={{ maxWidth: 720 }}>
        <LoadingRow text="Đang mở trang đăng ký bảo hiểm…" />
        {registerUrl ? <p className="tiny muted" style={{ textAlign: 'center' }}>Nếu trang không tự mở, <a href={registerUrl} id="activate-register-link">bấm vào đây</a>.</p> : null}
      </div>
    );
  }

  return (
    <div className="container page" style={{ maxWidth: 720 }}>
      <nav className="breadcrumb">
        <a href="/">Trang chủ</a> <span>/</span> <a href="/bao-hiem">Mua gạo tặng bảo hiểm</a> <span>/</span> <span>Kích hoạt</span>
      </nav>
      <div style={{ display: 'grid', gap: 14 }}>
        <div>
          <h1 style={{ fontSize: 22 }}>Kích hoạt bảo hiểm</h1>
          <p className="tiny muted" style={{ marginTop: 4 }}>
            {code
              ? 'Tra cứu và khai báo người được bảo hiểm cho suất của bạn.'
              : 'Dành cho khách mua gạo Việt Cam tại cửa hàng, đại lý. Mua trên website thì bảo hiểm tự có hiệu lực khi đơn được xác nhận — xem tại trang đơn hàng.'}
          </p>
        </div>

        {code ? (
          <>
            {lookup.loading && !lookup.data ? <LoadingRow text="Đang tra cứu suất bảo hiểm…" /> : null}
            {lookup.error ? <div className="form-error" id="activate-error">{lookup.error}</div> : null}
            {lookup.data ? <PolicyActivate key={code} token={code} initial={lookup.data.policy} /> : null}
          </>
        ) : (
          <>
            {program.loading && !program.data ? <LoadingRow text="Đang tải chương trình…" /> : null}
            {program.error ? <div className="form-error">{program.error}</div> : null}
            {program.data && !program.data.program ? (
              <div className="notice" id="ka-paused">Chương trình tặng bảo hiểm hiện đang tạm dừng. Vui lòng quay lại sau.</div>
            ) : null}
            {program.data && program.data.program ? <PackagingActivate program={program.data.program} /> : null}
          </>
        )}
      </div>
    </div>
  );
}
