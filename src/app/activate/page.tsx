// /kich-hoat — kích hoạt quyền lợi bảo hiểm.
//
//  - Không có ?code (khách mua ngoài, quét QR trên bao bì): bắt buộc đăng nhập; thông tin lấy từ tài khoản,
//    khách bổ sung CCCD. Người được bảo hiểm là chủ tài khoản hoặc người thân. Mỗi CCCD tối đa
//    1 suất đang hiệu lực (server kiểm tra).
//  - ?code=<mã suất riêng> (QR cũ in theo đơn hàng web): tra cứu / khai báo suất đó như trước.

import { InsuredFields, checkInsured, emptyInsured, focusFirstInsuredError, insuredPayload } from '../../components/insured-form.tsx';
import type { InsuredInput } from '../../components/insured-form.tsx';
import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { useStore } from '../../hooks/use-store.ts';
import { getSession, subscribeSession } from '../../features/auth/store.ts';
import { activatePackaging, activatePolicy, fetchMyPolicies, lookupPolicy } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage, get } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { compressImage } from '../../lib/image-compress.ts';
import { money } from '../../lib/money.ts';
import type { PageProps } from '../../types/index.ts';
import type { MyPolicy, PublicPolicy, PublicProgram } from '../../types/admin.ts';

const STATUS_LABEL: Record<string, string> = {
  issued: 'Chờ duyệt',
  activated: 'Đang hiệu lực',
  expired: 'Đã hết hạn',
  cancelled: 'Đã huỷ',
};

/** Đoạn đồng ý — đổi câu chữ thì đổi CONSENT_VERSION ở server/lib/insurance.js. */
const CONSENT_TEXT =
  'Tôi xác nhận thông tin khai báo là chính xác, đã được người được bảo hiểm đồng ý, và đồng ý để Việt Cam chia sẻ ' +
  'các thông tin này cho đơn vị bảo hiểm nhằm cấp và giải quyết quyền lợi bảo hiểm.';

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
      <p className="tiny muted">{'Hiệu lực ' + program.durationDays + ' ngày kể từ khi kích hoạt.'}</p>
    </div>
  );
}

function MyPolicyList({ policies }: { policies: MyPolicy[] }) {
  if (!policies.length) return null;
  return (
    <section className="card pad ka-mine" id="ka-mine">
      <b style={{ fontSize: 15 }}>Suất bảo hiểm bạn đã gửi</b>
      <ul>
        {policies.map((p) => (
          <li key={p.code}>
            <div>
              <b>{p.beneficiaryName}</b>
              <span className="tiny muted">
                {(p.relation === 'relative' ? 'Người thân' : 'Bản thân') + ' · CCCD ' + p.beneficiaryId + ' · mã ' + p.code}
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

/** Mua ngoài: đăng nhập + CCCD. */
function PackagingActivate({ program }: { program: PublicProgram }) {
  const session = useStore(subscribeSession, getSession);
  const user = session.user;
  const [mine, setMine] = React.useState<MyPolicy[]>([]);
  const [form, setForm] = React.useState<InsuredInput>(() => emptyInsured('self'));
  const [errors, setErrors] = React.useState<Partial<Record<keyof InsuredInput, string>>>({});
  const [account, setAccount] = React.useState({ name: '', phone: '', email: '' });
  const [consent, setConsent] = React.useState(false);
  const [proof, setProof] = React.useState('');
  const [proofBusy, setProofBusy] = React.useState(false);
  const [place, setPlace] = React.useState('');
  const [error, setError] = React.useState('');
  const [field, setField] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<MyPolicy | null>(null);

  const loadMine = () =>
    fetchMyPolicies()
      .then((r) => {
        setMine(r.policies);
        setAccount({ name: r.account.name || '', phone: r.account.phone || '', email: (user && user.email) || '' });
        return r;
      })
      .catch(() => null);

  React.useEffect(() => {
    if (!user) return;
    loadMine().then((r) => {
      if (r) setForm((f) => (f.relation === 'self' ? { ...f, name: f.name || r.account.name, phone: f.phone || r.account.phone, email: f.email || (user && user.email) || '' } : f));
    });
  }, [user && user.id]);

  const pickRelation = (next: 'self' | 'relative') => {
    setError('');
    setField('');
    setErrors({});
    setForm(emptyInsured(next, account));
  };

  const submit = async (event: any) => {
    event.preventDefault();
    setError('');
    setField('');
    const found = checkInsured(form);
    setErrors(found);
    if (Object.keys(found).length) { setError(focusFirstInsuredError('ka', found)); return; }
    const jump = (id: string) => {
      const el = document.getElementById(id);
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); try { el.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
    };
    if (place.trim().length < 3) { setField('purchasePlace'); setError('Vui lòng ghi nơi bạn mua gạo (tên cửa hàng / đại lý, khu vực).'); jump('ka-place'); return; }
    if (!proof) { setField('proof'); setError('Vui lòng chụp ảnh túi gạo hoặc hoá đơn mua hàng.'); jump('ka-proof'); return; }
    if (!consent) { setField('consent'); setError('Vui lòng đánh dấu đồng ý chia sẻ thông tin cho đơn vị bảo hiểm.'); return; }
    setBusy(true);
    try {
      const result = await activatePackaging({ ...insuredPayload(form), consent: true, proof, purchasePlace: place.trim() });
      setDone(result.policy);
      setProof('');
      toast('Đã gửi đăng ký bảo hiểm', 'ok');
      loadMine();
    } catch (submitError: any) {
      setError(errorMessage(submitError));
      const f = submitError && submitError.data && submitError.data.field;
      if (f) {
        setField(f);
        if (f !== 'consent' && f !== 'proof' && f !== 'purchasePlace') {
          const errs = { [f]: errorMessage(submitError) };
          setErrors(errs);
          focusFirstInsuredError('ka', errs);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const next = '/kich-hoat';

  const pickProof = async (event: any) => {
    const file: File | undefined = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setProofBusy(true);
    try {
      setProof(await compressImage(file));
      if (field === 'proof') { setField(''); setError(''); }
    } catch (e) {
      toast(errorMessage(e), 'err');
    } finally {
      setProofBusy(false);
    }
  };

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
          <h2>Đăng nhập để kích hoạt</h2>
          <p>
            Suất bảo hiểm được gắn với tài khoản Việt Cam: thông tin của bạn được điền sẵn, bạn chỉ cần bổ sung số CCCD và
            xem lại các suất đã kích hoạt bất cứ lúc nào.
          </p>
          <div className="dl-actions">
            <a className="btn" href={'/dang-nhap?next=' + encodeURIComponent(next)}>Đăng nhập</a>
            <a className="btn btn-outline" href={'/dang-ky?next=' + encodeURIComponent(next)}>Tạo tài khoản</a>
          </div>
        </section>
      ) : done ? (
        <section className="card pad bt-paid" id="ka-done" role="status">
          <span className="bt-paid-icon" aria-hidden="true"><Icon name="check" size={30} /></span>
          <div>
            <b className="bt-paid-title">Đã gửi đăng ký — chờ Việt Cam duyệt</b>
            <p>{'Người được bảo hiểm: ' + done.beneficiaryName + ' (CCCD ' + done.beneficiaryId + ').'}</p>
            <p className="tiny muted">
              {'Mã suất: ' + done.code + '. Việt Cam sẽ kiểm tra ảnh mua hàng; khi được duyệt, bảo hiểm có hiệu lực từ lúc duyệt và '}
              bạn xem Giấy chứng nhận tại Tài khoản → Bảo hiểm của tôi. Trạng thái hiện ở danh sách bên dưới.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {done.hasCertificate ? (
                <a className="btn btn-sm" href={'/bao-hiem/giay-chung-nhan/' + encodeURIComponent(done.code)} id="ka-cert">Xem giấy chứng nhận</a>
              ) : null}
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => { setDone(null); pickRelation('relative'); setConsent(false); }}>
                Đăng ký túi gạo khác
              </button>
            </div>
          </div>
        </section>
      ) : (
        <form className="card pad" style={{ display: 'grid', gap: 12 }} onSubmit={submit} id="ka-form" noValidate>
          <b style={{ fontSize: 15 }}>Khai báo người được bảo hiểm</b>
          <InsuredFields idPrefix="ka" value={form} buyer={account} errors={errors} onChange={(next) => { setForm(next); setErrors({}); }} />
          <b style={{ fontSize: 15, marginTop: 4 }}>Bằng chứng mua hàng</b>
          <p className="tiny muted" style={{ margin: 0 }}>
            Mỗi túi gạo được 01 suất bảo hiểm. Vui lòng chụp rõ túi gạo Việt Cam bạn đã mua (hoặc hoá đơn). Việt Cam duyệt
            ảnh rồi mới kích hoạt bảo hiểm.
          </p>
          <div className="field">
            <label htmlFor="ka-place">Nơi mua *</label>
            <input className={'input' + (field === 'purchasePlace' ? ' ck-invalid' : '')} id="ka-place" maxLength={160} value={place}
              onChange={(e: any) => { setPlace(e.target.value); if (field === 'purchasePlace') setField(''); }}
              placeholder="VD: Tạp hoá Minh Anh, chợ Bà Chiểu, Bình Thạnh" />
          </div>
          <div className={'ka-proof' + (field === 'proof' ? ' err' : '')} id="ka-proof">
            {proof ? (
              <img src={proof} alt="Ảnh túi gạo / hoá đơn đã chọn" />
            ) : (
              <span className="ka-proof-empty"><Icon name="camera" size={26} />{proofBusy ? 'Đang xử lý ảnh…' : 'Chưa có ảnh'}</span>
            )}
            <label className="btn btn-outline btn-sm">
              <Icon name="camera" size={15} /> {proof ? 'Chụp / chọn ảnh khác' : 'Chụp hoặc chọn ảnh'}
              <input type="file" accept="image/*" capture="environment" id="ka-proof-input" onChange={pickProof} hidden />
            </label>
          </div>
          <label className={'ka-consent' + (field === 'consent' ? ' err' : '')}>
            <input type="checkbox" id="ka-consent" checked={consent} onChange={(e: any) => setConsent(e.target.checked)} />
            <span>{CONSENT_TEXT}</span>
          </label>
          {error ? <div className="form-error" id="ka-error" role="alert">{error}</div> : null}
          <button className="btn btn-lg" type="submit" id="ka-submit" disabled={busy}>
            {busy ? 'Đang gửi…' : 'Gửi đăng ký bảo hiểm'}
          </button>
          <p className="tiny muted">
            Mỗi túi gạo chỉ đăng ký 01 lần; mỗi số CCCD được tối đa 1 suất đang chờ duyệt hoặc đang hiệu lực. Khi suất hết hạn,
            bạn có thể đăng ký suất mới với túi gạo mua sau.
          </p>
        </form>
      )}

      {user ? <MyPolicyList policies={mine} /> : null}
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

  React.useEffect(() => {
    document.title = 'Kích hoạt bảo hiểm — Việt Cam';
  }, []);

  // Có ?code → mã suất riêng (QR cũ theo đơn web); không có → khai báo khi mua ngoài.
  const lookup = useLoad(async () => (code ? lookupPolicy({ token: code }) : null), [code]);
  const program = useLoad(async () => get<{ program: PublicProgram | null }>('/insurance/program'), []);
  // Chương trình có link đăng ký của đơn vị bảo hiểm → đưa khách thẳng tới đó, không qua form trên web.
  const registerUrl = (program.data && program.data.program && program.data.program.registerUrl) || '';
  React.useEffect(() => { if (registerUrl) location.replace(registerUrl); }, [registerUrl]);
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
