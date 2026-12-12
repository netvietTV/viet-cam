// Nhập sản phẩm từ file CSV / Excel: chọn file → đọc trong trình duyệt → server kiểm tra từng dòng
// (xem trước) → bấm xác nhận mới ghi. Ô trống khi cập nhật = giữ nguyên. Sản phẩm mới mặc định ẨN
// (trừ khi cột Trạng thái ghi "Đang hiển thị") để không bán nhầm khi giá/ảnh chưa kiểm tra.

import { Icon } from '../../components/icon.tsx';
import { importProducts } from '../../services/admin.ts';
import type { ImportPreviewRow, ImportResponse } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { downloadCsv } from '../../lib/export.ts';
import { readSheet } from '../../lib/sheet-reader.ts';
import { Chip, Modal } from './ui.tsx';

/** Cột trong file → trường dữ liệu. So khớp không phân biệt hoa/thường và dấu. */
export const IMPORT_COLUMNS: { key: string; label: string; aliases: string[]; hint: string }[] = [
  { key: 'id', label: 'Mã SP', aliases: ['ma sp', 'ma san pham', 'id', 'sku'], hint: 'Để trống khi tạo mới. Có mã → cập nhật đúng sản phẩm đó.' },
  { key: 'name', label: 'Sản phẩm', aliases: ['san pham', 'ten san pham', 'ten sp', 'ten'], hint: 'Bắt buộc với sản phẩm mới. Không có Mã SP thì khớp theo tên.' },
  { key: 'category', label: 'Danh mục', aliases: ['danh muc', 'nhom', 'category'], hint: 'Tên hoặc mã danh mục, ví dụ "Gạo đặc sản" hoặc gao-dac-san.' },
  { key: 'price', label: 'Giá bán', aliases: ['gia ban', 'gia', 'don gia'], hint: 'Giá mỗi túi, ví dụ 185000 hoặc 185.000.' },
  { key: 'priceOld', label: 'Giá gốc', aliases: ['gia goc', 'gia cu', 'gia niem yet'], hint: 'Không bắt buộc — để hiện giá gạch ngang. Ghi 0 để bỏ.' },
  { key: 'stock', label: 'Tồn kho', aliases: ['ton kho', 'so luong', 'ton'], hint: 'Số túi thực tế. Đổi tồn kho sẽ ghi sổ kho "Kiểm kê".' },
  { key: 'weightKg', label: 'Khối lượng (kg)', aliases: ['khoi luong (kg)', 'khoi luong', 'kg', 'trong luong'], hint: 'Ví dụ 5 hoặc 2,5.' },
  { key: 'active', label: 'Trạng thái', aliases: ['trang thai', 'hien thi'], hint: '"Đang hiển thị" hoặc "Đã ẩn". Trống: sản phẩm mới sẽ ẩn.' },
  { key: 'thumb', label: 'Link ảnh', aliases: ['link anh', 'anh', 'anh dai dien', 'hinh anh', 'image'], hint: 'Bắt buộc với sản phẩm mới, bắt đầu bằng https://.' },
  { key: 'short', label: 'Mô tả ngắn', aliases: ['mo ta ngan', 'tom tat'], hint: 'Không bắt buộc.' },
  { key: 'description', label: 'Mô tả chi tiết', aliases: ['mo ta chi tiet', 'mo ta'], hint: 'Không bắt buộc.' },
  { key: 'brand', label: 'Thương hiệu', aliases: ['thuong hieu', 'brand'], hint: 'Không bắt buộc (mặc định Việt Cam).' },
  { key: 'badge', label: 'Nhãn', aliases: ['nhan', 'badge'], hint: 'Không bắt buộc, ví dụ "Mới".' },
];

const norm = (value: string) =>
  String(value || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ');

function mapRows(sheet: string[][]): { rows: Record<string, string>[]; recognized: string[]; unknown: string[] } {
  // Dòng tiêu đề = dòng đầu tiên có cột "Sản phẩm" hoặc "Mã SP" (bỏ qua dòng tiêu đề/ghi chú của file xuất).
  let headerAt = -1;
  let mapping: (string | null)[] = [];
  for (let r = 0; r < Math.min(sheet.length, 15); r += 1) {
    const cells = sheet[r].map(norm);
    const map = cells.map((cell) => {
      const col = IMPORT_COLUMNS.find((c) => c.aliases.includes(cell));
      return col ? col.key : null;
    });
    if (map.includes('name') || map.includes('id')) { headerAt = r; mapping = map; break; }
  }
  if (headerAt < 0) throw new Error('Không tìm thấy dòng tiêu đề. File cần có cột "Sản phẩm" hoặc "Mã SP" — tải file mẫu để xem cách đặt tên cột.');
  const recognized = IMPORT_COLUMNS.filter((c) => mapping.includes(c.key)).map((c) => c.label);
  const unknown = sheet[headerAt].filter((cell, i) => String(cell).trim() && !mapping[i]).map(String);
  const rows: Record<string, string>[] = [];
  for (let r = headerAt + 1; r < sheet.length; r += 1) {
    const cells = sheet[r] || [];
    if (!cells.some((c) => String(c).trim())) continue;
    const row: Record<string, string> = { __row: String(r + 1) };
    mapping.forEach((key, i) => { if (key) row[key] = String(cells[i] === undefined ? '' : cells[i]).trim(); });
    rows.push(row);
  }
  return { rows, recognized, unknown };
}

const ACTION: Record<string, { label: string; tone: string }> = {
  create: { label: 'Tạo mới', tone: 'green' },
  update: { label: 'Cập nhật', tone: 'blue' },
  same: { label: 'Không đổi', tone: 'grey' },
  skip: { label: 'Bỏ qua', tone: 'grey' },
  error: { label: 'Lỗi', tone: 'red' },
};

export function downloadImportTemplate(): void {
  downloadCsv('vietcam-mau-nhap-san-pham', IMPORT_COLUMNS.map((c) => ({ key: c.key, label: c.label })), []);
}

export function ProductImportModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [fileName, setFileName] = React.useState('');
  const [rows, setRows] = React.useState<Record<string, string>[] | null>(null);
  const [columns, setColumns] = React.useState<{ recognized: string[]; unknown: string[] }>({ recognized: [], unknown: [] });
  const [preview, setPreview] = React.useState<ImportResponse | null>(null);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [onlyIssues, setOnlyIssues] = React.useState(false);

  const pick = async (event: any) => {
    const file: File | undefined = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    setPreview(null);
    setRows(null);
    setFileName(file.name);
    setBusy(true);
    try {
      const sheet = await readSheet(file);
      const mapped = mapRows(sheet);
      if (!mapped.rows.length) throw new Error('File không có dòng dữ liệu nào bên dưới dòng tiêu đề');
      if (mapped.rows.length > 500) throw new Error('Mỗi lần nhập tối đa 500 dòng (file có ' + mapped.rows.length + ' dòng). Hãy chia nhỏ file.');
      setRows(mapped.rows);
      setColumns({ recognized: mapped.recognized, unknown: mapped.unknown });
      setPreview(await importProducts(mapped.rows, true));
    } catch (readError) {
      setError(errorMessage(readError));
    } finally {
      setBusy(false);
    }
  };

  const commit = async () => {
    if (!rows || !preview) return;
    setBusy(true);
    setError('');
    try {
      const result = await importProducts(rows, false);
      const s = result.summary;
      toast('Đã nhập: ' + s.create + ' sản phẩm mới, ' + s.update + ' cập nhật' + (s.error ? ' · bỏ qua ' + s.error + ' dòng lỗi' : ''), 'ok');
      onDone();
    } catch (commitError) {
      setError(errorMessage(commitError));
      setBusy(false);
    }
  };

  const s = preview ? preview.summary : null;
  const writable = s ? s.create + s.update : 0;
  const shown: ImportPreviewRow[] = preview ? preview.rows.filter((r) => !onlyIssues || r.action === 'error') : [];

  return (
    <Modal
      title="Nhập sản phẩm từ file"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
          <button className="btn" type="button" id="import-commit" disabled={busy || !writable} onClick={commit}>
            {busy && preview ? 'Đang nhập…' : writable ? 'Nhập ' + writable + ' dòng' + (s && s.error ? ' (bỏ qua ' + s.error + ' dòng lỗi)' : '') : 'Nhập'}
          </button>
        </>
      }
    >
      <div className="import-pick">
        <label className="btn btn-ghost" htmlFor="import-file">
          <Icon name="upload" size={15} /> {fileName ? 'Chọn file khác' : 'Chọn file CSV / Excel'}
        </label>
        <input id="import-file" type="file" accept=".csv,.xlsx,.xls,text/csv" style={{ display: 'none' }} onChange={pick} />
        <button className="btn btn-ghost" type="button" onClick={downloadImportTemplate}>
          <Icon name="download" size={15} /> Tải file mẫu
        </button>
        {fileName ? <span className="tiny muted">{fileName}</span> : null}
      </div>

      {!preview && !busy ? (
        <div className="import-help">
          <p className="tiny">
            Nhận file <b>.csv</b>, <b>.xlsx</b> hoặc file <b>Excel xuất từ trang này</b>. Mẹo: bấm <b>Xuất → Excel</b> ở danh sách
            sản phẩm, sửa giá/tồn kho trong file rồi nhập lại. Ô để trống sẽ giữ nguyên giá trị cũ.
          </p>
          <table className="import-cols">
            <tbody>
              {IMPORT_COLUMNS.map((c) => (
                <tr key={c.key}>
                  <td><b>{c.label}</b></td>
                  <td className="tiny muted">{c.hint}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {busy && !preview ? <p className="tiny muted">Đang đọc và kiểm tra file…</p> : null}
      {error ? <div className="form-error">{error}</div> : null}

      {preview && s ? (
        <>
          <div className="import-summary">
            <span><b>{s.total}</b> dòng</span>
            <Chip tone="green">{s.create + ' tạo mới'}</Chip>
            <Chip tone="blue">{s.update + ' cập nhật'}</Chip>
            {s.same ? <Chip tone="grey">{s.same + ' không đổi'}</Chip> : null}
            {s.error ? <Chip tone="red">{s.error + ' lỗi'}</Chip> : null}
            {s.error ? (
              <label className="tiny" style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="checkbox" checked={onlyIssues} onChange={(e: any) => setOnlyIssues(e.target.checked)} /> Chỉ xem dòng lỗi
              </label>
            ) : null}
          </div>
          <p className="tiny muted">
            Cột nhận được: {columns.recognized.join(', ') || '—'}
            {columns.unknown.length ? ' · Bỏ qua cột: ' + columns.unknown.join(', ') : ''}
          </p>
          <div className="adm-table-wrap import-table">
            <table className="adm-table">
              <thead>
                <tr><th>Dòng</th><th>Sản phẩm</th><th>Kết quả</th><th>Chi tiết</th></tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.row} className={r.action === 'error' ? 'row-error' : ''}>
                    <td className="tiny">{r.row}</td>
                    <td>{r.name || <span className="muted">—</span>}</td>
                    <td><Chip tone={(ACTION[r.action] || ACTION.skip).tone}>{(ACTION[r.action] || ACTION.skip).label}</Chip></td>
                    <td className="tiny">
                      {r.errors.length ? <span className="text-danger">{r.errors.join(' · ')}</span> : r.changes.length ? 'Đổi: ' + r.changes.join(', ') : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {s.create ? <p className="tiny muted">Sản phẩm mới sẽ ở trạng thái <b>Đã ẩn</b> nếu cột Trạng thái để trống — kiểm tra rồi bật hiển thị sau.</p> : null}
        </>
      ) : null}
    </Modal>
  );
}
