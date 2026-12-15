import { Icon } from './icon.tsx';
import { money } from '../lib/money.ts';
import { loadQrLib, qrSvg } from '../lib/qr-code.ts';
import type { InsuranceOffer } from '../types/index.ts';

function durationText(days: number): string {
  return days % 30 === 0 ? String(days / 30).padStart(2, '0') + ' tháng' : days + ' ngày';
}

/**
 * Nhận bảo hiểm sau thanh toán: chính sách (quyền lợi, số suất, thời hạn) + mã QR dẫn tới trang đăng ký
 * của đơn vị bảo hiểm (link cấu hình ở Admin → Chương trình bảo hiểm) + nút mở thẳng trang đó.
 * `success` (tuỳ chọn): dải "Thanh toán thành công" phía trên, dùng cho đơn chuyển khoản vừa nhận tiền.
 */
export function InsuranceRegisterCard({ offer, success }: { offer: InsuranceOffer; success?: React.ReactNode }) {
  const url = offer.registerUrl || '';
  const [svg, setSvg] = React.useState('');
  React.useEffect(() => {
    let alive = true;
    if (url) loadQrLib().then(() => { if (alive) setSvg(qrSvg(url, 5, 1)); }).catch(() => null);
    return () => { alive = false; };
  }, [url]);
  if (!url) return null;
  const choose = offer.benefitMode === 'choose' && offer.benefits.length > 1;
  const double = !choose && offer.benefits.length > 1;
  return (
    <section className={'card ins-reg' + (success ? ' has-success' : '')} id="insurance-register">
      {success}
      <div className="ins-reg-main">
        <div className="ins-reg-head">
          <span className="ins-reg-badge" aria-hidden="true"><Icon name="shield-check" size={24} /></span>
          <div>
            <h2 className="ins-reg-title">Nhận bảo hiểm của bạn</h2>
            <p>
              {'Đơn được tặng '}<b>{offer.bags + ' suất bảo hiểm' + (double ? ' kép' : '')}</b>
              {' · thời hạn '}<b>{durationText(offer.durationDays)}</b>
              {' · mỗi túi gạo' + (offer.minBagKg > 0 ? ' từ ' + offer.minBagKg + 'kg' : '') + ' = 01 suất'}
            </p>
          </div>
        </div>

        {offer.benefits.length ? (
          <ul className="ins-reg-benefits" aria-label="Quyền lợi bảo hiểm">
            {offer.benefits.map((b, i) => (
              <React.Fragment key={b.title + i}>
                {i > 0 ? <li className="ins-reg-plus" aria-hidden="true">{choose ? 'hoặc' : '+'}</li> : null}
                <li className="ins-reg-benefit">
                  {b.logo ? <img src={b.logo} alt={b.title} /> : <b className="ins-reg-bname">{b.title}</b>}
                  {b.note ? <span className="ins-reg-bnote">{b.note}</span> : null}
                  {b.amount > 0 ? <span className="ins-reg-bamount"><small>Quyền lợi đến</small>{money(b.amount)}</span> : null}
                </li>
              </React.Fragment>
            ))}
          </ul>
        ) : null}

        <div className="ins-reg-do">
          <div className="ins-reg-qr">
            {svg ? <div className="ins-reg-qr-svg" dangerouslySetInnerHTML={{ __html: svg }} /> : <span className="tiny muted">Đang tạo mã QR…</span>}
            <span>Quét bằng camera điện thoại</span>
          </div>
          <div className="ins-reg-steps-wrap">
            <b className="ins-reg-sub">Đăng ký trong 3 bước</b>
            <ol className="ins-reg-steps">
              <li><span>1</span><div><b>Quét mã QR</b> hoặc bấm nút bên dưới</div></li>
              <li><span>2</span><div>Điền <b>thông tin người được bảo hiểm</b> trên trang của đơn vị bảo hiểm</div></li>
              <li><span>3</span><div><b>Gửi đăng ký</b> — giấy chứng nhận được gửi về cho bạn</div></li>
            </ol>
            <div className="ins-reg-actions">
              <a className="btn ins-reg-go" id="insurance-register-link" href={url} target="_blank" rel="noopener noreferrer">
                Đăng ký bảo hiểm ngay <Icon name="external-link" size={16} />
              </a>
              <a className="btn btn-ghost" href="/the-le-bao-hiem" target="_blank" rel="noopener">Xem thể lệ</a>
            </div>
          </div>
        </div>

        <p className="ins-reg-foot">
          <Icon name="info" size={14} /> Quyền lợi áp dụng theo quy tắc bảo hiểm của đơn vị bảo hiểm và thể lệ chương trình. Cần hỗ trợ, gọi hotline Việt Cam.
        </p>
      </div>
    </section>
  );
}
