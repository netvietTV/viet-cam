import { Icon } from './icon.tsx';
import { money } from '../lib/money.ts';
import type { InsuranceOffer } from '../types/index.ts';

/** Quà tặng bảo hiểm của đơn / giỏ hàng — dưới QR thanh toán và ở trang thanh toán. */
export function InsuranceOfferNote({ offer, context = 'order' }: { offer: InsuranceOffer; context?: 'order' | 'cart' }) {
  const choose = offer.benefitMode === 'choose' && offer.benefits.length > 1;
  const months = offer.durationDays % 30 === 0 ? String(offer.durationDays / 30).padStart(2, '0') + ' tháng' : offer.durationDays + ' ngày';
  return (
    <aside className="bt-ins" aria-label="Quà tặng bảo hiểm">
      <div className="bt-ins-head">
        <span className="bt-ins-icon" aria-hidden="true"><Icon name="shield-check" size={22} /></span>
        <div>
          <b>{(context === 'cart' ? 'Đơn hàng được tặng ' : 'Đơn này được tặng ') + offer.bags + ' suất bảo hiểm' + (offer.benefits.length > 1 && !choose ? ' kép' : '')}</b>
          <span>{'Mỗi túi gạo' + (offer.minBagKg > 0 ? ' từ ' + offer.minBagKg + 'kg' : '') + ' = 01 suất · thời hạn ' + months + (choose ? ' · chọn 1 gói' : '')}</span>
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
        {offer.registerUrl
          ? (context === 'cart' ? 'Thanh toán xong, bạn quét mã QR ở trang đơn hàng để đăng ký nhận bảo hiểm.' : 'Thanh toán xong, mã QR đăng ký nhận bảo hiểm sẽ hiện ngay tại trang này.')
          : context === 'cart' ? 'Đặt hàng xong, bạn bấm "Đăng ký bảo hiểm" ở trang đơn hàng để khai thông tin; bảo hiểm có hiệu lực khi Việt Cam xác nhận đơn.' : 'Bảo hiểm có hiệu lực khi Việt Cam xác nhận đơn; suất nào chưa đăng ký, bấm "Đăng ký bảo hiểm" ngay tại trang này.'} <a href="/bao-hiem" target="_blank" rel="noopener">Xem thể lệ</a>
      </p>
    </aside>
  );
}

