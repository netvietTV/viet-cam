// Phân hệ nội bộ — Trung tâm quản lý hồ sơ tài sản & đầu tư: 4 thư mục, tệp riêng tư, theo dõi giá trị /
// tồn kho / tiến độ, xuất bộ hồ sơ trình ngân hàng. Không có phần nào hiển thị trên website công khai.

import { DatePicker, todayIso } from '../../components/date-picker.tsx';
import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { errorMessage } from '../../lib/api.ts';
import { downloadDossierZip, printDossier, saveBlob } from '../../lib/bank-dossier.ts';
import { formatDate } from '../../lib/format.ts';
import { fileSizeText } from '../../services/credit.ts';
import { toast } from '../toast/store.ts';
import { canWrite } from '../../admin/perms.ts';
import {
  createAssetRecord, createDossier, deleteAssetFile, deleteAssetRecord, fetchAssetHistory, fetchAssets, loadAssetFile, updateAssetFile,
  updateAssetRecord, uploadAssetFile,
  type AssetFile, type AssetFolder, type AssetHistory, type AssetOverview, type AssetRecord, type Dossier,
} from '../../services/assets.ts';
import {
  DETAIL_LABELS, DOC_LABELS, QTY_LABEL, UNITS_BY_KIND, UNIT_LABELS, VALUE_LABEL, dmy, qtyText, recordLines, statusLabel, statusOptions, statusTone, valueText,
} from './asset-labels.ts';
import { Chip, Kpi, Modal, ModuleHead, Progress, confirmDialog } from './ui.tsx';

const MODULE = 'ho-so-tai-san';
const BANKS = ['BIDV', 'Vietcombank', 'VietinBank', 'Agribank', 'MB', 'Techcombank', 'ACB', 'Sacombank'];
const FILE_ACCEPT = 'application/pdf,image/jpeg,image/png';

const sum = (list: AssetRecord[], pick: (r: AssetRecord) => number | null) => list.reduce((total, r) => total + (pick(r) || 0), 0);
const vn = (n: number, digits = 2) => n.toLocaleString('vi-VN', { maximumFractionDigits: digits });
/** Số tiền gọn nhưng giữ 2 số lẻ: 12,5 tỷ không bị làm tròn thành 13 tỷ. */
const shortMoney = (n: number) => (n >= 1e9 ? vn(n / 1e9) + ' tỷ đồng' : n >= 1e6 ? vn(n / 1e6) + ' triệu đồng' : vn(n) + ' đồng');

/** Mở tệp trong tab mới. Mở tab trước (trong cú bấm) để trình duyệt không chặn. */
async function openFile(file: AssetFile) {
  const tab = window.open('', '_blank');
  if (tab) tab.document.write('<p style="font-family:sans-serif;padding:24px">Đang mở tệp…</p>');
  try {
    const url = URL.createObjectURL(await loadAssetFile(file));
    if (tab) tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 10 * 60000);
  } catch (error) {
    if (tab) tab.close();
    toast(errorMessage(error), 'err');
  }
}

async function saveFile(file: AssetFile) {
  try { saveBlob(await loadAssetFile(file), file.name); } catch (error) { toast(errorMessage(error), 'err'); }
}

// ---------------------------------------------------------------- thêm / sửa mục

function MoneyInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const n = Number(value);
  return (
    <>
      <input className="input" id={id} inputMode="numeric" value={value ? Number(value).toLocaleString('vi-VN') : ''} placeholder="Để trống nếu chưa có"
        onChange={(e: any) => onChange(e.target.value.replace(/\D/g, '').slice(0, 15))} />
      {n >= 1000000 ? <span className="tiny muted">≈ {shortMoney(n)}</span> : null}
    </>
  );
}

function RecordForm({ folder, record, onClose, onSaved }: { folder: AssetFolder; record: AssetRecord | null; onClose: () => void; onSaved: () => void }) {
  const kind = folder.kind;
  const text = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v));
  const [form, setForm] = React.useState<Record<string, string>>({
    title: record?.title || '', status: record?.status || statusOptions(kind)[0][0], location: record?.location || '', owner: record?.owner || '',
    note: record?.note || '', unit: record?.unit || UNITS_BY_KIND[kind][0], value: text(record?.value), quantity: text(record?.quantity),
    spent: text(record?.spent), progress: text(record?.progress), valuedOn: record?.valuedOn || '', startOn: record?.startOn || '', dueOn: record?.dueOn || '',
    changeNote: '',
  });
  const [details, setDetails] = React.useState<Record<string, string>>({ ...(record?.details || {}) });
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const set = (key: string) => (value: any) => setForm((f) => ({ ...f, [key]: value && value.target ? value.target.value : value }));

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const body = { ...form, details, folder: folder.key, version: record?.version };
      if (record) await updateAssetRecord(record.id, body);
      else await createAssetRecord(body);
      toast(record ? 'Đã lưu ' + form.title : 'Đã thêm ' + form.title, 'ok');
      onSaved();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };

  const field = (key: string, label: string, input: any) => (
    <div className="field"><label htmlFor={'as-' + key}>{label}</label>{input}</div>
  );
  const input = (key: string, max: number, placeholder = '') => (
    <input className="input" id={'as-' + key} value={form[key]} maxLength={max} placeholder={placeholder} onChange={set(key)} />
  );

  return (
    <Modal title={record ? 'Cập nhật: ' + record.title : 'Thêm mục vào ' + folder.name} onClose={onClose} size="lg"
      footer={<>
        {error ? <span className="form-error as-foot-error" role="alert">{error}</span> : null}
        <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
        <button className="btn" type="button" id="as-save" disabled={saving} onClick={save}>{saving ? 'Đang lưu…' : 'Lưu'}</button>
      </>}>
      <div className="grid-2">
        {field('title', 'Tên mục *', input('title', 160, { land: 'VD: Thửa đất mặt tiền…', stock: 'VD: Gạo ST25 kho chính', project: 'VD: Giải phóng mặt bằng' }[kind]))}
        {field('status', 'Trạng thái', (
          <select className="select" id="as-status" value={form.status} onChange={set('status')}>
            {statusOptions(kind).map(([k, label]) => <option value={k} key={k}>{label}</option>)}
          </select>
        ))}
        {field('quantity', QTY_LABEL[kind], (
          <div className="as-qty">
            <input className="input" id="as-quantity" type="number" min={0} step="any" value={form.quantity} onChange={set('quantity')} />
            <select className="select" aria-label="Đơn vị" value={form.unit} onChange={set('unit')}>
              {UNITS_BY_KIND[kind].map((u) => <option value={u} key={u}>{UNIT_LABELS[u]}</option>)}
            </select>
          </div>
        ))}
        {field('value', VALUE_LABEL[kind] + ' (₫)', <MoneyInput id="as-value" value={form.value} onChange={set('value')} />)}
        {field('valuedOn', 'Ngày xác định giá trị', <DatePicker id="as-valuedOn" value={form.valuedOn} max={todayIso()} onChange={set('valuedOn')} />)}
        {kind === 'project' ? <>
          {field('spent', 'Đã giải ngân (₫)', <MoneyInput id="as-spent" value={form.spent} onChange={set('spent')} />)}
          {field('progress', 'Tiến độ (%)', <input className="input" id="as-progress" type="number" min={0} max={100} value={form.progress} onChange={set('progress')} />)}
          {field('startOn', 'Ngày bắt đầu', <DatePicker id="as-startOn" value={form.startOn} onChange={set('startOn')} />)}
          {field('dueOn', 'Dự kiến hoàn thành', <DatePicker id="as-dueOn" value={form.dueOn} onChange={set('dueOn')} />)}
        </> : null}
        {field('location', kind === 'stock' ? 'Kho / địa điểm' : 'Địa điểm', input('location', 300))}
        {field('owner', kind === 'land' ? 'Người đứng tên' : 'Người phụ trách', input('owner', 160))}
        {DETAIL_LABELS[kind].map(([key, label]) => (
          <div className="field" key={key}>
            <label htmlFor={'asd-' + key}>{label}</label>
            {key === 'certificateDate'
              ? <DatePicker id={'asd-' + key} value={details[key] || ''} max={todayIso()} onChange={(v) => setDetails((d) => ({ ...d, [key]: v }))} />
              : <input className="input" id={'asd-' + key} value={details[key] || ''} maxLength={200} onChange={(e: any) => setDetails((d) => ({ ...d, [key]: e.target.value }))} />}
          </div>
        ))}
      </div>
      {field('note', 'Ghi chú nội bộ (không đưa vào bộ hồ sơ ngân hàng)', <textarea className="textarea" id="as-note" rows={2} maxLength={2000} value={form.note} onChange={set('note')} />)}
      {record ? field('changeNote', 'Nội dung cập nhật lần này (lưu vào lịch sử)', input('changeNote', 300, 'VD: Kiểm kê cuối tháng, giải ngân đợt 2…')) : null}
    </Modal>
  );
}

// ---------------------------------------------------------------- chi tiết mục

function RecordView({ folder, record, files, writable, onClose, onEdit, onUpload, onChanged }: {
  folder: AssetFolder; record: AssetRecord; files: AssetFile[]; writable: boolean; onClose: () => void; onEdit: () => void; onUpload: () => void; onChanged: () => void;
}) {
  const { data, error } = useLoad<{ history: AssetHistory[] }>(() => fetchAssetHistory(record.id), [record.id, record.version]);
  const remove = async () => {
    if (!(await confirmDialog({ title: 'Xoá mục "' + record.title + '"?', message: 'Mục sẽ không còn trong danh sách. Các bộ hồ sơ đã xuất trước đó vẫn giữ nguyên.', confirmLabel: 'Xoá mục', tone: 'danger' }))) return;
    try { await deleteAssetRecord(record.id); toast('Đã xoá ' + record.title, 'ok'); onClose(); onChanged(); } catch (e) { toast(errorMessage(e), 'err'); }
  };
  return (
    <Modal title={record.title} onClose={onClose} size="lg"
      footer={writable ? <>
        <button className="btn btn-ghost as-del" type="button" onClick={remove}><Icon name="trash-2" size={15} /> Xoá</button>
        <button className="btn btn-ghost" type="button" onClick={onUpload}><Icon name="upload" size={15} /> Tải tệp lên</button>
        <button className="btn" type="button" id="as-edit" onClick={onEdit}><Icon name="pencil-line" size={15} /> Cập nhật</button>
      </> : undefined}>
      <dl className="as-info">
        {recordLines(record, folder.kind).map(([label, text]) => <div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}
        {record.note ? <div className="wide"><dt>Ghi chú nội bộ</dt><dd>{record.note}</dd></div> : null}
      </dl>
      <h4 className="as-h">Tệp đính kèm ({files.length})</h4>
      {files.length ? <FileList files={files} records={[]} writable={writable} onChanged={onChanged} /> : <p className="tiny muted">Chưa có tệp nào cho mục này.</p>}
      <h4 className="as-h">Lịch sử theo dõi</h4>
      {error ? <p className="form-error">{error}</p> : !data ? <LoadingRow text="Đang tải lịch sử…" /> : (
        <ul className="as-history">
          {data.history.map((h) => (
            <li key={h.id}>
              <span className="tiny muted">{formatDate(h.createdAt)}</span>
              <div>
                <b>{[h.progress === null ? '' : h.progress + '%', valueText(h.value), h.spent === null ? '' : 'giải ngân ' + valueText(h.spent), qtyText(h)].filter(Boolean).join(' · ') || 'Chưa có số liệu'}</b>
                <span className="tiny muted">{[statusLabel(folder.kind, h.status), h.note, h.by].filter(Boolean).join(' · ')}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- tệp

/** records rỗng = đang xem trong một mục (không cần ô chuyển mục). */
function FileList({ files, records, writable, onChanged }: { files: AssetFile[]; records: AssetRecord[]; writable: boolean; onChanged: () => void }) {
  const run = async (work: () => Promise<unknown>, done: string) => {
    try { await work(); toast(done, 'ok'); } catch (e) { toast(errorMessage(e), 'err'); }
    onChanged();
  };
  const remove = async (f: AssetFile) => {
    if (await confirmDialog({ title: 'Gỡ tệp "' + f.name + '"?', message: 'Tệp bị xoá hẳn khỏi kho lưu trữ, không khôi phục được.', confirmLabel: 'Gỡ tệp', tone: 'danger' })) run(() => deleteAssetFile(f.id), 'Đã gỡ tệp');
  };
  return (
    <ul className="as-files">
      {files.map((f) => (
        <li key={f.id}>
          <Icon name={f.contentType === 'application/pdf' ? 'file-text' : 'image'} size={20} />
          <div className="as-file-main">
            <button className="link-btn" type="button" onClick={() => openFile(f)}>{f.name}</button>
            <span className="tiny muted">{writable ? '' : (DOC_LABELS[f.docType] || 'Khác') + ' · '}{fileSizeText(f.size)} · {formatDate(f.createdAt)}</span>
          </div>
          {writable ? (
            <div className="as-file-sel">
              <select className="select" aria-label={'Loại tài liệu của ' + f.name} value={f.docType} onChange={(e: any) => run(() => updateAssetFile(f.id, { docType: e.target.value }), 'Đã đổi loại tài liệu')}>
                {Object.entries(DOC_LABELS).map(([k, label]) => <option value={k} key={k}>{label}</option>)}
              </select>
              {records.length ? (
                <select className="select" aria-label={'Mục của ' + f.name} value={f.recordId} onChange={(e: any) => run(() => updateAssetFile(f.id, { recordId: e.target.value }), 'Đã chuyển tệp')}>
                  <option value="">Tệp chung của thư mục</option>
                  {records.map((r) => <option value={r.id} key={r.id}>{r.title}</option>)}
                </select>
              ) : null}
            </div>
          ) : null}
          <div className="as-file-act">
            <button className="btn btn-ghost btn-sm" type="button" aria-label={'Tải về ' + f.name} title="Tải về" onClick={() => saveFile(f)}><Icon name="download" size={15} /></button>
            {writable ? <button className="btn btn-ghost btn-sm" type="button" aria-label={'Gỡ ' + f.name} title="Gỡ tệp" onClick={() => remove(f)}><Icon name="trash-2" size={15} /></button> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function UploadForm({ folder, records, recordId, maxBytes, onClose, onChanged }: {
  folder: AssetFolder; records: AssetRecord[]; recordId: string; maxBytes: number; onClose: () => void; onChanged: () => void;
}) {
  const [target, setTarget] = React.useState(recordId);
  const [docType, setDocType] = React.useState('');
  const [items, setItems] = React.useState<{ file: File; progress: number; error: string; done: boolean }[]>([]);
  const [busy, setBusy] = React.useState(false);
  const patchItem = (index: number, next: object) => setItems((list) => list.map((it, i) => (i === index ? { ...it, ...next } : it)));

  const pick = (event: any) => {
    const chosen = (Array.from(event.target.files || []) as File[]).map((file) => ({
      file, progress: 0, done: false,
      error: !FILE_ACCEPT.split(',').includes(file.type) ? 'Chỉ nhận PDF, JPG, PNG' : file.size > maxBytes ? 'Quá ' + fileSizeText(maxBytes) : '',
    }));
    setItems((list) => [...list, ...chosen]);
    event.target.value = '';
  };
  const waiting = items.filter((it) => !it.done && !it.error).length;

  const start = async () => {
    setBusy(true);
    let ok = 0;
    let failed = items.filter((it) => it.error).length;
    for (let i = 0; i < items.length; i += 1) {
      if (items[i].done || items[i].error) continue;
      try {
        await uploadAssetFile(items[i].file, { folder: folder.key, recordId: target, docType }, (progress) => patchItem(i, { progress }));
        patchItem(i, { done: true, progress: 1 });
        ok += 1;
      } catch (e) {
        failed += 1;
        patchItem(i, { error: errorMessage(e) });
      }
    }
    setBusy(false);
    if (ok) { toast('Đã tải lên ' + ok + ' tệp', 'ok'); onChanged(); }
    if (ok && !failed) onClose();
  };

  return (
    <Modal title={'Tải tệp lên: ' + folder.name} onClose={() => { if (!busy) onClose(); }}
      footer={<>
        <button className="btn btn-ghost" type="button" disabled={busy} onClick={onClose}>Đóng</button>
        <button className="btn" type="button" id="as-upload" disabled={busy || !waiting || !docType} onClick={start}>{busy ? 'Đang tải lên…' : waiting ? 'Tải lên ' + waiting + ' tệp' : 'Tải lên'}</button>
      </>}>
      <div className="field">
        <label htmlFor="as-doctype">Loại tài liệu *</label>
        <select className="select" id="as-doctype" value={docType} disabled={busy} onChange={(e: any) => setDocType(e.target.value)}>
          <option value="">Chọn loại tài liệu</option>
          {Object.entries(DOC_LABELS).map(([k, label]) => <option value={k} key={k}>{label}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="as-target">Thuộc mục</label>
        <select className="select" id="as-target" value={target} disabled={busy} onChange={(e: any) => setTarget(e.target.value)}>
          <option value="">Tệp chung của thư mục</option>
          {records.map((r) => <option value={r.id} key={r.id}>{r.title}</option>)}
        </select>
      </div>
      <label className={'as-drop' + (busy ? ' off' : '')}>
        <Icon name="upload" size={22} />
        <b>Chọn tệp PDF hoặc hình ảnh</b>
        <span className="tiny muted">Chọn được nhiều tệp, mỗi tệp tối đa {fileSizeText(maxBytes)}</span>
        <input type="file" id="as-files" multiple accept={FILE_ACCEPT} disabled={busy} onChange={pick} />
      </label>
      {items.length ? (
        <ul className="as-queue">
          {items.map((it, i) => (
            <li key={i}>
              <span>{it.file.name}</span>
              <span className={'tiny ' + (it.error ? 'as-err' : 'muted')}>{it.error || (it.done ? 'Xong' : fileSizeText(it.file.size))}</span>
              {!it.error ? <Progress value={it.progress * 100} tone="green" /> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </Modal>
  );
}

// ---------------------------------------------------------------- bộ hồ sơ ngân hàng

function DossierButtons({ dossier, data }: { dossier: Dossier; data: AssetOverview }) {
  const [busy, setBusy] = React.useState('');
  const zip = async () => {
    setBusy('Đang chuẩn bị…');
    try {
      const missing = await downloadDossierZip(dossier, data.folders, data.files, setBusy);
      toast(missing.length ? 'Đã tải, nhưng thiếu ' + missing.length + ' tệp đã bị gỡ: ' + missing.join(', ') : 'Đã tải bộ hồ sơ ' + dossier.code, missing.length ? 'err' : 'ok');
    } catch (e) { toast(errorMessage(e), 'err'); }
    setBusy('');
  };
  return (
    <div className="as-dos-act">
      <button className="btn btn-ghost btn-sm" type="button" onClick={() => printDossier(dossier, data.folders)}><Icon name="printer" size={15} /> In / Lưu PDF</button>
      <button className="btn btn-sm" type="button" disabled={!!busy} onClick={zip}><Icon name="download" size={15} /> {busy || 'Tải trọn bộ (ZIP)'}</button>
    </div>
  );
}

function DossierForm({ data, onClose, onChanged }: { data: AssetOverview; onClose: () => void; onChanged: () => void }) {
  const [bank, setBank] = React.useState('BIDV');
  const [purpose, setPurpose] = React.useState('');
  const [records, setRecords] = React.useState<Set<string>>(new Set());
  const [files, setFiles] = React.useState<Set<string>>(new Set());
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const [made, setMade] = React.useState<Dossier | null>(null);

  const flip = (set: Set<string>, ids: string[], on: boolean) => {
    const next = new Set(set);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    return next;
  };
  const create = async () => {
    setSaving(true);
    setError('');
    try {
      const result = await createDossier({ bank, purpose, recordIds: [...records], fileIds: [...files] });
      setMade(result.dossier);
      onChanged();
    } catch (e) { setError(errorMessage(e)); }
    setSaving(false);
  };

  if (made) {
    return (
      <Modal title={'Bộ hồ sơ ' + made.code} onClose={onClose} footer={<button className="btn btn-ghost" type="button" onClick={onClose}>Đóng</button>}>
        <div className="adm-ok">Đã lập bộ hồ sơ trình {made.bank}: {made.content.records.length} mục, {made.content.files.length} tệp.</div>
        <p className="tiny muted">File ZIP gồm danh mục hồ sơ (Word) và toàn bộ tệp đã chọn, xếp theo thư mục. Kiểm tra lại trước khi gửi ngân hàng.</p>
        <DossierButtons dossier={made} data={data} />
      </Modal>
    );
  }

  const size = data.files.filter((f) => files.has(f.id)).reduce((t, f) => t + f.size, 0);
  const blank = !data.records.length && !data.files.length;
  return (
    <Modal title="Xuất bộ hồ sơ ngân hàng" onClose={onClose} size="lg"
      footer={<>
        <span className="tiny muted as-foot-sum">{records.size} mục · {files.size} tệp{size ? ' · ' + fileSizeText(size) : ''}</span>
        <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
        <button className="btn" type="button" id="as-dossier-make" disabled={saving || bank.trim().length < 2 || (!records.size && !files.size)} onClick={create}>{saving ? 'Đang lập…' : 'Lập bộ hồ sơ'}</button>
      </>}>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="as-bank">Ngân hàng nhận</label>
          <input className="input" id="as-bank" list="as-banks" value={bank} maxLength={120} placeholder="VD: BIDV chi nhánh…" onChange={(e: any) => setBank(e.target.value)} />
          <datalist id="as-banks">{BANKS.map((b) => <option value={b} key={b} />)}</datalist>
        </div>
        <div className="field">
          <label htmlFor="as-purpose">Mục đích</label>
          <input className="input" id="as-purpose" value={purpose} maxLength={500} placeholder="VD: Đề nghị cấp hạn mức tín dụng" onChange={(e: any) => setPurpose(e.target.value)} />
        </div>
      </div>
      {error ? <div className="form-error" role="alert">{error}</div> : null}
      {blank ? <div className="adm-warn">Chưa có mục hoặc tệp nào. Hãy thêm vào các thư mục trước.</div> : data.folders.map((folder) => {
        const rs = data.records.filter((r) => r.folder === folder.key);
        const fs = data.files.filter((f) => f.folder === folder.key);
        if (!rs.length && !fs.length) return null;
        const all = rs.every((r) => records.has(r.id)) && fs.every((f) => files.has(f.id));
        const file = (f: AssetFile) => (
          <label className="as-pick file" key={f.id}>
            <input type="checkbox" checked={files.has(f.id)} onChange={(e: any) => setFiles(flip(files, [f.id], e.target.checked))} />
            <span>{f.name} <span className="tiny muted">{DOC_LABELS[f.docType]}</span></span>
          </label>
        );
        const loose = fs.filter((f) => !f.recordId);
        return (
          <fieldset className="as-pick-group" key={folder.key}>
            <legend>{folder.name}</legend>
            <label className="as-pick all">
              <input type="checkbox" checked={all} onChange={(e: any) => {
                setRecords(flip(records, rs.map((r) => r.id), e.target.checked));
                setFiles(flip(files, fs.map((f) => f.id), e.target.checked));
              }} />
              <span>Chọn cả thư mục</span>
            </label>
            {rs.map((r) => (
              <React.Fragment key={r.id}>
                <label className="as-pick">
                  <input type="checkbox" checked={records.has(r.id)} onChange={(e: any) => setRecords(flip(records, [r.id], e.target.checked))} />
                  <span><b>{r.title}</b> <span className="tiny muted">{valueText(r.value)}</span></span>
                </label>
                {fs.filter((f) => f.recordId === r.id).map(file)}
              </React.Fragment>
            ))}
            {loose.map(file)}
          </fieldset>
        );
      })}
    </Modal>
  );
}

// ---------------------------------------------------------------- màn chính

type Dialog = { type: 'form' | 'view'; id: string } | { type: 'upload'; id: string } | { type: 'dossier' } | null;

export function AssetsModule() {
  const { data, error, loading, reload } = useLoad<AssetOverview>(() => fetchAssets(), []);
  const [folderKey, setFolderKey] = React.useState('');
  const [dialog, setDialog] = React.useState<Dialog>(null);
  const writable = canWrite(MODULE);

  if (loading && !data) return <LoadingRow text="Đang tải hồ sơ…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const open = data.records.filter((r) => r.status !== 'closed');
  const ofKind = (kind: string) => open.filter((r) => data.folders.find((f) => f.key === r.folder)?.kind === kind);
  const land = ofKind('land');
  const stock = ofKind('stock');
  const projects = ofKind('project');
  const m2 = sum(land, (r) => (r.quantity === null ? null : r.unit === 'ha' ? r.quantity * 10000 : r.quantity));
  const kg = sum(stock, (r) => (r.unit === 'tan' ? (r.quantity || 0) * 1000 : r.unit === 'kg' ? r.quantity : 0));
  const bags = sum(stock, (r) => (r.unit === 'bao' ? r.quantity : 0));

  const folder = data.folders.find((f) => f.key === folderKey) || data.folders[0];
  const records = data.records.filter((r) => r.folder === folder.key);
  const files = data.files.filter((f) => f.folder === folder.key);
  const current = dialog && 'id' in dialog ? data.records.find((r) => r.id === dialog.id) || null : null;
  const close = () => setDialog(null);

  return (
    <>
      <ModuleHead title="Trung tâm quản lý hồ sơ tài sản & đầu tư" sub="Khu vực nội bộ, không hiển thị trên website. Mọi lượt mở, tải tệp và xuất hồ sơ đều được ghi nhật ký.">
        {writable ? <button className="btn" type="button" id="as-dossier" onClick={() => setDialog({ type: 'dossier' })}><Icon name="landmark" size={15} /> Xuất bộ hồ sơ ngân hàng</button> : null}
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Giá trị đất đai" value={shortMoney(sum(land, (r) => r.value))} sub={m2 ? vn(m2) + ' m²' : 'Chưa nhập diện tích'} icon="map" />
        <Kpi label="Giá trị lúa, gạo tồn kho" value={shortMoney(sum(stock, (r) => r.value))} sub={[kg ? vn(kg / 1000) + ' tấn' : '', bags ? vn(bags) + ' bao' : ''].filter(Boolean).join(' + ') || 'Chưa nhập số lượng'} icon="wheat" />
        <Kpi label="Tổng mức đầu tư dự án" value={shortMoney(sum(projects, (r) => r.value))} sub={'Đã giải ngân ' + shortMoney(sum(projects, (r) => r.spent))} icon="factory" />
        <Kpi label="Tài liệu lưu trữ" value={data.files.length} sub={data.files.length ? fileSizeText(data.files.reduce((t, f) => t + f.size, 0)) : 'Chưa có tệp'} icon="files" />
      </div>

      <div className="as-folders" role="tablist" aria-label="Thư mục hồ sơ">
        {data.folders.map((f) => {
          const rs = data.records.filter((r) => r.folder === f.key);
          const tracked = rs.filter((r) => r.progress !== null);
          const average = tracked.length ? Math.round(sum(tracked, (r) => r.progress) / tracked.length) : null;
          return (
            <button type="button" role="tab" id={'as-folder-' + f.key} aria-selected={f.key === folder.key} className={'as-folder' + (f.key === folder.key ? ' active' : '')} key={f.key} onClick={() => setFolderKey(f.key)}>
              <Icon name={f.icon} size={22} />
              <b>{f.name}</b>
              <span className="tiny muted">{rs.length} mục · {data.files.filter((x) => x.folder === f.key).length} tệp</span>
              {average !== null ? <span className="as-avg"><Progress value={average} tone="green" /><span className="tiny">{average}%</span></span> : null}
            </button>
          );
        })}
      </div>

      <section className="adm-panel">
        <div className="adm-panel-head">
          <h2>{folder.name}</h2>
          {writable ? (
            <div className="adm-toolbar">
              <button className="btn btn-ghost btn-sm" type="button" id="as-upload-open" onClick={() => setDialog({ type: 'upload', id: '' })}><Icon name="upload" size={15} /> Tải tệp lên</button>
              <button className="btn btn-sm" type="button" id="as-add" onClick={() => setDialog({ type: 'form', id: '' })}><Icon name="plus" size={15} /> Thêm mục</button>
            </div>
          ) : null}
        </div>
        {folder.kind === 'stock' ? (
          <p className="as-web">Tham khảo: website đang bán {vn(data.webStock.bags)} túi ({vn(data.webStock.kg / 1000)} tấn), trị giá {shortMoney(data.webStock.value)} theo giá bán lẻ. Số này không cộng vào hồ sơ.</p>
        ) : null}
        {records.length ? (
          <div className="adm-scroll-x">
            <table className="tbl">
              <thead><tr><th>Tên mục</th><th>{QTY_LABEL[folder.kind]}</th><th>{VALUE_LABEL[folder.kind]}</th>{folder.kind === 'project' ? <th>Tiến độ</th> : null}<th>Trạng thái</th><th>Tệp</th></tr></thead>
              <tbody>
                {records.map((r) => {
                  const late = folder.kind === 'project' && r.dueOn && r.dueOn < todayIso() && r.status !== 'done';
                  return (
                    <tr key={r.id}>
                      <td><button className="link-btn as-name" type="button" onClick={() => setDialog({ type: 'view', id: r.id })}>{r.title}</button>{r.location ? <div className="tiny muted">{r.location}</div> : null}</td>
                      <td>{qtyText(r) || '—'}</td>
                      <td>{valueText(r.value) || '—'}{r.valuedOn ? <div className="tiny muted">tại {dmy(r.valuedOn)}</div> : null}</td>
                      {folder.kind === 'project' ? <td>{r.progress === null ? '—' : <span className="as-avg"><Progress value={r.progress} tone="green" /><span className="tiny">{r.progress}%</span></span>}{r.dueOn ? <div className={'tiny ' + (late ? 'as-err' : 'muted')}>{late ? 'Quá hạn ' : 'Hạn '}{dmy(r.dueOn)}</div> : null}</td> : null}
                      <td><Chip tone={statusTone(r.status)}>{statusLabel(folder.kind, r.status)}</Chip></td>
                      <td>{files.filter((f) => f.recordId === r.id).length}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="as-empty">{{ land: 'Chưa có thửa đất nào. Thêm mục cho từng thửa để theo dõi diện tích, giá trị và giấy chứng nhận.', stock: 'Chưa có lô hàng nào. Thêm mục cho từng lô lúa, gạo để theo dõi số lượng và giá trị.', project: 'Chưa có hạng mục nào. Thêm mục cho từng hạng mục để theo dõi vốn và tiến độ.' }[folder.kind]}</p>
        )}
        <div className="as-file-panel">
          <h3>Tài liệu trong thư mục ({files.length})</h3>
          {files.length ? <FileList files={files} records={records} writable={writable} onChanged={reload} /> : <p className="tiny muted">Chưa có tài liệu nào.</p>}
        </div>
      </section>

      {data.dossiers.length ? (
        <section className="adm-panel">
          <div className="adm-panel-head"><h2>Bộ hồ sơ ngân hàng đã lập</h2></div>
          <div className="adm-panel-body adm-list">
            {data.dossiers.map((d) => (
              <div className="as-dossier" key={d.id}>
                <div>
                  <b>{d.bank}</b> <span className="adm-code">{d.code}</span>
                  <div className="tiny muted">{[formatDate(d.createdAt), d.content.records.length + ' mục', d.content.files.length + ' tệp', d.content.purpose, d.createdBy].filter(Boolean).join(' · ')}</div>
                </div>
                <DossierButtons dossier={d} data={data} />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {dialog?.type === 'form' ? <RecordForm folder={folder} record={current} onClose={close} onSaved={() => { close(); reload(); }} /> : null}
      {dialog?.type === 'view' && current ? (
        <RecordView folder={folder} record={current} files={files.filter((f) => f.recordId === current.id)} writable={writable} onClose={close} onChanged={reload}
          onEdit={() => setDialog({ type: 'form', id: current.id })} onUpload={() => setDialog({ type: 'upload', id: current.id })} />
      ) : null}
      {dialog?.type === 'upload' ? <UploadForm folder={folder} records={records} recordId={dialog.id} maxBytes={data.maxFileBytes} onClose={close} onChanged={reload} /> : null}
      {dialog?.type === 'dossier' ? <DossierForm data={data} onClose={close} onChanged={reload} /> : null}
    </>
  );
}
