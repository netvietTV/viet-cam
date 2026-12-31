// Phân hệ Website đầu tư: dự án, đối tác hiển thị công khai và danh sách nhà đầu tư để lại thông tin.
// Nội dung nhập ở đây là để ĐĂNG RA NGOÀI, tách hẳn Hồ sơ tài sản nội bộ (assets.tsx).

import { DatePicker, todayIso } from '../../components/date-picker.tsx';
import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { errorMessage } from '../../lib/api.ts';
import { BRAND } from '../../lib/brand.ts';
import { formatDate } from '../../lib/format.ts';
import { compressImage } from '../../lib/image-compress.ts';
import { canWrite } from '../../admin/perms.ts';
import { uploadImage } from '../../services/admin.ts';
import {
  CATEGORY_LABELS, DOC_GROUP_LABELS, INVESTOR_LABELS, LEAD_LABELS, PHASE_LABELS, deleteInvest, fetchInvestAdmin, reorderInvest, saveInvest, saveInvestSettings, updateLead,
  type InvestAdmin, type InvestDoc, type InvestKind, type InvestLead, type InvestNews, type InvestPartner, type InvestProject, type InvestSettings, type Pair,
} from '../../services/invest.ts';
import { toast } from '../toast/store.ts';
import { VisibilitySwitch } from './products.tsx';
import { Chip, EmptyRow, ExportBar, Kpi, Modal, ModuleHead, confirmDialog } from './ui.tsx';

const LEAD_TONES: Record<string, string> = { new: 'amber', contacted: 'blue', meeting: 'green', closed: 'grey' };
const TABS: [string, string][] = [['home', 'Tổng quan'], ['projects', 'Dự án'], ['docs', 'Giấy tờ'], ['partners', 'Đối tác'], ['news', 'Tin tức'], ['leads', 'Nhà đầu tư quan tâm'], ['settings', 'Nội dung trang']];
const ADD_LABELS: Record<string, string> = { projects: 'Thêm dự án', docs: 'Thêm giấy tờ', partners: 'Thêm đối tác', news: 'Viết bài mới' };
const KIND_LABELS: Record<InvestKind, [string, string]> = { projects: ['Dự án', 'Giai đoạn'], docs: ['Giấy tờ', 'Nhóm'], partners: ['Đối tác', 'Lĩnh vực'], news: ['Bài viết', 'Ngày đăng'] };

const LEAD_COLUMNS = [
  { key: 'createdAt', label: 'Gửi lúc' }, { key: 'name', label: 'Họ tên' }, { key: 'phone', label: 'Điện thoại' }, { key: 'email', label: 'Email' },
  { key: 'company', label: 'Công ty, tổ chức' }, { key: 'type', label: 'Loại nhà đầu tư' }, { key: 'project', label: 'Dự án quan tâm' },
  { key: 'message', label: 'Nội dung' }, { key: 'status', label: 'Trạng thái' }, { key: 'note', label: 'Ghi chú' },
];
const leadRow = (l: InvestLead) => ({
  createdAt: formatDate(l.createdAt, true), name: l.name, phone: l.phone, email: l.email, company: l.company, type: INVESTOR_LABELS[l.investorType],
  project: l.projectTitle, message: l.message, status: LEAD_LABELS[l.status], note: l.note,
});

/** Ảnh dự án thu về JPEG tối đa 1920px (Vercel giới hạn dung lượng gửi lên). Logo giữ nguyên để không mất nền trong suốt. */
async function sendImage(file: File, keep = false): Promise<string> {
  if (keep) return (await uploadImage(file)).url;
  const blob = await (await fetch(await compressImage(file, 1920, 0.84))).blob();
  return (await uploadImage(new File([blob], 'anh.jpg', { type: 'image/jpeg' }))).url;
}

function ImageButton({ label, multiple, keep, onDone }: { label: string; multiple?: boolean; keep?: boolean; onDone: (urls: string[]) => void }) {
  const [busy, setBusy] = React.useState(false);
  const pick = async (event: any) => {
    const files = Array.from(event.target.files || []) as File[];
    event.target.value = '';
    setBusy(true);
    for (const file of files) {
      try { onDone([await sendImage(file, keep)]); } catch (e) { toast(file.name + ': ' + errorMessage(e), 'err'); }
    }
    setBusy(false);
  };
  return (
    <label className={'btn btn-ghost btn-sm iva-pick' + (busy ? ' off' : '')}>
      <Icon name="upload" size={15} /> {busy ? 'Đang tải ảnh…' : label}
      <input type="file" accept="image/jpeg,image/png,image/webp" multiple={multiple} disabled={busy} onChange={pick} />
    </label>
  );
}

function PairRows({ title, labels, rows, max, onChange }: { title: string; labels: [string, string]; rows: Pair[]; max: number; onChange: (rows: Pair[]) => void }) {
  const edit = (i: number, key: keyof Pair, value: string) => onChange(rows.map((r, n) => (n === i ? { ...r, [key]: value } : r)));
  return (
    <div className="field">
      <label>{title}</label>
      {rows.map((row, i) => (
        <div className="iva-pair" key={i}>
          <input className="input" aria-label={labels[0]} placeholder={labels[0]} value={row.label} onChange={(e: any) => edit(i, 'label', e.target.value)} />
          <input className="input" aria-label={labels[1]} placeholder={labels[1]} value={row.value} onChange={(e: any) => edit(i, 'value', e.target.value)} />
          <button className="btn btn-ghost btn-sm" type="button" aria-label={'Xoá dòng ' + (i + 1)} onClick={() => onChange(rows.filter((_, n) => n !== i))}><Icon name="x" size={15} /></button>
        </div>
      ))}
      {rows.length < max ? <div><button className="btn btn-ghost btn-sm" type="button" onClick={() => onChange([...rows, { label: '', value: '' }])}><Icon name="plus" size={15} /> Thêm dòng</button></div> : null}
    </div>
  );
}

function useSave(kind: InvestKind, id: string, onSaved: () => void) {
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const save = async (body: object) => {
    setSaving(true);
    setError('');
    try { await saveInvest(kind, id, body); toast('Đã lưu', 'ok'); onSaved(); } catch (e) { setError(errorMessage(e)); setSaving(false); }
  };
  return { saving, error, save };
}

function EditorFoot({ error, saving, onClose, onSave }: { error: string; saving: boolean; onClose: () => void; onSave: () => void }) {
  return (
    <>
      {error ? <span className="form-error as-foot-error" role="alert">{error}</span> : null}
      <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
      <button className="btn" type="button" id="iva-save" disabled={saving} onClick={onSave}>{saving ? 'Đang lưu…' : 'Lưu'}</button>
    </>
  );
}

function ProjectForm({ item, onClose, onSaved }: { item: InvestProject | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = React.useState<any>(() => item || {
    title: '', category: '', phase: 'planning', location: '', summary: '', body: '', cover: '', gallery: [], facts: [], milestones: [], progress: null, calling: false, offer: '', published: false,
  });
  const { saving, error, save } = useSave('projects', item ? item.id : '', onSaved);
  const put = (key: string, value: any) => setForm((f: any) => ({ ...f, [key]: value }));
  const text = (key: string) => ({ id: 'iva-' + key, value: form[key] ?? '', onChange: (e: any) => put(key, e.target.value) });
  return (
    <Modal title={item ? 'Sửa: ' + item.title : 'Thêm dự án'} size="lg" onClose={onClose} footer={<EditorFoot error={error} saving={saving} onClose={onClose} onSave={() => save(form)} />}>
      <p className="iva-warn"><Icon name="globe" size={16} /> Nội dung này sẽ hiện công khai. Không nhập số giấy chứng nhận đất, giá trị tài sản nội bộ hay thông tin cá nhân.</p>
      <div className="field"><label htmlFor="iva-title">Tên dự án</label><input className="input" maxLength={140} {...text('title')} /></div>
      <div className="grid-2">
        <div className="field"><label htmlFor="iva-category">Lĩnh vực</label>
          <select className="select" {...text('category')}><option value="">Chọn lĩnh vực</option>{Object.entries(CATEGORY_LABELS).map(([k, l]) => <option value={k} key={k}>{l}</option>)}</select>
        </div>
        <div className="field"><label htmlFor="iva-phase">Giai đoạn</label>
          <select className="select" {...text('phase')}>{Object.entries(PHASE_LABELS).map(([k, l]) => <option value={k} key={k}>{l}</option>)}</select>
        </div>
        <div className="field"><label htmlFor="iva-location">Địa điểm</label><input className="input" maxLength={200} {...text('location')} /></div>
        <div className="field"><label htmlFor="iva-progress">Tiến độ % (để trống nếu không muốn hiện)</label><input className="input" type="number" min={0} max={100} {...text('progress')} /></div>
      </div>
      <div className="field"><label htmlFor="iva-summary">Mô tả ngắn</label><textarea className="textarea" rows={2} maxLength={320} {...text('summary')} /></div>
      <div className="field"><label htmlFor="iva-body">Nội dung chi tiết</label><textarea className="textarea" rows={7} maxLength={12000} {...text('body')} />
        <span className="hint">Mỗi dòng là một đoạn. Bắt đầu bằng “## ” để làm tiêu đề, “- ” để làm gạch đầu dòng.</span></div>
      <div className="field"><label>Ảnh đại diện</label>
        <div className="iva-imgs">
          {form.cover ? <Thumb src={form.cover} onRemove={() => put('cover', '')} /> : null}
          <ImageButton label={form.cover ? 'Đổi ảnh' : 'Tải ảnh lên'} onDone={([url]) => put('cover', url)} />
        </div>
      </div>
      <div className="field"><label>Ảnh khác của dự án (tối đa 12)</label>
        <div className="iva-imgs">
          {form.gallery.map((src: string) => <Thumb src={src} key={src} onRemove={() => put('gallery', form.gallery.filter((x: string) => x !== src))} />)}
          {form.gallery.length < 12 ? <ImageButton label="Thêm ảnh" multiple onDone={(urls) => setForm((f: any) => ({ ...f, gallery: [...f.gallery, ...urls].slice(0, 12) }))} /> : null}
        </div>
      </div>
      <PairRows title="Thông số dự án" labels={['Tên (VD: Quy mô)', 'Giá trị']} rows={form.facts} max={12} onChange={(rows) => put('facts', rows)} />
      <PairRows title="Các mốc thực hiện" labels={['Thời gian (VD: Quý 2/2027)', 'Nội dung']} rows={form.milestones} max={20} onChange={(rows) => put('milestones', rows)} />
      <div className="field vis-field"><div><b>Đang mời hợp tác đầu tư</b><div className="tiny muted">Hiện nhãn và nội dung mời hợp tác trên trang dự án.</div></div>
        <VisibilitySwitch id="iva-calling" checked={!!form.calling} label="Đang mời hợp tác đầu tư" onChange={(v) => put('calling', v)} /></div>
      {form.calling ? <div className="field"><label htmlFor="iva-offer">Nội dung mời hợp tác</label><textarea className="textarea" rows={4} maxLength={4000} {...text('offer')} />
        <span className="hint">Nên ghi hình thức hợp tác và điều Việt Cam cần. Không ghi cam kết lợi nhuận.</span></div> : null}
      <div className="field vis-field"><div><b>Đăng lên website</b><div className="tiny muted">Tắt để lưu bản nháp.</div></div>
        <VisibilitySwitch id="iva-published" checked={!!form.published} label="Đăng lên website" onChange={(v) => put('published', v)} /></div>
    </Modal>
  );
}

function Thumb({ src, onRemove }: { src: string; onRemove: () => void }) {
  return <span className="iva-thumb"><img src={src} alt="" /><button type="button" aria-label="Bỏ ảnh" onClick={onRemove}><Icon name="x" size={14} /></button></span>;
}

function PartnerForm({ item, onClose, onSaved }: { item: InvestPartner | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = React.useState<any>(() => item || { name: '', field: '', role: '', logo: '', link: '', published: false });
  const { saving, error, save } = useSave('partners', item ? item.id : '', onSaved);
  const put = (key: string, value: any) => setForm((f: any) => ({ ...f, [key]: value }));
  const text = (key: string) => ({ id: 'iva-' + key, value: form[key], onChange: (e: any) => put(key, e.target.value) });
  return (
    <Modal title={item ? 'Sửa: ' + item.name : 'Thêm đối tác'} onClose={onClose} footer={<EditorFoot error={error} saving={saving} onClose={onClose} onSave={() => save(form)} />}>
      <p className="iva-warn"><Icon name="info" size={16} /> Chỉ đăng đơn vị đã có thoả thuận hợp tác và đồng ý cho dùng tên, logo.</p>
      <div className="grid-2">
        <div className="field"><label htmlFor="iva-name">Tên đơn vị</label><input className="input" maxLength={120} {...text('name')} /></div>
        <div className="field"><label htmlFor="iva-field">Lĩnh vực</label><input className="input" maxLength={80} {...text('field')} /></div>
      </div>
      <div className="field"><label htmlFor="iva-role">Hợp tác với Việt Cam về việc gì</label><textarea className="textarea" rows={2} maxLength={300} {...text('role')} /></div>
      <div className="field"><label htmlFor="iva-link">Link tìm hiểu thêm (không bắt buộc)</label><input className="input" maxLength={300} placeholder="https://" {...text('link')} /></div>
      <div className="field"><label>Logo (không bắt buộc)</label><div className="iva-imgs">
        {form.logo ? <Thumb src={form.logo} onRemove={() => put('logo', '')} /> : null}
        <ImageButton keep label={form.logo ? 'Đổi logo' : 'Tải logo lên'} onDone={([url]) => put('logo', url)} /></div></div>
      <div className="field vis-field"><b>Đăng lên website</b><VisibilitySwitch id="iva-published" checked={!!form.published} label="Đăng lên website" onChange={(v) => put('published', v)} /></div>
    </Modal>
  );
}

function DocForm({ item, projects, partners, onClose, onSaved }: { item: InvestDoc | null; projects: InvestProject[]; partners: InvestPartner[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = React.useState<any>(() => item || { title: '', kind: '', category: '', issuer: '', issuedOn: '', summary: '', pages: [], partnerId: '', projectId: '', published: false });
  const { saving, error, save } = useSave('docs', item ? item.id : '', onSaved);
  const put = (key: string, value: any) => setForm((f: any) => ({ ...f, [key]: value }));
  const text = (key: string) => ({ id: 'iva-' + key, value: form[key], onChange: (e: any) => put(key, e.target.value) });
  return (
    <Modal title={item ? 'Sửa: ' + item.title : 'Thêm giấy tờ'} size="lg" onClose={onClose} footer={<EditorFoot error={error} saving={saving} onClose={onClose} onSave={() => save(form)} />}>
      <p className="iva-warn"><Icon name="globe" size={16} /> Bản scan sẽ hiện công khai. Hãy che số căn cước, chữ ký hoặc thông tin cá nhân trước khi tải lên. Sổ đất và hồ sơ ngân hàng để ở mục Hồ sơ tài sản nội bộ.</p>
      <div className="field"><label htmlFor="iva-title">Tên hiển thị</label><input className="input" maxLength={160} {...text('title')} /></div>
      <div className="grid-2">
        <div className="field"><label htmlFor="iva-kind">Loại giấy</label><input className="input" maxLength={120} placeholder="VD: Giấy chứng nhận" {...text('kind')} /></div>
        <div className="field"><label htmlFor="iva-category">Nhóm</label>
          <select className="select" {...text('category')}><option value="">Chọn nhóm</option>{Object.entries(DOC_GROUP_LABELS).map(([k, l]) => <option value={k} key={k}>{l}</option>)}</select></div>
        <div className="field"><label htmlFor="iva-issuer">Nơi cấp, số hiệu</label><input className="input" maxLength={240} {...text('issuer')} /></div>
        <div className="field"><label htmlFor="iva-issuedOn">Ngày cấp</label><DatePicker id="iva-issuedOn" value={form.issuedOn} max={todayIso()} onChange={(v: string) => put('issuedOn', v)} /></div>
        <div className="field"><label htmlFor="iva-projectId">Hiện ở trang dự án</label>
          <select className="select" {...text('projectId')}><option value="">Không gắn</option>{projects.map((p) => <option value={p.id} key={p.id}>{p.title}</option>)}</select></div>
        <div className="field"><label htmlFor="iva-partnerId">Giấy xác nhận của đối tác</label>
          <select className="select" {...text('partnerId')}><option value="">Không gắn</option>{partners.map((p) => <option value={p.id} key={p.id}>{p.name}</option>)}</select></div>
      </div>
      <div className="field"><label htmlFor="iva-summary">Nội dung chính</label><textarea className="textarea" rows={3} maxLength={600} {...text('summary')} /></div>
      <div className="field"><label>Các trang (ảnh JPG, PNG, theo thứ tự, tối đa 20)</label>
        <div className="iva-imgs doc">
          {form.pages.map((src: string) => <Thumb src={src} key={src} onRemove={() => put('pages', form.pages.filter((x: string) => x !== src))} />)}
          {form.pages.length < 20 ? <ImageButton label="Thêm trang" multiple onDone={(urls) => setForm((f: any) => ({ ...f, pages: [...f.pages, ...urls].slice(0, 20) }))} /> : null}
        </div></div>
      <div className="field vis-field"><b>Đăng lên website</b><VisibilitySwitch id="iva-published" checked={!!form.published} label="Đăng lên website" onChange={(v) => put('published', v)} /></div>
    </Modal>
  );
}

function NewsForm({ item, onClose, onSaved }: { item: InvestNews | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = React.useState<any>(() => item || { title: '', summary: '', body: '', cover: '', postedOn: todayIso(), published: false });
  const { saving, error, save } = useSave('news', item ? item.id : '', onSaved);
  const put = (key: string, value: any) => setForm((f: any) => ({ ...f, [key]: value }));
  const text = (key: string) => ({ id: 'iva-' + key, value: form[key], onChange: (e: any) => put(key, e.target.value) });
  return (
    <Modal title={item ? 'Sửa: ' + item.title : 'Viết bài mới'} size="lg" onClose={onClose} footer={<EditorFoot error={error} saving={saving} onClose={onClose} onSave={() => save(form)} />}>
      <div className="field"><label htmlFor="iva-title">Tiêu đề</label><input className="input" maxLength={160} {...text('title')} /></div>
      <div className="field"><label htmlFor="iva-postedOn">Ngày đăng</label><DatePicker id="iva-postedOn" value={form.postedOn} max={todayIso()} onChange={(v: string) => put('postedOn', v)} /></div>
      <div className="field"><label htmlFor="iva-summary">Mô tả ngắn</label><textarea className="textarea" rows={2} maxLength={320} {...text('summary')} /></div>
      <div className="field"><label htmlFor="iva-body">Nội dung</label><textarea className="textarea" rows={12} maxLength={20000} {...text('body')} />
        <span className="hint">Mỗi dòng là một đoạn. Bắt đầu bằng “## ” để làm tiêu đề, “- ” để làm gạch đầu dòng.</span></div>
      <div className="field"><label>Ảnh bài viết</label><div className="iva-imgs">
        {form.cover ? <Thumb src={form.cover} onRemove={() => put('cover', '')} /> : null}
        <ImageButton label={form.cover ? 'Đổi ảnh' : 'Tải ảnh lên'} onDone={([url]) => put('cover', url)} /></div></div>
      <div className="field vis-field"><b>Đăng lên website</b><VisibilitySwitch id="iva-published" checked={!!form.published} label="Đăng lên website" onChange={(v) => put('published', v)} /></div>
    </Modal>
  );
}

/** Việc cần làm: suy ra từ dữ liệu đang có, bấm vào là mở đúng mục cần sửa. */
function Overview({ data, onOpen, onTab }: { data: InvestAdmin; onOpen: (tab: string, item: any) => void; onTab: (tab: string) => void }) {
  const todo: { key: string; text: string; go: () => void }[] = [];
  const fresh = data.leads.filter((l) => l.status === 'new');
  if (fresh.length) todo.push({ key: 'leads', text: 'Liên hệ ' + fresh.length + ' nhà đầu tư mới gửi thông tin', go: () => onTab('leads') });
  data.projects.forEach((p) => {
    const missing = [!p.summary && 'mô tả', !p.location && 'địa điểm', !p.cover && 'ảnh thật', !p.facts.length && 'thông số'].filter(Boolean);
    if (missing.length) todo.push({ key: p.id, text: p.title + ': thiếu ' + missing.join(', '), go: () => onOpen('projects', p) });
    else if (!p.published) todo.push({ key: p.id, text: p.title + ': đã đủ thông tin, chưa đăng', go: () => onOpen('projects', p) });
  });
  if (!data.projects.some((p) => p.phase === 'done')) todo.push({ key: 'done', text: 'Chưa có dự án nào đã hoàn thành', go: () => onOpen('projects', null) });
  data.partners.filter((p) => !p.logo).forEach((p) => todo.push({ key: p.id, text: p.name + ': thiếu logo', go: () => onOpen('partners', p) }));
  data.docs.filter((d) => !d.published).forEach((d) => todo.push({ key: d.id, text: 'Giấy tờ đang là bản nháp: ' + d.title, go: () => onOpen('docs', d) }));
  const shown = (list: { published?: boolean }[]) => list.filter((x) => x.published).length + '/' + list.length;
  return (
    <>
      <div className="iva-kpis">
        <Kpi label="Nhà đầu tư mới" value={fresh.length} sub={'Tổng ' + data.leads.length + ' người đã gửi'} icon="users" tone={fresh.length ? 'accent' : 'plain'} />
        <Kpi label="Dự án đang đăng" value={shown(data.projects)} sub={data.projects.filter((p) => p.published && p.calling).length + ' dự án mời hợp tác'} icon="building-2" />
        <Kpi label="Giấy tờ đang đăng" value={shown(data.docs)} icon="file-check" />
        <Kpi label="Đối tác đang đăng" value={shown(data.partners)} icon="handshake" />
      </div>
      <section className="adm-panel">
        <div className="adm-panel-head"><h2>Việc cần làm ({todo.length})</h2></div>
        {todo.length ? <ul className="iva-todo">{todo.map((t) => <li key={t.key}><button type="button" onClick={t.go}><span>{t.text}</span><Icon name="chevron-right" size={16} /></button></li>)}</ul>
          : <p className="adm-panel-body tiny muted">Không còn việc nào.</p>}
      </section>
    </>
  );
}

function SettingsForm({ settings, writable, onSaved }: { settings: InvestSettings; writable: boolean; onSaved: () => void }) {
  const [form, setForm] = React.useState<InvestSettings>(settings);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const text = (key: keyof InvestSettings) => ({ id: 'iva-' + key, disabled: !writable, value: form[key] || '', onChange: (e: any) => setForm((f) => ({ ...f, [key]: e.target.value })) });
  const save = async (event: any) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try { await saveInvestSettings(form); toast('Đã lưu nội dung trang', 'ok'); onSaved(); } catch (e) { setError(errorMessage(e)); }
    setSaving(false);
  };
  return (
    <form className="adm-panel" onSubmit={save}><div className="adm-panel-body stack">
      <p className="tiny muted">Ô nào để trống thì website dùng nội dung mặc định. Tên công ty, mã số thuế và địa chỉ lấy theo thông tin doanh nghiệp chung của hệ thống.</p>
      <div className="field"><label htmlFor="iva-headline">Tiêu đề lớn đầu trang</label><input className="input" maxLength={90} placeholder="Đầu tư cùng Việt Cam" {...text('headline')} /></div>
      <div className="field"><label htmlFor="iva-intro">Đoạn giới thiệu dưới tiêu đề</label><textarea className="textarea" rows={3} maxLength={320} {...text('intro')} /></div>
      <div className="field"><label>Ảnh lớn đầu trang</label>
        <p className="tiny muted">Nên dùng ảnh chụp thật, khổ ngang, rộng từ 1920px. Để trống thì website dùng ảnh TP. Hồ Chí Minh.</p>
        {form.heroImage ? <Thumb src={form.heroImage} onRemove={() => { if (writable) setForm((f) => ({ ...f, heroImage: '' })); }} /> : null}
        {writable ? <div><ImageButton label={form.heroImage ? 'Đổi ảnh' : 'Tải ảnh lên'} onDone={([url]) => setForm((f) => ({ ...f, heroImage: url }))} /></div> : null}
      </div>
      <div className="field"><label htmlFor="iva-about">Lời giới thiệu công ty (trang chủ và trang Giới thiệu)</label><textarea className="textarea" rows={3} maxLength={1200} {...text('about')} /></div>
      <div className="grid-2">
        <div className="field"><label htmlFor="iva-phone">Số điện thoại nhận tư vấn đầu tư</label><input className="input" maxLength={20} placeholder={BRAND.hotline} {...text('phone')} /></div>
        <div className="field"><label htmlFor="iva-email">Email</label><input className="input" maxLength={160} placeholder={BRAND.email} {...text('email')} /></div>
        <div className="field"><label htmlFor="iva-workHours">Giờ làm việc</label><input className="input" maxLength={80} placeholder={BRAND.workHours} {...text('workHours')} /></div>
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {writable ? <div><button className="btn" type="submit" id="iva-settings-save" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu nội dung'}</button></div> : null}
    </div></form>
  );
}

function LeadForm({ lead, writable, onClose, onSaved }: { lead: InvestLead; writable: boolean; onClose: () => void; onSaved: () => void }) {
  const [status, setStatus] = React.useState(lead.status);
  const [note, setNote] = React.useState(lead.note);
  const [saving, setSaving] = React.useState(false);
  const run = async (work: () => Promise<unknown>, done: string) => {
    setSaving(true);
    try { await work(); toast(done, 'ok'); onSaved(); } catch (e) { toast(errorMessage(e), 'err'); setSaving(false); }
  };
  const remove = async () => {
    if (await confirmDialog({ title: 'Xoá thông tin của ' + lead.name + '?', message: 'Không khôi phục được.', confirmLabel: 'Xoá', tone: 'danger' })) run(() => deleteInvest('leads', lead.id), 'Đã xoá');
  };
  const rows = [['Điện thoại', lead.phone], ['Email', lead.email], ['Công ty, tổ chức', lead.company], ['Loại nhà đầu tư', INVESTOR_LABELS[lead.investorType]], ['Dự án quan tâm', lead.projectTitle || 'Muốn được tư vấn'], ['Gửi lúc', formatDate(lead.createdAt, true)], ['Người cập nhật', lead.updatedBy]].filter((r) => r[1]);
  return (
    <Modal title={lead.name} onClose={onClose} footer={writable ? <>
      <button className="btn btn-ghost" type="button" disabled={saving} onClick={remove}><Icon name="trash-2" size={15} /> Xoá</button>
      <button className="btn" type="button" id="iva-save" disabled={saving} onClick={() => run(() => updateLead(lead.id, { status, note }), 'Đã lưu')}>Lưu</button>
    </> : undefined}>
      <dl className="as-info">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}{lead.message ? <div className="wide"><dt>Nội dung muốn trao đổi</dt><dd>{lead.message}</dd></div> : null}</dl>
      <div className="field"><label htmlFor="iva-status">Trạng thái</label>
        <select className="select" id="iva-status" value={status} disabled={!writable} onChange={(e: any) => setStatus(e.target.value)}>{Object.entries(LEAD_LABELS).map(([k, l]) => <option value={k} key={k}>{l}</option>)}</select></div>
      <div className="field"><label htmlFor="iva-note">Ghi chú nội bộ</label><textarea className="textarea" id="iva-note" rows={3} maxLength={2000} value={note} disabled={!writable} onChange={(e: any) => setNote(e.target.value)} /></div>
    </Modal>
  );
}

function ItemTable({ kind, items, writable, onEdit, onChanged }: { kind: InvestKind; items: any[]; writable: boolean; onEdit: (item: any) => void; onChanged: () => void }) {
  const [busy, setBusy] = React.useState(false);
  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await work(); toast(done, 'ok'); } catch (e) { toast(errorMessage(e), 'err'); }
    setBusy(false);
    onChanged();
  };
  const move = (i: number, step: number) => {
    const ids = items.map((x) => x.id);
    [ids[i], ids[i + step]] = [ids[i + step], ids[i]];
    run(() => reorderInvest(kind, ids), 'Đã đổi thứ tự');
  };
  const remove = async (item: any) => {
    if (await confirmDialog({ title: 'Xoá "' + (item.title || item.name) + '"?', message: 'Không khôi phục được. Muốn tạm ẩn thì tắt công tắc hiển thị.', confirmLabel: 'Xoá', tone: 'danger' })) run(() => deleteInvest(kind, item.id), 'Đã xoá');
  };
  return (
    <div className="adm-panel"><div className="tbl-wrap"><table className="tbl">
      <thead><tr><th>{KIND_LABELS[kind][0]}</th><th>{KIND_LABELS[kind][1]}</th><th>Trên website</th>{writable ? <th>Thao tác</th> : null}</tr></thead>
      <tbody>
        {items.map((item, i) => (
          <tr key={item.id} data-item={item.id}>
            <td><b>{item.title || item.name}</b><div className="tiny muted">{kind === 'projects' ? [CATEGORY_LABELS[item.category], item.location].filter(Boolean).join(' · ') : kind === 'docs' ? [item.kind, item.pages.length + ' trang'].filter(Boolean).join(' · ') : kind === 'news' ? item.summary : item.role}</div></td>
            <td>{kind === 'projects' ? <>{PHASE_LABELS[item.phase]} {item.calling ? <Chip tone="amber">Mời hợp tác</Chip> : null}</> : kind === 'docs' ? DOC_GROUP_LABELS[item.category] : kind === 'news' ? item.postedOn.split('-').reverse().join('/') : item.field}</td>
            <td>{writable ? <VisibilitySwitch checked={item.published} busy={busy} onChange={(v) => run(() => saveInvest(kind, item.id, { ...item, published: v }), v ? 'Đã đăng lên website' : 'Đã ẩn khỏi website')} /> : <Chip tone={item.published ? 'green' : 'grey'}>{item.published ? 'Đang hiện' : 'Bản nháp'}</Chip>}</td>
            {writable ? <td><div className="iva-act">
              {kind === 'news' ? null : <><button className="btn btn-ghost btn-sm" type="button" aria-label="Lên trên" disabled={busy || i === 0} onClick={() => move(i, -1)}><Icon name="arrow-up" size={14} /></button>
              <button className="btn btn-ghost btn-sm" type="button" aria-label="Xuống dưới" disabled={busy || i === items.length - 1} onClick={() => move(i, 1)}><Icon name="arrow-down" size={14} /></button></>}
              <button className="btn btn-ghost btn-sm" type="button" data-edit={item.id} onClick={() => onEdit(item)}>Sửa</button>
              <button className="btn btn-ghost btn-sm" type="button" aria-label={'Xoá ' + (item.title || item.name)} disabled={busy} onClick={() => remove(item)}><Icon name="trash-2" size={14} /></button>
            </div></td> : null}
          </tr>
        ))}
        {!items.length ? <EmptyRow colSpan={4} text="Chưa có mục nào." /> : null}
      </tbody>
    </table></div></div>
  );
}

export function InvestModule({ initialTab }: { initialTab: string }) {
  const [tab, setTab] = React.useState(TABS.some(([k]) => k === initialTab) ? initialTab : 'home');
  const [editing, setEditing] = React.useState<{ item: any } | null>(null);
  const { data, error, reload } = useLoad<InvestAdmin>(fetchInvestAdmin, []);
  const writable = canWrite('dau-tu');
  if (error) return <PageError message={error} />;
  if (!data) return <LoadingRow text="Đang tải…" />;
  const close = () => setEditing(null);
  const saved = () => { close(); reload(); };
  const fresh = data.leads.filter((l) => l.status === 'new').length;
  const open = (next: string, item: any) => { setTab(next); setEditing({ item }); };
  const formProps = { item: editing ? editing.item : null, onClose: close, onSaved: saved };
  return (
    <div className="stack">
      <ModuleHead title="Website đầu tư" sub="Nội dung hiện công khai trên website Việt Cam Đầu Tư. Hồ sơ nội bộ (giấy tờ đất, tồn kho, hồ sơ ngân hàng) nằm ở mục riêng và không hiện ở đây.">
        <a className="btn btn-ghost btn-sm" href="/dau-tu" target="_blank" rel="noopener"><Icon name="external-link" size={15} /> Xem website</a>
        {writable && ADD_LABELS[tab] ? <button className="btn btn-sm" type="button" id="iva-add" onClick={() => setEditing({ item: null })}><Icon name="plus" size={15} /> {ADD_LABELS[tab]}</button> : null}
        {tab === 'leads' ? <ExportBar filename="nha-dau-tu" title="Nhà đầu tư quan tâm" columns={LEAD_COLUMNS} items={data.leads} mapRow={leadRow} /> : null}
      </ModuleHead>
      <div className="adm-tabs">
        {TABS.map(([key, label]) => <button type="button" key={key} className={tab === key ? 'active' : undefined} onClick={() => { setTab(key); close(); }}>{label}{key === 'leads' && fresh ? ' (' + fresh + ' mới)' : ''}</button>)}
      </div>
      {tab === 'home' ? <Overview data={data} onTab={setTab} onOpen={(next, item) => (writable ? open(next, item) : setTab(next))} /> : tab === 'settings' ? <SettingsForm settings={data.settings} writable={writable} onSaved={reload} /> : tab === 'leads' ? (
        <div className="adm-panel"><div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>Người liên hệ</th><th>Loại</th><th>Dự án quan tâm</th><th>Gửi lúc</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
          <tbody>
            {data.leads.map((l) => (
              <tr key={l.id}>
                <td><b>{l.name}</b><div className="tiny muted">{[l.phone, l.company].filter(Boolean).join(' · ')}</div></td>
                <td>{INVESTOR_LABELS[l.investorType]}</td><td>{l.projectTitle || 'Muốn được tư vấn'}</td><td>{formatDate(l.createdAt, true)}</td>
                <td><Chip tone={LEAD_TONES[l.status]}>{LEAD_LABELS[l.status]}</Chip></td>
                <td><button className="btn btn-ghost btn-sm" type="button" onClick={() => setEditing({ item: l })}>Xem</button></td>
              </tr>
            ))}
            {!data.leads.length ? <EmptyRow colSpan={6} text="Chưa có nhà đầu tư nào để lại thông tin." /> : null}
          </tbody>
        </table></div></div>
      ) : <ItemTable kind={tab as InvestKind} items={data[tab as InvestKind]} writable={writable} onEdit={(item) => setEditing({ item })} onChanged={reload} />}
      {editing && tab === 'projects' ? <ProjectForm {...formProps} /> : null}
      {editing && tab === 'docs' ? <DocForm {...formProps} projects={data.projects} partners={data.partners} /> : null}
      {editing && tab === 'partners' ? <PartnerForm {...formProps} /> : null}
      {editing && tab === 'news' ? <NewsForm {...formProps} /> : null}
      {editing && tab === 'leads' ? <LeadForm lead={editing.item} writable={writable} onClose={close} onSaved={saved} /> : null}
    </div>
  );
}
