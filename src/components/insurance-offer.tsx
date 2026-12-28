import { Icon } from './icon.tsx';
import { ruleText } from '../lib/insurance-rule.js';
import { money } from '../lib/money.ts';
import type { InsuranceOffer } from '../types/index.ts';

/** Quà tặng bảo hiểm của đơn / giỏ hàng — dưới QR thanh toán và ở trang thanh toán. */
export function InsuranceOfferNote({ offer, context = 'order' }: { offer: InsuranceOffer; context?: 'order' | 'cart' }) {
  const choose = offer.benefitMode === 'choose' && offer.benefits.length > 1;
  const months = offer.durationDays % 30 === 0 ? String(offer.durationDays / 30).padStart(2, '0') + ' tháng' : offer.durationDays + ' ngày';
  // Giỏ hàng chưa đủ kg: nhắc mua thêm thay vì báo "được tặng".
  const short = offer.bags < 1 && offer.missingKg ? String(offer.missingKg).replace('.', ',') + 'kg' : '';
  return (
    <aside className="bt-ins" aria-label="Quà tặng bảo hiểm">
      <div className="bt-ins-head">
        <span className="bt-ins-icon" aria-hidden="true"><Icon name="shield-check" size={22} /></span>
        <div>
          <b>{short ? 'Mua thêm ' + short + ' gạo để được tặng 01 suất bảo hiểm' : (context === 'cart' ? 'Đơn hàng được tặng ' : 'Đơn này được tặng ') + offer.bags + ' suất bảo hiểm' + (offer.benefits.length > 1 && !choose ? ' kép' : '')}</b>
          <span>{ruleText(offer.minOrderKg, offer.minBagKg) + ' Thời hạn ' + months + (choose ? ', chọn 1 trong ' + offer.benefits.length + ' bảo hiểm.' : '.')}</span>
        </div>
      </div>
      {offer.benefits.length ? (
        <div className="bt-ins-list">
          {offer.benefits.map((b, i) => (
            <React.Fragment key={b.title + i}>
              {i > 0 ? <span className="bt-ins-plus" aria-hidden="true">{choose ? 'hoặc' : '+'}</span> : null}
              <div className="bt-ins-item">
                {b.logo ? <img src={b.logo} alt={b.title} /> : <b>{b.title}</b>}
                {b.amount > 0 ? <span>{'đến ' + money(b.amount)}</span> : null}
              </div>
            </React.Fragment>
          ))}
        </div>
      ) : null}
      <p className="bt-ins-foot">
        {short ? <a href="/danh-muc/all">Chọn thêm gạo</a> : offer.registerUrl
          ? (context === 'cart' ? 'Thanh toán xong, bạn quét mã QR ở trang đơn hàng để đăng ký nhận bảo hiểm.' : 'Thanh toán xong, mã QR đăng ký nhận bảo hiểm sẽ hiện ngay tại trang này.')
          : context === 'cart' ? 'Thanh toán xong, bạn quét mã QR hoặc bấm "Đăng ký bảo hiểm" ở trang đơn hàng để khai thông tin; thời hạn tính từ khi đăng ký xong và đơn đã được xác nhận. Đăng ký trong 30 ngày kể từ khi mua.' : 'Thanh toán xong, mã QR đăng ký bảo hiểm hiện ngay tại trang này; thời hạn tính từ khi đăng ký xong và đơn đã được xác nhận. Đăng ký trong 30 ngày kể từ khi mua.'} <a href="/bao-hiem" target="_blank" rel="noopener">Xem thể lệ</a>
      </p>
    </aside>
  );
}

