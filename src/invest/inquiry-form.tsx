// Form nhà đầu tư để lại thông tin. Lỗi hiện ngay tại ô sai; server kiểm tra lại toàn bộ.
import { ApiError, errorMessage } from '../lib/api.ts';
import { INVESTOR_LABELS, sendInquiry, type InvestProject } from '../services/invest.ts';

export function InquiryForm({ projects, projectId, privacyHref }: { projects: InvestProject[]; projectId: string; privacyHref: string }) {
  const [form, setForm] = React.useState<Record<string, any>>({ name: '', phone: '', email: '', company: '', investorType: '', projectId, message: '', website: '', consent: false });
  const [error, setError] = React.useState<{ field: string; text: string } | null>(null);
  const [state, setState] = React.useState<'idle' | 'sending' | 'sent'>('idle');
  const set = (key: string) => (event: any) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    if (error && error.field === key) setError(null);
  };

  const submit = async (event: any) => {
    event.preventDefault();
    if (state === 'sending') return;
    setState('sending');
    setError(null);
    try {
      await sendInquiry(form);
      setState('sent');
    } catch (e) {
      const field = (e instanceof ApiError && e.data && e.data.field) || '';
      setError({ field, text: errorMessage(e) });
      setState('idle');
      if (field) document.getElementById('iv-' + field)?.focus();
    }
  };

  if (state === 'sent') {
    return (
      <div className="iv-form iv-sent" role="status">
        <h3>Việt Cam đã nhận thông tin của bạn</h3>
        <p>Người phụ trách sẽ liên hệ qua số {form.phone}.</p>
      </div>
    );
  }

  const field = (key: string, label: string, control: any) => (
    <div className="iv-f">
      <label htmlFor={'iv-' + key}>{label}</label>
      {control}
      {error && error.field === key ? <span className="iv-err" id={'iv-err-' + key} role="alert">{error.text}</span> : null}
    </div>
  );
  const props = (key: string) => ({
    id: 'iv-' + key, value: form[key], onChange: set(key),
    'aria-invalid': error && error.field === key ? true : undefined, 'aria-describedby': error && error.field === key ? 'iv-err-' + key : undefined,
  });

  return (
    <form className="iv-form" onSubmit={submit} noValidate>
      <div className="iv-f2">
        {field('name', 'Họ và tên', <input {...props('name')} autoComplete="name" maxLength={100} />)}
        {field('phone', 'Số điện thoại', <input {...props('phone')} type="tel" autoComplete="tel" maxLength={20} />)}
        {field('email', 'Email (không bắt buộc)', <input {...props('email')} type="email" autoComplete="email" maxLength={160} />)}
        {field('company', 'Công ty, tổ chức (không bắt buộc)', <input {...props('company')} autoComplete="organization" maxLength={160} />)}
        {field('investorType', 'Bạn là', (
          <select {...props('investorType')}>
            <option value="">Chọn một mục</option>
            {Object.entries(INVESTOR_LABELS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select>
        ))}
        {field('projectId', 'Dự án quan tâm', (
          <select {...props('projectId')}>
            <option value="">Chưa chọn, muốn được tư vấn</option>
            {projects.map((p) => <option value={p.id} key={p.id}>{p.title}</option>)}
          </select>
        ))}
      </div>
      {field('message', 'Bạn muốn trao đổi điều gì (không bắt buộc)', <textarea {...props('message')} rows={3} maxLength={2000} />)}
      <div className="iv-trap" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} /></label></div>
      <div className="iv-f">
        <label className="iv-check">
          <input type="checkbox" id="iv-consent" checked={form.consent} onChange={set('consent')} />
          <span>Tôi đồng ý để Việt Cam dùng thông tin này để liên hệ, theo <a href={privacyHref} target="_blank" rel="noopener">chính sách bảo mật</a>.</span>
        </label>
        {error && error.field === 'consent' ? <span className="iv-err" role="alert">{error.text}</span> : null}
      </div>
      {error && !error.field ? <p className="iv-err" role="alert">{error.text}</p> : null}
      <button className="btn btn-lg" type="submit" disabled={state === 'sending'}>{state === 'sending' ? 'Đang gửi…' : 'Gửi thông tin'}</button>
    </form>
  );
}
