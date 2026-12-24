// Yêu cầu xuất hoá đơn: form người mua + bảng tách thuế. Dùng ở trang thanh toán và trang đơn hàng.
import { get } from '../lib/api.ts';
import { money } from '../lib/money.ts';
import { Icon } from './icon.tsx';
import {
  BUYER_TYPES, BUYER_TYPE_LABELS, rateLabel,
} from '../lib/invoice-tax.js';
import type { InvoiceBuyer, InvoiceConfig, InvoiceTax } from '../types/index.ts';

export const EMPTY_BUYER: InvoiceBuyer = { type: 'company', name: '', taxCode: '', address: '', email: '' };

/** Mức thuế đang áp dụng (Admin chỉnh). null = chưa tải được → không hiện số thuế. */
export function useInvoiceConfig(): InvoiceConfig | null {
  const [config, setConfig] = React.useState<InvoiceConfig | null>(null);
  React.useEffect(() => {
    let alive = true;
    get<InvoiceConfig>('/invoice-config').then((c) => { if (alive) setConfig(c); }).catch(() => { /* chỉ là số xem trước */ });
    return () => { alive = false; };
  }, []);
  return config;
}

export function InvoiceTaxRows({ tax }: { tax: InvoiceTax }) {
  const noVat = tax.goods.rate === null;
  return (
    <div className="inv-tax">
      <div><span>Tiền hàng chưa thuế</span><b>{money(tax.goods.net)}</b></div>
      <div><span>{noVat ? 'Thuế GTGT tiền hàng' : 'Thuế GTGT tiền hàng (' + rateLabel(tax.goods.rate) + ')'}</span><b>{noVat ? rateLabel(null) : money(tax.goods.vat)}</b></div>
      {tax.shipping.gross ? (
        <>
          <div><span>Phí giao hàng chưa thuế</span><b>{money(tax.shipping.net)}</b></div>
          <div><span>{'Thuế GTGT phí giao (' + rateLabel(tax.shipping.rate) + ')'}</span><b>{money(tax.shipping.vat)}</b></div>
        </>
      ) : null}
      <div className="inv-tax-total"><span>Tổng trên hoá đơn</span><b>{money(tax.total)}</b></div>
    </div>
  );
}

export function InvoiceFields({ value, errors, onChange }: {
  value: InvoiceBuyer; errors: Record<string, string>; onChange: (next: InvoiceBuyer) => void;
}) {
  const personal = value.type === 'individual';
  const field = (key: 'name' | 'taxCode' | 'address' | 'email', label: string, props: Record<string, any> = {}) => (
    <div className="field">
      <label htmlFor={'inv-' + key}>{label}</label>
      <input
        className={'input' + (errors[key] ? ' ck-invalid' : '')}
        id={'inv-' + key}
        name={'invoice.' + key}
        value={value[key]}
        aria-invalid={!!errors[key]}
        onChange={(event: any) => onChange({ ...value, [key]: event.target.value })}
        {...props}
      />
      {errors[key] ? <small className="ck-err"><Icon name="circle-alert" size={13} /> {errors[key]}</small> : null}
    </div>
  );
  return (
    <div className="inv-form">
      <div className="ck-chips" role="radiogroup" aria-label="Người mua trên hoá đơn" style={{ marginBottom: 0 }}>
        {BUYER_TYPES.map((type: string) => (
          <button
            key={type} type="button" role="radio" aria-checked={value.type === type} data-inv-type={type}
            className={'ck-chip' + (value.type === type ? ' on' : '')}
            onClick={() => onChange({ ...value, type: type as InvoiceBuyer['type'] })}
          >
            {(BUYER_TYPE_LABELS as Record<string, string>)[type]}
          </button>
        ))}
      </div>
      <div className="grid-2">
        {field('taxCode', personal ? 'Số CCCD hoặc mã số thuế (nếu có)' : 'Mã số thuế *', { inputMode: 'numeric', maxLength: 14 })}
        {field('name', personal ? 'Họ tên *' : 'Tên đơn vị *', { maxLength: 200, placeholder: personal ? '' : 'Theo đăng ký kinh doanh' })}
      </div>
      {field('address', 'Địa chỉ trên hoá đơn *', { maxLength: 300 })}
      {field('email', 'Email nhận hoá đơn *', { type: 'email', inputMode: 'email', maxLength: 120 })}
    </div>
  );
}
