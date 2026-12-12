// Phân hệ Hệ thống — Sao lưu dữ liệu: tải toàn bộ dữ liệu (trừ mật khẩu) về máy dưới dạng JSON.
// Mỗi lần tải được ghi vào nhật ký thao tác. Khôi phục làm bằng script có kiểm soát (README),
// không đặt nút "khôi phục" trên web để tránh ghi đè dữ liệu thật do bấm nhầm.

import { Icon } from '../../components/icon.tsx';
import { get } from '../../lib/api.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { ModuleHead } from './ui.tsx';

export function BackupModule() {
  const [busy, setBusy] = React.useState(false);
  const [sensitive, setSensitive] = React.useState(false);
  const [last, setLast] = React.useState<{ file: string; tables: number; rows: number } | null>(null);

  const download = async () => {
    setBusy(true);
    try {
      const data: any = await get('/admin/export' + (sensitive ? '?include_sensitive=1' : ''));
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      const file = 'vietcam-sao-luu-' + stamp + '.json';
      const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
      const href = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = href;
      link.download = file;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(href), 2000);
      const tables = Object.keys(data.tables || {});
      const rows = tables.reduce((sum, name) => sum + ((data.tables[name] || []).length || 0), 0);
      setLast({ file, tables: tables.length, rows });
      toast('Đã tải bản sao lưu', 'ok');
    } catch (downloadError) {
      toast(errorMessage(downloadError), 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ModuleHead title="Sao lưu dữ liệu" sub="Tải toàn bộ dữ liệu cửa hàng về máy. Mỗi lần tải đều được ghi vào nhật ký thao tác." />

      <section className="adm-panel" style={{ padding: 18, maxWidth: 720 }}>
        <h3 style={{ marginTop: 0, fontSize: 15 }}>
          <Icon name="database-backup" size={16} /> Tải bản sao lưu
        </h3>
        <p className="tiny muted" style={{ marginTop: 0 }}>
          Gồm sản phẩm, đơn hàng, khách hàng, tồn kho, bảo hiểm, đối soát, nhân viên và nhật ký. Mật khẩu không bao giờ
          nằm trong bản sao lưu.
        </p>
        <label className="tiny" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', margin: '10px 0 14px' }}>
          <input type="checkbox" checked={sensitive} onChange={(event: any) => setSensitive(event.target.checked)} />
          <span>
            Kèm hồ sơ người thụ hưởng bảo hiểm (họ tên, số giấy tờ, ngày sinh). Chỉ chọn khi thật sự cần — file sẽ chứa
            dữ liệu cá nhân nhạy cảm, phải lưu ở nơi an toàn.
          </span>
        </label>
        <button className="btn" type="button" id="backup-download" disabled={busy} onClick={download}>
          <Icon name="download" size={15} /> {busy ? 'Đang chuẩn bị…' : 'Tải bản sao lưu (.json)'}
        </button>
        {last ? (
          <p className="tiny" style={{ marginBottom: 0 }}>
            {'Đã tải ' + last.file + ' — ' + last.tables + ' bảng, ' + last.rows.toLocaleString('vi-VN') + ' dòng.'}
          </p>
        ) : null}
      </section>

      <section className="adm-panel" style={{ padding: 18, maxWidth: 720, marginTop: 16 }}>
        <h3 style={{ marginTop: 0, fontSize: 15 }}>
          <Icon name="history" size={16} /> Khôi phục
        </h3>
        <ul className="tiny" style={{ paddingLeft: 18, margin: 0, lineHeight: 1.7 }}>
          <li>
            Khôi phục do bộ phận kỹ thuật thực hiện trên máy chủ, sau khi đã tải một bản sao lưu mới nhất của dữ liệu hiện
            tại (để có thể quay lại nếu cần).
          </li>
          <li>Không có nút khôi phục trên web để tránh ghi đè dữ liệu thật do bấm nhầm.</li>
          <li>
            Nên tải sao lưu ít nhất mỗi tuần và lưu ở 2 nơi khác nhau. Gói trả phí của Supabase có thêm sao lưu tự động hằng
            ngày.
          </li>
        </ul>
      </section>
    </>
  );
}
