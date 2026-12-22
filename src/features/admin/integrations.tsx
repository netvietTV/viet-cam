// Phân hệ Cài đặt — Tích hợp API: chọn nhà cung cấp AI + nhập khoá API + chọn model để đọc ảnh CCCD / VNeID và
// số seri bao bì (luồng đăng ký bảo hiểm /kich-hoat). Khoá được mã hoá trên server, trang này chỉ thấy dạng che.
// "Kiểm tra khoá" lấy số dư + danh sách model từ Nexrall; "Thử đọc ảnh" chạy đúng cấu hình đang gõ (chưa cần lưu).

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import {
  checkAiModels, checkSms, fetchAiSettings, saveAiSettings, saveMailSettings, saveOtpChannel, saveSmsSettings, smsDeliveryStatus, testAiRead, testMail, testSms,
} from '../../services/admin.ts';
import type {
  AiModelRow, AiModelsResponse, AiProvider, AiSettingsInput, AiSettingsView, AiTestResponse, IntegrationsView, MailSettingsView, OtpChannel,
  SmsCheckResponse, SmsSettingsInput, SmsSettingsView,
} from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { compressForAi } from '../../lib/image-compress.ts';
import { canWrite } from '../../admin/perms.ts';
import { ModuleHead } from './ui.tsx';

const PROVIDERS: { key: AiProvider; label: string; desc: string }[] = [
  { key: 'nexrall', label: 'Nexrall (khuyên dùng)', desc: 'Một khoá dùng được nhiều model: Claude, GPT… Trừ tiền vào ví Nexrall theo lượt.' },
  { key: 'anthropic', label: 'Anthropic (Claude trực tiếp)', desc: 'Khoá sk-ant-… lấy tại console.anthropic.com.' },
  { key: 'off', label: 'Tắt', desc: 'Không dùng AI. Khách tự nhập (đọc mã QR trên CCCD ở điện thoại khách vẫn chạy).' },
];

const ANTHROPIC_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];

const PROVIDER_NAME: Record<string, string> = { nexrall: 'Nexrall', anthropic: 'Anthropic', off: 'Đang tắt' };

interface FormState {
  provider: AiProvider;
  idModel: string;
  serialModel: string;
  baseUrl: string;
  nexrallKey: string;
  nexrallClear: boolean;
  anthropicKey: string;
  anthropicClear: boolean;
}

function initialForm(ai: AiSettingsView): FormState {
  return {
    provider: (ai.provider || (ai.active.provider !== 'off' ? ai.active.provider : 'nexrall')) as AiProvider,
    idModel: ai.idModel,
    serialModel: ai.serialModel,
    baseUrl: ai.nexrall.baseUrl,
    nexrallKey: '',
    nexrallClear: false,
    anthropicKey: '',
    anthropicClear: false,
  };
}

function toInput(form: FormState): AiSettingsInput {
  return {
    provider: form.provider,
    idModel: form.idModel.trim(),
    serialModel: form.serialModel.trim(),
    nexrall: { baseUrl: form.baseUrl.trim(), newApiKey: form.nexrallKey.trim() || undefined, clearKey: form.nexrallClear || undefined },
    anthropic: { newApiKey: form.anthropicKey.trim() || undefined, clearKey: form.anthropicClear || undefined },
  };
}

const usd = (value: number | null | undefined, digits = 2) =>
  typeof value === 'number' ? '$' + value.toFixed(digits) : '—';

function StatusPanel({ ai }: { ai: AiSettingsView }) {
  const on = ai.active.provider !== 'off';
  return (
    <section className="adm-panel">
      <div className="adm-panel-head"><h2>AI đọc ảnh CCCD &amp; số seri</h2></div>
      <div style={{ padding: '12px 16px', display: 'grid', gap: 6 }}>
        <div>
          {on
            ? <span className="chip chip-green" id="ai-status">Đang bật · {PROVIDER_NAME[ai.active.provider]}</span>
            : <span className="chip chip-grey" id="ai-status">Đang tắt</span>}
          {ai.active.source === 'env' ? <span className="tiny muted" style={{ marginLeft: 8 }}>(dùng khoá trong biến môi trường máy chủ)</span> : null}
        </div>
        {on ? (
          <div className="tiny">
            Đọc CCCD / VNeID: <b>{ai.active.idModel}</b> · Đọc số seri: <b>{ai.active.serialModel}</b>
          </div>
        ) : (
          <div className="tiny muted">
            Khách vẫn đăng ký được: điện thoại khách tự đọc mã QR trên CCCD gắn chip; ảnh không có QR và số seri thì khách tự gõ.
          </div>
        )}
        {ai.updatedAt ? <div className="tiny muted">Cập nhật {formatDate(ai.updatedAt, true)} bởi {ai.updatedBy || '—'}.</div> : null}
      </div>
    </section>
  );
}

function KeyField({
  id, label, info, value, clear, placeholder, disabled, onChange, onClear, help,
}: {
  id: string; label: string; info: { set: boolean; masked: string; broken: boolean }; value: string; clear: boolean;
  placeholder: string; disabled: boolean; onChange: (v: string) => void; onClear: (v: boolean) => void; help?: any;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        className="input"
        id={id}
        // Không dùng type="password": trình quản lý mật khẩu của trình duyệt sẽ coi ô bên cạnh (tên model) là
        // "tên đăng nhập" và tự điền email vào đó. Ô chữ thường + che ký tự bằng CSS tránh được việc này.
        type="text"
        name={id + '-nx'}
        autoComplete="off"
        data-lpignore="true"
        data-1p-ignore="true"
        style={{ WebkitTextSecurity: 'disc' } as any}
        spellCheck={false}
        disabled={disabled || clear}
        value={value}
        placeholder={info.set ? 'Đã lưu ' + info.masked + ' — để trống nếu giữ nguyên' : placeholder}
        onChange={(event: any) => onChange(event.target.value)}
      />
      {info.broken ? <div className="form-error" style={{ marginTop: 4 }}>Khoá đã lưu không giải mã được (có thể do đổi APP_SESSION_SECRET) — nhập lại khoá.</div> : null}
      {info.set && !disabled ? (
        <label className="tiny" style={{ display: 'inline-flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
          <input type="checkbox" checked={clear} onChange={(event: any) => onClear(event.target.checked)} /> Xoá khoá đã lưu
        </label>
      ) : null}
      {help ? <div className="tiny muted" style={{ marginTop: 4 }}>{help}</div> : null}
    </div>
  );
}

function ModelField({
  id, label, value, placeholder, options, disabled, onChange,
}: {
  id: string; label: string; value: string; placeholder: string; options: { id: string; label: string }[];
  disabled: boolean; onChange: (v: string) => void;
}) {
  const listId = id + '-list';
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        className="input"
        id={id}
        list={listId}
        name={id + '-nx'}
        autoComplete="off"
        data-lpignore="true"
        data-1p-ignore="true"
        spellCheck={false}
        disabled={disabled}
        value={value}
        placeholder={placeholder}
        onChange={(event: any) => onChange(event.target.value)}
      />
      <datalist id={listId}>
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </datalist>
    </div>
  );
}

function modelLabel(m: AiModelRow): string {
  return m.name + (m.provider ? ' (' + m.provider + ')' : '') + (m.priceLabel ? ' · ' + m.priceLabel : '');
}

// Danh sách model chat của Nexrall theo tài liệu (gợi ý khi chưa bấm "Kiểm tra khoá"; danh sách thật lấy từ GET /models).
const NEXRALL_MODELS = [
  'gpt-4.1', 'gpt-4o-mini', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5', 'gpt-5.4-mini', 'gpt-5.4',
  'gpt-6-luna', 'gpt-6-sol', 'gpt-5.6-luna', 'gpt-5.6-terra', 'gpt-5.6-sol', 'qwen3.7-max', 'glm-5.3',
];

function SettingsForm({ ai, onSaved }: { ai: AiSettingsView; onSaved: (ai: AiSettingsView) => void }) {
  const editable = canWrite('tich-hop');
  const [form, setForm] = React.useState<FormState>(() => initialForm(ai));
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const [checking, setChecking] = React.useState(false);
  const [check, setCheck] = React.useState<AiModelsResponse | null>(null);
  const set = (patch: Partial<FormState>) => setForm((current) => ({ ...current, ...patch }));

  React.useEffect(() => { setForm(initialForm(ai)); }, [ai.updatedAt]);

  const defaults = form.provider === 'anthropic' ? ai.defaults.anthropic : ai.defaults.nexrall;
  const options = form.provider === 'anthropic'
    ? ANTHROPIC_MODELS.map((id) => ({ id, label: id }))
    : (check && check.models && check.models.length
      ? check.models.filter((m) => m.vision !== false).map((m) => ({ id: m.id, label: modelLabel(m) }))
      : NEXRALL_MODELS.map((id) => ({ id, label: id })));

  const save = async () => {
    setError('');
    setSaving(true);
    try {
      const res = await saveAiSettings(toInput(form));
      toast('Đã lưu cài đặt AI', 'ok');
      onSaved(res.ai);
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  const runCheck = async () => {
    setChecking(true);
    setCheck(null);
    try {
      setCheck(await checkAiModels(toInput(form)));
    } catch (checkError) {
      setCheck({ ok: false, error: errorMessage(checkError) });
    } finally {
      setChecking(false);
    }
  };

  return (
    <section className="adm-panel">
      <div className="adm-panel-head"><h2>Nhà cung cấp &amp; khoá API</h2></div>
      <div style={{ padding: '12px 16px' }}>
        <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
          {PROVIDERS.map((p) => (
            <label key={p.key} className="ai-provider" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: editable ? 'pointer' : 'default' }}>
              <input
                type="radio"
                name="ai-provider"
                id={'ai-provider-' + p.key}
                disabled={!editable}
                checked={form.provider === p.key}
                onChange={() => { set({ provider: p.key }); setCheck(null); }}
                style={{ marginTop: 3 }}
              />
              <span><b>{p.label}</b><br /><span className="tiny muted">{p.desc}</span></span>
            </label>
          ))}
        </div>

        {form.provider === 'nexrall' ? (
          <>
            <KeyField
              id="ai-nexrall-key"
              label="Khoá API Nexrall"
              info={ai.nexrall.key}
              value={form.nexrallKey}
              clear={form.nexrallClear}
              placeholder="nx_live_…"
              disabled={!editable}
              onChange={(v) => set({ nexrallKey: v })}
              onClear={(v) => set({ nexrallClear: v })}
              help={ai.env.nexrall && !ai.nexrall.key.set ? 'Máy chủ đã có NEXRALL_API_KEY — để trống sẽ dùng khoá đó.' : 'Khoá có dạng nx_live_…, tạo trong tài khoản Nexrall.'}
            />
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              <button className="btn btn-ghost btn-sm" type="button" id="ai-check" disabled={!editable || checking} onClick={runCheck}>
                <Icon name="plug-zap" size={15} /> {checking ? 'Đang kiểm tra…' : 'Kiểm tra khoá & tải danh sách model'}
              </button>
            </div>
            {check ? (
              check.ok ? (
                <div className="tiny" id="ai-check-result" style={{ marginBottom: 12, padding: '8px 10px', borderRadius: 8, background: 'var(--green-soft, #ecfdf3)' }}>
                  ✓ Khoá hợp lệ{check.account && check.account.name ? ' · ' + check.account.name : ''}
                  {check.account ? ' · Số dư ' + usd(check.account.balanceUsd) + ' · Tháng này đã dùng ' + usd(check.account.monthSpendUsd) : ''}
                  {check.models ? ' · ' + check.models.length + ' model chat' : ''}
                  {check.modelsError ? <div className="form-error">Không tải được danh sách model: {check.modelsError}</div> : null}
                  {check.note ? <div>{check.note}</div> : null}
                </div>
              ) : <div className="form-error" id="ai-check-result" style={{ marginBottom: 12 }}>{check.error}</div>
            ) : null}
            <details style={{ marginBottom: 12 }}>
              <summary className="tiny muted" style={{ cursor: 'pointer' }}>Nâng cao: địa chỉ API</summary>
              <div className="field" style={{ marginTop: 8 }}>
                <label htmlFor="ai-nexrall-url">Địa chỉ API Nexrall</label>
                <input className="input" id="ai-nexrall-url" disabled={!editable} value={form.baseUrl} onChange={(event: any) => set({ baseUrl: event.target.value })} />
              </div>
            </details>
          </>
        ) : null}

        {form.provider === 'anthropic' ? (
          <KeyField
            id="ai-anthropic-key"
            label="Khoá API Anthropic"
            info={ai.anthropic.key}
            value={form.anthropicKey}
            clear={form.anthropicClear}
            placeholder="sk-ant-…"
            disabled={!editable}
            onChange={(v) => set({ anthropicKey: v })}
            onClear={(v) => set({ anthropicClear: v })}
            help={ai.env.anthropic && !ai.anthropic.key.set ? 'Máy chủ đã có ANTHROPIC_API_KEY — để trống sẽ dùng khoá đó.' : 'Tạo tại console.anthropic.com → API Keys (cần nạp credit).'}
          />
        ) : null}

        {form.provider !== 'off' ? (
          <div className="grid-2">
            <ModelField
              id="ai-id-model"
              label="Model đọc CCCD / VNeID"
              value={form.idModel}
              placeholder={'Mặc định: ' + defaults}
              options={options}
              disabled={!editable}
              onChange={(v) => set({ idModel: v })}
            />
            <ModelField
              id="ai-serial-model"
              label="Model đọc số seri"
              value={form.serialModel}
              placeholder={'Mặc định: giống model đọc CCCD'}
              options={options}
              disabled={!editable}
              onChange={(v) => set({ serialModel: v })}
            />
          </div>
        ) : null}
        {form.provider !== 'off' ? (
          <div className="tiny muted" style={{ marginBottom: 10 }}>
            Model phải đọc được ảnh. Đã thử qua Nexrall: gpt-4.1 đọc đúng cả CCCD lẫn số seri (khoảng 40–100₫/ảnh); gpt-4o-mini cũng đúng nhưng đắt hơn; gpt-5.4-mini hay đọc thiếu số seri.
            Bấm "Thử đọc ảnh" bên dưới để so trước khi lưu.
          </div>
        ) : null}

        {error ? <div className="form-error" id="ai-save-error">{error}</div> : null}
        {editable ? (
          <button className="btn" type="button" id="ai-save" disabled={saving} onClick={save} style={{ marginTop: 6 }}>
            {saving ? 'Đang lưu…' : 'Lưu cài đặt'}
          </button>
        ) : <div className="tiny muted">Tài khoản của bạn chỉ được xem mục này.</div>}

        <TestPanel form={form} editable={editable} />
      </div>
    </section>
  );
}

const ID_LABELS: [string, string][] = [['name', 'Họ tên'], ['idNumber', 'Số CCCD'], ['dob', 'Ngày sinh'], ['gender', 'Giới tính'], ['address', 'Địa chỉ']];

function TestPanel({ form, editable }: { form: FormState; editable: boolean }) {
  const [kind, setKind] = React.useState<'id' | 'serial'>('id');
  const [busy, setBusy] = React.useState(false);
  const [preview, setPreview] = React.useState('');
  const [out, setOut] = React.useState<AiTestResponse | null>(null);
  const [error, setError] = React.useState('');
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  if (form.provider === 'off' || !editable) return null;

  const pick = async (event: any) => {
    const file: File | undefined = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    setOut(null);
    setBusy(true);
    try {
      const image = await compressForAi(file);
      setPreview(image);
      setOut(await testAiRead(kind, image, toInput(form)));
    } catch (testError) {
      setError(errorMessage(testError));
    } finally {
      setBusy(false);
    }
  };

  const result = out && out.ok ? out.result : null;
  return (
    <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line, #eee)' }}>
      <h3 style={{ fontSize: 15, marginBottom: 6 }}>Thử đọc ảnh</h3>
      <p className="tiny muted" style={{ marginBottom: 8 }}>
        Dùng đúng cấu hình đang chọn ở trên (chưa cần lưu). Mỗi lần thử bị tính phí như một lượt khách dùng. Ảnh không được lưu.
      </p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="input" id="ai-test-kind" style={{ width: 'auto' }} value={kind} onChange={(event: any) => { setKind(event.target.value); setOut(null); }}>
          <option value="id">Ảnh CCCD / VNeID</option>
          <option value="serial">Ảnh số seri bao bì</option>
        </select>
        <button className="btn btn-ghost btn-sm" type="button" id="ai-test-pick" disabled={busy} onClick={() => inputRef.current && inputRef.current.click()}>
          <Icon name="image-up" size={15} /> {busy ? 'Đang đọc…' : 'Chọn ảnh để thử'}
        </button>
        <input ref={inputRef} type="file" accept="image/*" id="ai-test-file" hidden onChange={pick} />
      </div>
      {error ? <div className="form-error" style={{ marginTop: 8 }}>{error}</div> : null}
      {out ? (
        <div className="ai-test-out" id="ai-test-out" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 10 }}>
          {preview ? <img src={preview} alt="" style={{ width: 160, maxHeight: 160, objectFit: 'contain', borderRadius: 8, border: '1px solid var(--line, #eee)' }} /> : null}
          <div style={{ flex: 1, minWidth: 220 }}>
            {!out.ok ? <div className="form-error">{out.error}</div> : null}
            {out.ok && !result ? <div className="form-error">AI không đọc được thông tin trên ảnh này.</div> : null}
            {out.ok && result && out.kind === 'serial' ? <div>Số seri: <b style={{ fontFamily: 'monospace', fontSize: 16 }}>{result}</b></div> : null}
            {out.ok && result && out.kind === 'id' ? (
              <table className="tbl" style={{ fontSize: 13 }}>
                <tbody>
                  {ID_LABELS.map(([key, label]) => (
                    <tr key={key}><td className="muted" style={{ width: 90 }}>{label}</td><td>{result[key] || <span className="muted">(trống)</span>}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            {out.meta && out.meta.model ? (
              <div className="tiny muted" style={{ marginTop: 6 }}>
                Model {out.meta.model} · {((out.meta.latencyMs || 0) / 1000).toFixed(1)} giây
                {typeof out.meta.chargeUsd === 'number' ? ' · phí $' + out.meta.chargeUsd.toFixed(5) : ''}
              </div>
            ) : null}
            {out.meta && out.meta.raw ? (
              <details style={{ marginTop: 4 }}>
                <summary className="tiny muted" style={{ cursor: 'pointer' }}>Câu trả lời gốc của AI</summary>
                <pre className="tiny" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 200, overflow: 'auto' }}>{out.meta.raw}</pre>
              </details>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

const SMS_MODE_LABEL: Record<string, string> = {
  live: 'Đang gửi thật', sandbox: 'Chế độ thử (không gửi thật)', dev: 'Chạy thử ở máy (không gửi)', off: 'Chưa cấu hình',
};

function SmsPanel({ sms, onSaved }: { sms: SmsSettingsView; onSaved: (v: IntegrationsView) => void }) {
  const editable = canWrite('tich-hop');
  const init = () => ({ apiKey: '', secretKey: '', clearKeys: false, brandname: sms.brandname, template: sms.template, sandbox: sms.sandbox });
  const [form, setForm] = React.useState(init);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const [checking, setChecking] = React.useState(false);
  const [check, setCheck] = React.useState<SmsCheckResponse | null>(null);
  const [phone, setPhone] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [sent, setSent] = React.useState<{ ok: boolean; mode: string; code: string; content: string; error: string } | null>(null);
  const [delivery, setDelivery] = React.useState<{ state: string; network: string; price: number } | null>(null);
  const set = (patch: Partial<ReturnType<typeof init>>) => setForm((f) => ({ ...f, ...patch }));
  React.useEffect(() => { setForm(init()); }, [sms.updatedAt]);

  const input = (): SmsSettingsInput => ({
    newApiKey: form.apiKey.trim() || undefined,
    newSecretKey: form.secretKey.trim() || undefined,
    clearKeys: form.clearKeys || undefined,
    brandname: form.brandname.trim(),
    template: form.template.trim(),
    sandbox: form.sandbox,
  });
  const isTrial = form.brandname.trim().toLowerCase() === 'baotrixemay';
  const template = form.template.trim() || (isTrial ? sms.defaults.baotrixemay : sms.defaults.template);
  const preview = template.replace('{code}', '123456');
  const brands = check && check.ok && check.brandnames ? check.brandnames : [];
  const brandMissing = brands.length > 0 && !!form.brandname.trim() && !brands.some((b) => b.name.toLowerCase() === form.brandname.trim().toLowerCase());

  const pickBrand = (name: string) => {
    const trial = name.toLowerCase() === 'baotrixemay';
    set({ brandname: name, template: trial ? sms.defaults.baotrixemay : (form.template === sms.defaults.baotrixemay ? '' : form.template) });
  };

  const runCheck = async () => {
    setChecking(true); setCheck(null); setError('');
    try {
      const r = await checkSms(input());
      setCheck(r);
      // Brandname đang nhập không có trong tài khoản eSMS → chọn brandname đầu tiên của tài khoản.
      const names = r.ok && r.brandnames ? r.brandnames.map((b) => b.name.toLowerCase()) : [];
      if (r.ok && r.brandnames && r.brandnames.length && !names.includes(form.brandname.trim().toLowerCase())) pickBrand(r.brandnames[0].name);
    } catch (e) { setCheck({ ok: false, error: errorMessage(e) }); } finally { setChecking(false); }
  };
  const save = async () => {
    setSaving(true); setError('');
    try {
      const r = await saveSmsSettings({ ...input(), template: form.template.trim() || (isTrial ? sms.defaults.baotrixemay : '') });
      toast('Đã lưu cài đặt eSMS', 'ok');
      onSaved(r);
    } catch (e) { setError(errorMessage(e)); } finally { setSaving(false); }
  };
  const sendTest = async () => {
    setSending(true); setSent(null); setDelivery(null);
    const cfg = { ...input(), template };
    let r: any;
    try { r = await testSms(phone, cfg); setSent(r); } catch (e) { setSent({ ok: false, mode: '', code: '', content: '', error: errorMessage(e) }); } finally { setSending(false); }
    // eSMS "nhận lệnh" chưa có nghĩa là tin đến máy — hỏi trạng thái phát tin vài lần (nhà mạng trả kết quả sau vài giây).
    if (!r || !r.ok || r.mode !== 'live' || !r.smsId) return;
    setDelivery({ state: 'pending', network: '', price: 0 });
    for (let i = 0; i < 8; i++) {
      await new Promise((ok) => setTimeout(ok, 4000));
      try {
        const st = await smsDeliveryStatus(r.smsId, cfg);
        setDelivery(st);
        if (st.state !== 'pending') return;
      } catch { /* thử lại lần sau */ }
    }
  };

  const secretField = (id: string, label: string, value: string, info: { set: boolean; masked: string; broken: boolean }, onChange: (v: string) => void) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input className="input" id={id} type="text" name={id + '-nx'} autoComplete="off" data-lpignore="true" data-1p-ignore="true"
        style={{ WebkitTextSecurity: 'disc' } as any} spellCheck={false} disabled={!editable || form.clearKeys} value={value}
        placeholder={info.set ? 'Đã lưu ' + info.masked + ' — để trống nếu giữ nguyên' : 'Dán từ esms.vn → Quản lý API'}
        onChange={(e: any) => onChange(e.target.value)} />
      {info.broken ? <div className="form-error" style={{ marginTop: 4 }}>Khoá đã lưu không giải mã được — nhập lại.</div> : null}
    </div>
  );

  return (
    <section className="adm-panel">
      <div className="adm-panel-head"><h2>eSMS — tin nhắn mã OTP</h2></div>
      <div style={{ padding: '12px 16px' }}>
        <div style={{ marginBottom: 12 }}>
          <span className={'chip ' + (sms.active.mode === 'live' ? 'chip-green' : sms.active.mode === 'off' ? 'chip-grey' : 'chip-blue')} id="sms-status">
            {SMS_MODE_LABEL[sms.active.mode]}{sms.active.brandname ? ' · ' + sms.active.brandname : ''}
          </span>
          {sms.active.source === 'env' ? <span className="tiny muted" style={{ marginLeft: 8 }}>(dùng biến môi trường máy chủ)</span> : null}
          {sms.active.mode === 'off' ? <div className="tiny muted" style={{ marginTop: 6 }}>Chưa cấu hình: khách không nhận được mã OTP nên chưa đăng ký bảo hiểm qua QR bao bì được.</div> : null}
        </div>

        <div className="grid-2">
          {secretField('sms-api-key', 'ApiKey', form.apiKey, sms.apiKey, (v) => set({ apiKey: v }))}
          {secretField('sms-secret-key', 'SecretKey', form.secretKey, sms.secretKey, (v) => set({ secretKey: v }))}
        </div>
        {(sms.apiKey.set || sms.secretKey.set) && editable ? (
          <label className="tiny" style={{ display: 'inline-flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
            <input type="checkbox" checked={form.clearKeys} onChange={(e: any) => set({ clearKeys: e.target.checked })} /> Xoá khoá đã lưu
          </label>
        ) : null}
        <div style={{ marginBottom: 12 }}>
          <button className="btn btn-ghost btn-sm" type="button" id="sms-check" disabled={!editable || checking} onClick={runCheck}>
            <Icon name="plug-zap" size={15} /> {checking ? 'Đang kiểm tra…' : 'Kiểm tra khoá & lấy brandname'}
          </button>
        </div>
        {check ? (
          check.ok ? (
            <div className="tiny" id="sms-check-result" style={{ marginBottom: 12, padding: '8px 10px', borderRadius: 8, background: 'var(--green-soft, #ecfdf3)' }}>
              ✓ Khoá hợp lệ · Số dư {(check.balance || 0).toLocaleString('vi-VN')}₫ · Brandname: {brands.length ? brands.map((b) => b.name).join(', ') : '(chưa có)'}
            </div>
          ) : <div className="form-error" id="sms-check-result" style={{ marginBottom: 12 }}>{check.error}</div>
        ) : null}

        <div className="grid-2">
          <div className="field">
            <label htmlFor="sms-brandname">Brandname</label>
            <input className="input" id="sms-brandname" list="sms-brandname-list" autoComplete="off" disabled={!editable} value={form.brandname}
              placeholder="VD: VIETCAM" onChange={(e: any) => pickBrand(e.target.value)} />
            <datalist id="sms-brandname-list">{brands.map((b) => <option key={b.name} value={b.name} />)}</datalist>
            {brandMissing ? (
              <div className="form-error" id="sms-brand-missing" style={{ marginTop: 4 }}>
                Tài khoản eSMS chưa có brandname “{form.brandname.trim()}” — chỉ có: {brands.map((b) => b.name).join(', ')}.
              </div>
            ) : <div className="tiny muted" style={{ marginTop: 4 }}>Phải là brandname đã được eSMS duyệt cho tài khoản này.</div>}
          </div>
          <div className="field">
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 28 }}>
              <input type="checkbox" id="sms-sandbox" disabled={!editable} checked={form.sandbox} onChange={(e: any) => set({ sandbox: e.target.checked })} />
              Chế độ thử của eSMS (không gửi tin thật, không tính phí)
            </label>
            {form.sandbox ? (
              <div className="tiny" style={{ color: 'var(--amber-700, #b54708)', marginTop: 4 }}>
                Đang bật: khách KHÔNG nhận được mã OTP nên không đăng ký được. Tài khoản nhân viên thấy mã ngay trên màn hình để chạy thử.
              </div>
            ) : null}
          </div>
        </div>
        {isTrial ? (
          <div className="notice tiny" style={{ marginBottom: 10 }}>
            "Baotrixemay" là brandname <b>dùng thử</b> eSMS cấp sẵn: tin gửi đi mang tên Baotrixemay và chỉ gửi được đúng mẫu thử của eSMS.
            Dùng để chạy thử; khi Việt Cam đăng ký xong brandname riêng (vd. VIETCAM) và mẫu tin OTP thì đổi lại ở đây.
          </div>
        ) : null}
        <div className="field">
          <label htmlFor="sms-template">Mẫu tin OTP <span className="tiny muted">({'{code}'} = mã 6 số; phải trùng mẫu đã đăng ký với eSMS)</span></label>
          <input className="input" id="sms-template" disabled={!editable || isTrial} value={isTrial ? sms.defaults.baotrixemay : form.template}
            placeholder={sms.defaults.template} onChange={(e: any) => set({ template: e.target.value })} />
          <div className="tiny muted" style={{ marginTop: 4 }}>Khách nhận: “{preview}”</div>
        </div>

        {error ? <div className="form-error" id="sms-save-error">{error}</div> : null}
        {editable ? (
          <button className="btn" type="button" id="sms-save" disabled={saving} onClick={save} style={{ marginTop: 6 }}>{saving ? 'Đang lưu…' : 'Lưu cài đặt eSMS'}</button>
        ) : null}

        {editable ? (
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line, #eee)' }}>
            <h3 style={{ fontSize: 15, marginBottom: 6 }}>Gửi tin thử</h3>
            <p className="tiny muted" style={{ marginBottom: 8 }}>Gửi một tin OTP mẫu bằng cấu hình đang nhập (chưa cần lưu). Tính phí như tin thật, trừ khi bật chế độ thử.</p>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <input className="input" id="sms-test-phone" style={{ maxWidth: 200 }} inputMode="tel" placeholder="Số điện thoại nhận" value={phone} onChange={(e: any) => setPhone(e.target.value)} />
              <button className="btn btn-ghost btn-sm" type="button" id="sms-test" disabled={sending || !phone.trim()} onClick={sendTest}>
                <Icon name="send" size={15} /> {sending ? 'Đang gửi…' : 'Gửi tin thử'}
              </button>
            </div>
            {sent ? (
              sent.ok
                ? <div className="tiny" id="sms-test-result" style={{ marginTop: 8 }}>
                    ✓ {sent.mode === 'sandbox' ? 'eSMS nhận yêu cầu (chế độ thử — không gửi thật)' : 'eSMS đã nhận lệnh gửi'}: “{sent.content}”
                    {delivery ? (
                      <div id="sms-test-delivery" style={{ marginTop: 6, fontWeight: 600, color: delivery.state === 'failed' ? 'var(--red-600, #d92d20)' : delivery.state === 'delivered' ? 'var(--green-700, #027a48)' : undefined }}>
                        {delivery.state === 'pending' ? 'Đang chờ nhà mạng báo kết quả phát tin…'
                          : delivery.state === 'delivered' ? '✓ Tin đã đến máy' + (delivery.network ? ' (' + delivery.network + ')' : '')
                          : '✗ Nhà mạng' + (delivery.network ? ' ' + delivery.network : '') + ' KHÔNG phát tin (không bị trừ tiền).'
                            + (isTrial ? ' Brandname thử Baotrixemay của eSMS thường chỉ phát tới số điện thoại đã đăng ký tài khoản eSMS — thử bằng số đó, hoặc đăng ký brandname riêng (VIETCAM) với eSMS.' : ' Kiểm tra brandname và mẫu tin đã được eSMS duyệt cho nhà mạng này chưa.')}
                      </div>
                    ) : null}
                  </div>
                : <div className="form-error" id="sms-test-result" style={{ marginTop: 8 }}>{sent.error}</div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- Kênh gửi mã OTP + Gmail

function OtpChannelPanel({ view, onSaved }: { view: IntegrationsView; onSaved: (v: IntegrationsView) => void }) {
  const editable = canWrite('tich-hop');
  const [channel, setChannel] = React.useState<OtpChannel>(view.otp.channel);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  React.useEffect(() => { setChannel(view.otp.channel); }, [view.otp.channel]);
  const save = async () => {
    setSaving(true); setError('');
    try { const r = await saveOtpChannel(channel); toast('Đã đổi kênh gửi mã OTP', 'ok'); onSaved(r); } catch (e) { setError(errorMessage(e)); } finally { setSaving(false); }
  };
  const options: { key: OtpChannel; label: string; desc: string }[] = [
    { key: 'sms', label: 'Tin nhắn SMS (eSMS)', desc: 'Gửi mã tới số điện thoại Bên mua bảo hiểm. Cần brandname đã được duyệt.' },
    { key: 'email', label: 'Email (Gmail)', desc: 'Gửi mã tới email Bên mua khai trong Bản yêu cầu (không có thì email tài khoản). Dùng tạm khi chưa có brandname.' },
  ];
  return (
    <section className="adm-panel">
      <div className="adm-panel-head"><h2>Kênh gửi mã OTP đăng ký bảo hiểm</h2></div>
      <div style={{ padding: '12px 16px' }}>
        <div className="grid-2" style={{ marginBottom: 12 }}>
          {options.map((o) => (
            <label key={o.key} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', border: '1px solid var(--line, #e7e5e4)', borderRadius: 10, cursor: editable ? 'pointer' : 'default' }}>
              <input type="radio" name="otp-channel" id={'otp-channel-' + o.key} disabled={!editable} checked={channel === o.key} onChange={() => setChannel(o.key)} style={{ marginTop: 3 }} />
              <span style={{ display: 'block' }}><b>{o.label}</b>{view.otp.channel === o.key ? <span className="chip chip-green" style={{ marginLeft: 6, display: 'inline-flex', verticalAlign: 'middle' }}>Đang dùng</span> : null}<span className="tiny muted" style={{ display: 'block', marginTop: 4 }}>{o.desc}</span></span>
            </label>
          ))}
        </div>
        {error ? <div className="form-error" id="otp-channel-error" style={{ marginBottom: 8 }}>{error}</div> : null}
        {editable ? (
          <button className="btn btn-sm" type="button" id="otp-channel-save" disabled={saving || channel === view.otp.channel} onClick={save}>
            {saving ? 'Đang lưu…' : 'Lưu kênh gửi mã'}
          </button>
        ) : null}
      </div>
    </section>
  );
}

function MailPanel({ mail, onSaved }: { mail: MailSettingsView; onSaved: (v: IntegrationsView) => void }) {
  const editable = canWrite('tich-hop');
  const init = () => ({ user: mail.user, password: '', clearPassword: false, fromName: mail.fromName });
  const [form, setForm] = React.useState(init);
  React.useEffect(() => { setForm(init()); }, [mail.updatedAt]);
  const set = (patch: Partial<ReturnType<typeof init>>) => setForm((f) => ({ ...f, ...patch }));
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const [to, setTo] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [sent, setSent] = React.useState<{ ok: boolean; code: string; error: string } | null>(null);
  const input = () => ({ user: form.user.trim(), newAppPassword: form.password.trim() || undefined, clearPassword: form.clearPassword, fromName: form.fromName.trim() });
  const save = async () => {
    setSaving(true); setError('');
    try { const r = await saveMailSettings(input()); toast('Đã lưu cài đặt Gmail', 'ok'); onSaved(r); } catch (e) { setError(errorMessage(e)); } finally { setSaving(false); }
  };
  const sendTest = async () => {
    setSending(true); setSent(null);
    try { setSent(await testMail(to.trim(), input())); } catch (e) { setSent({ ok: false, code: '', error: errorMessage(e) }); } finally { setSending(false); }
  };
  return (
    <section className="adm-panel">
      <div className="adm-panel-head"><h2>Email (Gmail) — gửi mã OTP</h2></div>
      <div style={{ padding: '12px 16px' }}>
        <div style={{ marginBottom: 12 }}>
          <span className={'chip ' + (mail.active.ready ? 'chip-green' : 'chip-grey')} id="mail-status">
            {mail.active.ready ? 'Sẵn sàng · ' + mail.active.user : 'Chưa cài đặt'}
          </span>
          {mail.active.source === 'env' ? <span className="tiny muted" style={{ marginLeft: 8 }}>(dùng biến môi trường máy chủ)</span> : null}
        </div>
        <div className="tiny muted" style={{ marginBottom: 12, lineHeight: 1.55 }}>
          Cách lấy mật khẩu ứng dụng: đăng nhập Gmail của Việt Cam → <b>myaccount.google.com</b> → Bảo mật → bật <b>Xác minh 2 bước</b> →
          tìm <b>“Mật khẩu ứng dụng”</b> (App passwords) → đặt tên “Viet Cam OTP” → Tạo → dán 16 chữ cái vào ô bên dưới.
          Gmail thường gửi được khoảng 500 thư/ngày.
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="mail-user">Địa chỉ Gmail gửi đi</label>
            <input className="input" id="mail-user" type="email" autoComplete="off" disabled={!editable} value={form.user}
              placeholder="vd. vietcam.cskh@gmail.com" onChange={(e: any) => set({ user: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="mail-password">Mật khẩu ứng dụng</label>
            <input className="input" id="mail-password" type="text" name="mail-password-nx" autoComplete="off" data-lpignore="true" data-1p-ignore="true"
              style={{ WebkitTextSecurity: 'disc' } as any} spellCheck={false} disabled={!editable || form.clearPassword} value={form.password}
              placeholder={mail.appPassword.set ? 'Đã lưu ' + mail.appPassword.masked + ' — để trống nếu giữ nguyên' : '16 chữ cái, vd. abcd efgh ijkl mnop'}
              onChange={(e: any) => set({ password: e.target.value })} />
            {mail.appPassword.broken ? <div className="form-error" style={{ marginTop: 4 }}>Mật khẩu đã lưu không giải mã được — nhập lại.</div> : null}
            {mail.appPassword.set && editable ? (
              <label className="tiny" style={{ display: 'inline-flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
                <input type="checkbox" checked={form.clearPassword} onChange={(e: any) => set({ clearPassword: e.target.checked })} /> Xoá mật khẩu đã lưu
              </label>
            ) : null}
          </div>
        </div>
        <div className="field" style={{ maxWidth: 360 }}>
          <label htmlFor="mail-from">Tên người gửi</label>
          <input className="input" id="mail-from" disabled={!editable} value={form.fromName} placeholder={mail.defaults.fromName}
            onChange={(e: any) => set({ fromName: e.target.value })} />
        </div>
        {error ? <div className="form-error" id="mail-error" style={{ marginBottom: 8 }}>{error}</div> : null}
        {editable ? (
          <button className="btn btn-sm" type="button" id="mail-save" disabled={saving} onClick={save}>{saving ? 'Đang lưu…' : 'Lưu cài đặt Gmail'}</button>
        ) : null}
        {mail.updatedAt ? <span className="tiny muted" style={{ marginLeft: 10 }}>Cập nhật {formatDate(mail.updatedAt, true)}{mail.updatedBy ? ' · ' + mail.updatedBy : ''}</span> : null}

        {editable ? (
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line, #e7e5e4)' }}>
            <h3 style={{ fontSize: 15, marginBottom: 6 }}>Gửi email thử</h3>
            <p className="tiny muted" style={{ marginBottom: 8 }}>Dùng cấu hình đang nhập ở trên (chưa cần lưu). Nếu không thấy thư, xem cả mục Spam / Quảng cáo.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input className="input" id="mail-test-to" type="email" style={{ maxWidth: 260 }} placeholder="Email nhận thư" value={to} onChange={(e: any) => setTo(e.target.value)} />
              <button className="btn btn-ghost btn-sm" type="button" id="mail-test" disabled={sending || !to.trim()} onClick={sendTest}>
                <Icon name="send" size={15} /> {sending ? 'Đang gửi…' : 'Gửi email thử'}
              </button>
            </div>
            {sent ? (
              sent.ok
                ? <div className="tiny" id="mail-test-result" style={{ marginTop: 8, color: 'var(--green-700, #027a48)', fontWeight: 600 }}>✓ Gmail đã nhận thư để gửi (mã thử {sent.code}). Kiểm tra hộp thư {to.trim()}.</div>
                : <div className="form-error" id="mail-test-result" style={{ marginTop: 8 }}>{sent.error}</div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function IntegrationsModule() {
  const { data, error, loading, reload } = useLoad<IntegrationsView>(() => fetchAiSettings(), []);
  const [view, setView] = React.useState<IntegrationsView | null>(null);
  React.useEffect(() => { if (data) setView(data); }, [data]);

  return (
    <div className="adm-stack" style={{ display: 'grid', gap: 16 }}>
      <ModuleHead
        title="Tích hợp API"
        sub="Khoá API của các dịch vụ bên ngoài. Khoá được mã hoá khi lưu và không bao giờ hiển thị lại đầy đủ."
      />
      {loading && !view ? <LoadingRow text="Đang tải cài đặt…" /> : null}
      {error ? <div className="form-error">{error} <button className="btn btn-ghost btn-sm" type="button" onClick={reload}>Thử lại</button></div> : null}
      {view ? (
        <>
          <StatusPanel ai={view.ai} />
          <SettingsForm ai={view.ai} onSaved={(ai) => setView((v) => (v ? { ...v, ai } : v))} />
          {view.otp ? <OtpChannelPanel view={view} onSaved={setView} /> : null}
          {view.sms ? <SmsPanel sms={view.sms} onSaved={setView} /> : null}
          {view.mail ? <MailPanel mail={view.mail} onSaved={setView} /> : null}
        </>
      ) : null}
    </div>
  );
}
