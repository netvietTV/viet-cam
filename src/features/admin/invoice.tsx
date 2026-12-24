// Hoá đơn GTGT của đơn hàng: xem thông tin xuất hoá đơn, ghi số hoá đơn đã lập, chỉnh mức thuế.
import { Icon } from '../../components/icon.tsx';
import { InvoiceTaxRows } from '../../components/invoice-form.tsx';
import { fetchInvoiceSettings, saveInvoiceSettings, setOrderInvoice } from '../../services/admin.ts';
import { canWrite } from '../../admin/perms.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { BUYER_TYPE_LABELS, VAT_RATES } from '../../lib/invoice-tax.js';
import { Chip, Modal } from './ui.tsx';
import type { AdminOrder } from '../../types/admin.ts';
import type { InvoiceConfig, OrderInvoice } from '../../types/index.ts';

/** Vai trò không có quyền Thanh toán chỉ nhận trạng thái, không có thông tin người mua. */
export function InvoiceCell({ order, onOpen }: { order: AdminOrder; onOpen: () => void }) {
  const inv = order.invoice;
  if (!inv || (order.status === 'cancelled' && inv.status !== 'issued')) return null;
  const chip = inv.status === 'issued' ? <Chip tone="green">Đã xuất HĐ</Chip> : <Chip tone="amber">Cần xuất HĐ</Chip>;
  if (!inv.tax) return <div style={{ marginTop: 4 }}>{chip}</div>;
  return (
    <div style={{ marginTop: 4, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
      {chip}
      <button className="btn btn-ghost btn-sm" type="button" data-invoice={order.code} onClick={onOpen}>Xem hoá đơn</button>
    </div>
  );
}

export function InvoiceModal({ order, onClose, onSaved }: { order: AdminOrder; onClose: () => void; onSaved: () => void }) {
  const inv = order.invoice as OrderInvoice;
  const editable = canWrite('thanh-toan') && order.status !== 'cancelled';
  const issued = inv.status === 'issued';
  const [invoiceNo, setInvoiceNo] = React.useState(inv.invoiceNo);
  const [lookupUrl, setLookupUrl] = React.useState(inv.lookupUrl);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');

  const save = async (status: 'issued' | 'requested') => {
    setSaving(true);
    setError('');
    try {
      await setOrderInvoice(order.code, { status, invoiceNo: invoiceNo.trim(), lookupUrl: lookupUrl.trim() });
      toast(status === 'issued' ? 'Đã ghi hoá đơn cho đơn ' + order.code : 'Đã bỏ đánh dấu xuất hoá đơn', 'ok');
      onSaved();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };
  const info: [string, string][] = [
    ['Người mua', (BUYER_TYPE_LABELS as Record<string, string>)[inv.type]],
    ['Tên', inv.name],
    ['MST / CCCD', inv.taxCode || 'Không cung cấp'],
    ['Địa chỉ', inv.address],
    ['Email', inv.email],
  ];
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(info.map(([k, v]) => k + ': ' + v).join('\n'));
      toast('Đã sao chép thông tin người mua', 'ok');
    } catch (_) { toast('Không sao chép được, vui lòng chép thủ công', 'err'); }
  };

  return (
    <Modal
      title={'Hoá đơn — đơn ' + order.code}
      onClose={onClose}
      footer={
        <>
          {issued && editable ? <button className="btn btn-ghost" type="button" disabled={saving} onClick={() => save('requested')}>Bỏ đánh dấu</button> : null}
          <button className="btn btn-ghost" type="button" onClick={onClose}>Đóng</button>
          {editable ? <button className="btn" type="button" id="inv-save" disabled={saving} onClick={() => save('issued')}>{saving ? 'Đang lưu…' : issued ? 'Lưu thay đổi' : 'Đánh dấu đã xuất'}</button> : null}
        </>
      }
    >
      <dl className="inv-info">
        {info.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      <button className="btn btn-ghost btn-sm" type="button" onClick={copy} style={{ justifySelf: 'start' }}><Icon name="copy" size={14} /> Sao chép thông tin</button>
      <InvoiceTaxRows tax={inv.tax} />
      {issued ? <p className="tiny muted">{'Ghi nhận lúc ' + formatDate(inv.issuedAt, true)}</p> : null}
      {editable ? (
        <div className="grid-2">
          <div className="field">
            <label htmlFor="inv-no">Số hoá đơn *</label>
            <input className="input" id="inv-no" maxLength={60} value={invoiceNo} onChange={(e: any) => setInvoiceNo(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="inv-url">Link tra cứu (nếu có)</label>
            <input className="input" id="inv-url" type="url" placeholder="https://" value={lookupUrl} onChange={(e: any) => setLookupUrl(e.target.value)} />
          </div>
        </div>
      ) : null}
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  );
}

export function InvoiceSettingsModal({ onClose }: { onClose: () => void }) {
  const [config, setConfig] = React.useState<InvoiceConfig | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const editable = canWrite('thanh-toan');
  React.useEffect(() => {
    fetchInvoiceSettings().then((r) => setConfig(r.invoice)).catch((e) => setError(errorMessage(e)));
  }, []);
  const save = async () => {
    if (!config) return;
    setSaving(true);
    setError('');
    try {
      await saveInvoiceSettings(config);
      toast('Đã lưu mức thuế', 'ok');
      onClose();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };
  const rate = (key: 'goodsRate' | 'shippingRate', label: string, hint: string) => (
    <div className="field">
      <label htmlFor={'tax-' + key}>{label}</label>
      <select className="select" id={'tax-' + key} disabled={!editable} value={String(config![key])} onChange={(e: any) => setConfig({ ...config!, [key]: Number(e.target.value) })}>
        {VAT_RATES.map((r: number) => <option key={r} value={String(r)}>{r + '%'}</option>)}
      </select>
      <span className="hint">{hint}</span>
    </div>
  );
  return (
    <Modal
      title="Thuế & hoá đơn"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Đóng</button>
          {editable ? <button className="btn" type="button" id="tax-save" disabled={saving || !config} onClick={save}>{saving ? 'Đang lưu…' : 'Lưu'}</button> : null}
        </>
      }
    >
      <p className="tiny muted">Giá trên web đã gồm thuế. Mức dưới đây chỉ dùng để tách thuế trên hoá đơn, không làm đổi số tiền khách trả. Đơn đã yêu cầu hoá đơn giữ mức cũ.</p>
      {config ? (
        <>
          <div className="grid-2" style={{ alignItems: 'start' }}>
            {rate('goodsRate', 'Thuế GTGT của gạo', 'Bán cho cá nhân, hộ kinh doanh.')}
            {rate('shippingRate', 'Thuế GTGT phí giao hàng', 'Mức 8% là mức giảm tạm thời tới 31/12/2026. Hỏi kế toán mức từ 2027.')}
          </div>
          <label className="acc-check">
            <input type="checkbox" id="tax-company" disabled={!editable} checked={config.companyNoVat} onChange={(e: any) => setConfig({ ...config, companyNoVat: e.target.checked })} />
            Bán gạo cho doanh nghiệp, hợp tác xã: không kê khai, tính nộp thuế GTGT
          </label>
        </>
      ) : null}
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  );
}
