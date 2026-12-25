// Phân hệ 9 — Chương trình bảo hiểm: hạn mức, ngân sách, phí/suất và cấp suất cho đơn hàng.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { createProgram, fetchPrograms, issuePolicies, updateProgram, uploadImage } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { loadQrLib, qrSvg } from '../../lib/qr-code.ts';
import { money } from '../../lib/money.ts';
import { PROGRAM_STATUS, labelOf } from './labels.ts';
import { compactMoney, percent } from './format.ts';
import { Chip, ExportBar, Kpi, Meter, Modal, ModuleHead } from './ui.tsx';
import type { InsuranceProgram, ProgramBenefit, ProgramsResponse } from '../../types/admin.ts';

const BENEFIT_ICONS = [
  { value: 'shield-check', label: 'Khiên' },
  { value: 'shield-plus', label: 'Khiên y tế' },
  { value: 'heart-pulse', label: 'Sức khoẻ' },
  { value: 'hospital', label: 'Bệnh viện' },
  { value: 'stethoscope', label: 'Khám bệnh' },
  { value: 'hand-coins', label: 'Tiền mặt' },
];

interface BenefitRow {
  icon: string;
  title: string;
  amount: string;
  note: string;
  logo: string;
}

/** Logo đơn vị bảo hiểm cho một dòng quyền lợi: tải ảnh lên kho, xem trước, bỏ logo. */
function BenefitLogo({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const [busy, setBusy] = React.useState(false);
  const pick = async (event: any) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const result = await uploadImage(file);
      onChange(result.url);
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="benefit-logo">
      {value ? <img src={value} alt="Logo" /> : <span className="benefit-logo-empty">Chưa có logo</span>}
      <label className="btn btn-ghost btn-sm">
        <Icon name="upload" size={14} /> {busy ? 'Đang tải…' : value ? 'Đổi logo' : 'Tải logo'}
        <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={busy} onChange={pick} />
      </label>
      {value ? (
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => onChange('')}>Bỏ logo</button>
      ) : null}
    </div>
  );
}

/** Danh sách gói/quyền lợi hiển thị trên poster /bao-hiem (tối đa 4). */
function BenefitsEditor({ rows, onChange }: { rows: BenefitRow[]; onChange: (rows: BenefitRow[]) => void }) {
  const set = (index: number, key: keyof BenefitRow, value: string) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  return (
    <div className="field">
      <label>Quyền lợi hiển thị trên poster</label>
      <div className="benefit-rows">
        {rows.map((row, index) => (
          <div className="benefit-row" key={index}>
            <select className="select" aria-label="Biểu tượng" value={row.icon} onChange={(e: any) => set(index, 'icon', e.target.value)}>
              {BENEFIT_ICONS.map((icon) => (
                <option key={icon.value} value={icon.value}>{icon.label}</option>
              ))}
            </select>
            <input className="input" placeholder="Tên gói, vd: Bảo hiểm Bảo Minh" value={row.title} onChange={(e: any) => set(index, 'title', e.target.value)} />
            <input className="input" type="number" min={0} step={1000000} placeholder="Số tiền (₫)" value={row.amount} onChange={(e: any) => set(index, 'amount', e.target.value)} />
            <input className="input" placeholder="Ghi chú (tuỳ chọn)" value={row.note} onChange={(e: any) => set(index, 'note', e.target.value)} />
            <button className="btn btn-ghost btn-sm" type="button" aria-label="Xoá dòng" onClick={() => onChange(rows.filter((_, i) => i !== index))}>
              <Icon name="trash-2" size={15} />
            </button>
            <BenefitLogo value={row.logo} onChange={(url) => set(index, 'logo', url)} />
          </div>
        ))}
      </div>
      {rows.length < 4 ? (
        <button className="btn btn-ghost btn-sm" type="button" id="pg-benefit-add" onClick={() => onChange([...rows, { icon: 'shield-check', title: '', amount: '', note: '', logo: '' }])}>
          <Icon name="plus" size={15} /> Thêm gói quyền lợi
        </button>
      ) : null}
      <div className="tiny muted">
        Có logo thì poster hiện logo đơn vị bảo hiểm (nên dùng PNG nền trong, cao từ 80px) thay cho biểu tượng + tên. Xem poster tại{' '}
        <a href="/bao-hiem" target="_blank" rel="noopener">/bao-hiem</a>.
      </div>
    </div>
  );
}

const STATUSES = ['draft', 'active', 'paused', 'ended'];

function ProgramForm({
  program,
  onClose,
  onSaved,
}: {
  program: InsuranceProgram | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = !!program;
  const [form, setForm] = React.useState({
    name: program ? program.name : '',
    code: program ? program.code : '',
    partner: program ? program.partner : '',
    status: program ? program.status : 'active',
    quotaTotal: program ? String(program.quotaTotal) : '100000',
    budgetTotal: program ? String(program.budgetTotal) : '',
    premiumFee: program ? String(program.premiumFee) : '',
    benefitAmount: program ? String(program.benefitAmount) : '30000000',
    durationDays: program ? String(program.durationDays) : '30',
    minBags: program ? String(program.minBags) : '1',
    minBagKg: program ? String(program.minBagKg || 0) : '0',
    minOrderKg: program ? String(program.minOrderKg || 0) : '10',
    terms: program ? program.terms : '',
    benefitMode: program ? program.benefitMode || 'all' : 'all',
    qualityTitle: program ? program.qualityTitle || '' : 'Bảo hiểm chất lượng gạo',
    qualityItems: program ? (program.qualityItems || []).join('\n') : '',
    registerUrl: program ? program.registerUrl || '' : '',
  });
  const [benefits, setBenefits] = React.useState<BenefitRow[]>(() =>
    (program && program.benefits ? program.benefits : []).map((b: ProgramBenefit) => ({ icon: b.icon, title: b.title, amount: String(b.amount || ''), note: b.note || '', logo: b.logo || '' })),
  );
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
      partner: form.partner.trim(),
      status: form.status,
      quotaTotal: Number(form.quotaTotal),
      budgetTotal: Number(form.budgetTotal),
      premiumFee: Number(form.premiumFee),
      benefitAmount: Number(form.benefitAmount),
      durationDays: Number(form.durationDays),
      minBags: Number(form.minBags),
      minBagKg: Number(form.minBagKg) || 0,
      minOrderKg: Number(form.minOrderKg) || 0,
      terms: form.terms.trim(),
      benefitMode: form.benefitMode,
      qualityTitle: form.qualityTitle.trim(),
      qualityItems: form.qualityItems.split('\n').map((line) => line.trim()).filter(Boolean),
      registerUrl: form.registerUrl.trim(),
      benefits: benefits
        .filter((row) => row.title.trim())
        .map((row) => ({ icon: row.icon, title: row.title.trim(), amount: Number(row.amount) || 0, note: row.note.trim(), logo: row.logo })),
    };
    try {
      if (isEdit && program) {
        const { code, ...patch } = body;
        void code;
        await updateProgram(program.id, patch);
      } else {
        await createProgram(body);
      }
      toast(isEdit ? 'Đã lưu chương trình' : 'Đã tạo chương trình', 'ok');
      onSaved();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEdit ? 'Sửa chương trình bảo hiểm' : 'Tạo chương trình bảo hiểm'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
          <button className="btn" type="button" id="program-save" disabled={saving} onClick={save}>
            {saving ? 'Đang lưu…' : isEdit ? 'Lưu thay đổi' : 'Tạo chương trình'}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="pg-name">Tên chương trình</label>
        <input className="input" id="pg-name" {...field('name')} />
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="pg-code">Mã chương trình</label>
          <input className="input" id="pg-code" disabled={isEdit} placeholder="VIETCAM-PA30" {...field('code')} />
        </div>
        <div className="field">
          <label htmlFor="pg-status">Trạng thái</label>
          <select className="select" id="pg-status" value={form.status} onChange={(event: any) => setForm((current) => ({ ...current, status: event.target.value }))}>
            {STATUSES.map((status) => (
              <option value={status} key={status}>{labelOf(PROGRAM_STATUS, status).label}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="pg-partner">Đơn vị bảo hiểm</label>
        <input className="input" id="pg-partner" {...field('partner')} />
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="pg-quota">Tổng hạn mức (suất)</label>
          <input className="input" id="pg-quota" type="number" min={0} {...field('quotaTotal')} />
        </div>
        <div className="field">
          <label htmlFor="pg-budget">Ngân sách phí bảo hiểm (₫)</label>
          <input className="input" id="pg-budget" type="number" min={0} {...field('budgetTotal')} />
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="pg-premium">Phí bảo hiểm / suất (₫)</label>
          <input className="input" id="pg-premium" type="number" min={0} {...field('premiumFee')} />
        </div>
        <div className="field">
          <label htmlFor="pg-benefit">Quyền lợi / suất (₫)</label>
          <input className="input" id="pg-benefit" type="number" min={0} {...field('benefitAmount')} />
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="pg-duration">Thời hạn (ngày)</label>
          <input className="input" id="pg-duration" type="number" min={1} {...field('durationDays')} />
        </div>
        <div className="field">
          <label htmlFor="pg-minbags">Số túi tối thiểu / đơn</label>
          <input className="input" id="pg-minbags" type="number" min={1} {...field('minBags')} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="pg-orderkg">Mua đủ bao nhiêu kg được 1 suất (0–10)</label>
        <input className="input" id="pg-orderkg" type="number" min={0} max={10} step="0.5" {...field('minOrderKg')} />
        <div className="tiny muted">
          Ví dụ 10 → cứ đủ 10kg trong đơn (2 túi 5kg, trộn loại được) = 1 suất. Riêng gạo tím than luôn tính mỗi túi 1 suất. 0 = mọi túi đều 1 suất.
        </div>
      </div>
      <div className="field">
        <label htmlFor="pg-minkg">Khối lượng tối thiểu mỗi túi (kg)</label>
        <input className="input" id="pg-minkg" type="number" min={0} step="0.5" {...field('minBagKg')} />
        <div className="tiny muted">
          Túi nhẹ hơn mức này không được tính. 0 = túi nào cũng tính; sản phẩm
          chưa khai báo khối lượng sẽ không được tính.
        </div>
      </div>
      <div className="field">
        <label htmlFor="pg-mode">Cách hưởng quyền lợi</label>
        <select className="input" id="pg-mode" {...field('benefitMode')}>
          <option value="all">Mỗi suất hưởng TẤT CẢ quyền lợi bên dưới (bảo hiểm kép)</option>
          <option value="choose">Khách chọn 1 trong các gói bên dưới</option>
        </select>
        <div className="tiny muted">Chọn 1: khi đăng ký khách chọn Bảo Minh hoặc MIC An Tâm. Muốn tạm ngưng một bên, xoá gói đó ở danh sách dưới.</div>
      </div>
      <BenefitsEditor rows={benefits} onChange={setBenefits} />
      <div className="field">
        <label htmlFor="pg-register">Link đăng ký bảo hiểm (QR)</label>
        <input className="input" id="pg-register" type="url" inputMode="url" placeholder="https://…" maxLength={500} {...field('registerUrl')} />
        <div className="tiny muted">
          Trang đăng ký riêng của đơn vị bảo hiểm (nếu có). Có link: sau khi thanh toán, trang đơn hàng hiện mã QR của link này;
          nút "Kích hoạt bảo hiểm" và trang /kich-hoat đưa khách thẳng tới đây, không qua form trên web. Để trống = khách khai CCCD trên web và nhận Giấy chứng nhận Bảo Minh (xem, in PDF, tải Word).
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="pg-qtitle">Bảo hiểm chất lượng gạo — tiêu đề</label>
          <input className="input" id="pg-qtitle" maxLength={120} {...field('qualityTitle')} />
        </div>
        <div className="field">
          <label htmlFor="pg-qitems">Cam kết (mỗi dòng một ý, tối đa 6)</label>
          <textarea className="textarea" id="pg-qitems" rows={3} {...field('qualityItems')} />
        </div>
      </div>
      <div className="tiny muted" style={{ marginTop: -6 }}>
        Bảo hiểm chất lượng gạo tự động theo lô hàng, khách không cần kích hoạt. Để trống phần cam kết = ẩn huy hiệu trên trang /bao-hiem.
      </div>
      <div className="field">
        <label htmlFor="pg-terms">Thể lệ / điều kiện</label>
        <textarea className="textarea" id="pg-terms" {...field('terms')} />
      </div>
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  );
}

/** QR in trên bao bì: trỏ /bao-hiem (trang chương trình; khách bấm Kích hoạt → đăng nhập + khai CCCD). Link + QR để gửi nhà in. */
function PackagingCode({ program }: { program: InsuranceProgram }) {
  const [svg, setSvg] = React.useState('');
  const link = location.origin + '/bao-hiem';
  React.useEffect(() => {
    let alive = true;
    loadQrLib().then(() => { if (alive) setSvg(qrSvg(link, 6, 2)); }).catch(() => null);
    return () => { alive = false; };
  }, [link]);
  if (program.status !== 'active') return null;
  const download = () => {
    if (!svg) return;
    const blob = new Blob([svg.includes('xmlns=') ? svg : svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')], { type: 'image/svg+xml' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = 'qr-bao-bi-bao-hiem.svg';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 2000);
  };
  return (
    <div className="pg-pack">
      {svg ? <div className="pg-pack-qr" dangerouslySetInnerHTML={{ __html: svg }} /> : null}
      <div style={{ display: 'grid', gap: 4, minWidth: 0 }}>
        <b>QR in trên bao bì → trang chương trình bảo hiểm</b>
        <span className="tiny muted" style={{ wordBreak: 'break-all' }}>{link}</span>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
          <button className="btn btn-ghost btn-sm" type="button" disabled={!svg} onClick={download}>
            <Icon name="download" size={14} /> Tải QR bao bì (SVG)
          </button>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => navigator.clipboard.writeText(link).then(() => toast('Đã chép link', 'ok')).catch(() => null)}>
            <Icon name="copy" size={14} /> Chép link
          </button>
        </div>
      </div>
    </div>
  );
}

export function ProgramsModule() {
  const { data, error, loading, reload } = useLoad<ProgramsResponse>(() => fetchPrograms(), []);
  const [modal, setModal] = React.useState<{ program: InsuranceProgram | null } | null>(null);
  const [busyId, setBusyId] = React.useState('');

  if (loading && !data) return <LoadingRow text="Đang tải chương trình…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const programs = data.programs || [];
  const active = programs.find((program) => program.status === 'active') || programs[0] || null;

  const issue = async (program: InsuranceProgram) => {
    setBusyId(program.id);
    try {
      const result = await issuePolicies(program.id);
      toast(
        result.created > 0
          ? 'Đã cấp ' + result.created + ' suất bảo hiểm cho chương trình ' + program.code
          : result.note || 'Không còn đơn nào cần cấp suất',
        result.created > 0 ? 'ok' : '',
      );
      reload();
    } catch (issueError) {
      toast(errorMessage(issueError), 'err');
    } finally {
      setBusyId('');
    }
  };

  return (
    <>
      <ModuleHead title="Chương trình bảo hiểm" sub="Gạo tím than: mỗi túi một suất; loại khác: tính theo số kg của đơn. Hạn mức và ngân sách luôn suy ra từ số suất đã cấp.">
        <ExportBar
          filename="vietcam-chuong-trinh"
          title="Chương trình bảo hiểm"
          columns={[
            { key: 'code', label: 'Mã' },
            { key: 'name', label: 'Chương trình' },
            { key: 'status', label: 'Trạng thái' },
            { key: 'quota', label: 'Đã cấp / hạn mức' },
            { key: 'budget', label: 'Phí đã dùng / ngân sách', type: 'number' },
            { key: 'premiumFee', label: 'Phí/suất', type: 'number' },
            { key: 'benefit', label: 'Quyền lợi', type: 'number' },
          ]}
          rows={programs.map((program) => ({
            code: program.code,
            name: program.name,
            status: labelOf(PROGRAM_STATUS, program.status).label,
            quota: program.issued + '/' + program.quotaTotal,
            budget: program.premium,
            premiumFee: program.premiumFee,
            benefit: program.benefitAmount,
          }))}
        />
        <button className="btn btn-sm" type="button" id="add-program" onClick={() => setModal({ program: null })}>
          <Icon name="plus" size={15} /> Tạo chương trình
        </button>
      </ModuleHead>

      {active ? (
        <div className="adm-kpi">
          <Kpi label="Hạn mức đã dùng" value={active.issued} sub={'/ ' + active.quotaTotal + ' suất'} tone="accent" icon="gauge" />
          <Kpi label="Hạn mức còn lại" value={active.quotaLeft} tone="green" icon="shield-check" />
          <Kpi label="Ngân sách đã dùng" value={compactMoney(active.premium)} sub={compactMoney(active.budgetLeft) + ' còn lại'} tone="blue" icon="wallet" />
          <Kpi label="Tỷ lệ kích hoạt" value={percent(active.activated, active.issued) + '%'} sub={active.activated + '/' + active.issued + ' suất'} tone="dark" icon="badge-check" />
        </div>
      ) : null}

      <div className="adm-grid-2">
        {programs.map((program) => (
          <section className="adm-panel" key={program.id}>
            <div className="adm-panel-head">
              <div>
                <h2>{program.name}</h2>
                <div className="tiny muted">{program.code + ' · ' + (program.partner || 'chưa có đối tác')}</div>
              </div>
              <Chip tone={labelOf(PROGRAM_STATUS, program.status).tone}>{labelOf(PROGRAM_STATUS, program.status).label}</Chip>
            </div>
            <div className="adm-panel-body" style={{ display: 'grid', gap: 12 }}>
              <Meter
                label="Hạn mức suất"
                value={program.issued + '/' + program.quotaTotal}
                percent={percent(program.issued, program.quotaTotal)}
                tone="green"
              />
              <Meter
                label="Ngân sách phí bảo hiểm"
                value={compactMoney(program.premium) + ' / ' + compactMoney(program.budgetTotal)}
                percent={percent(program.premium, program.budgetTotal)}
                tone="blue"
              />
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <span className="chip chip-grey">{'Phí/suất ' + money(program.premiumFee)}</span>
                <span className="chip chip-grey">{'Quyền lợi ' + money(program.benefitAmount)}</span>
                <span className="chip chip-grey">{program.durationDays + ' ngày'}</span>
              </div>
              <div className="tiny muted">
                {'Bắt đầu ' + formatDate(program.startsAt) + (program.endsAt ? ' · kết thúc ' + formatDate(program.endsAt) : '')}
              </div>
              {program.terms ? <p className="adm-note">{program.terms}</p> : null}
              <PackagingCode program={program} />
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button className="btn btn-sm" type="button" data-issue={program.id} disabled={busyId === program.id} onClick={() => issue(program)}>
                  <Icon name="shield-plus" size={15} /> {busyId === program.id ? 'Đang cấp…' : 'Cấp suất còn thiếu'}
                </button>
                <button className="btn btn-ghost btn-sm" type="button" data-edit-program={program.id} onClick={() => setModal({ program })}>
                  Sửa
                </button>
                <a className="btn btn-ghost btn-sm" href="/admin/qr">
                  <Icon name="qr-code" size={15} /> QR / suất
                </a>
              </div>
            </div>
          </section>
        ))}
        {!programs.length ? (
          <section className="adm-panel">
            <div className="adm-panel-body">
              <p className="tiny muted">Chưa có chương trình nào. Bấm “Tạo chương trình” để bắt đầu.</p>
            </div>
          </section>
        ) : null}
      </div>

      {modal ? (
        <ProgramForm
          program={modal.program}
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
