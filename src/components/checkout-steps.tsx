// Thanh bước mua hàng dùng chung cho /gio-hang và /thanh-toan.
import { Icon } from './icon.tsx';

const STEPS = ['Giỏ hàng', 'Thông tin giao hàng', 'Hoàn tất'];

export function CheckoutSteps({ current }: { current: number }) {
  return (
    <ol className="ck-steps" aria-label="Các bước đặt hàng">
      {STEPS.map((label, index) => (
        <React.Fragment key={label}>
          {index > 0 ? <li className={'ck-steps-line' + (index <= current ? ' on' : '')} aria-hidden="true"></li> : null}
          <li className={'ck-step' + (index < current ? ' done' : index === current ? ' now' : '')} aria-current={index === current ? 'step' : undefined}>
            <span className="ck-step-dot">{index < current ? <Icon name="check" size={15} /> : index + 1}</span>
            <span className="ck-step-label">{label}</span>
          </li>
        </React.Fragment>
      ))}
    </ol>
  );
}

/** Thanh tổng tiền + nút hành động cố định dưới màn hình điện thoại. */
export function MobileTotalBar({ label, total, children }: { label: string; total: string; children: any }) {
  React.useEffect(() => {
    document.body.classList.add('has-buybar');
    return () => document.body.classList.remove('has-buybar');
  }, []);
  return (
    <div className="ck-mbar">
      <div className="ck-mbar-total">
        <small>{label}</small>
        <b>{total}</b>
      </div>
      {children}
    </div>
  );
}
