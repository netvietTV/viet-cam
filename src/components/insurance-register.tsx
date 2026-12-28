import { ruleText } from '../lib/insurance-rule.js';
import { Icon } from './icon.tsx';
import { money } from '../lib/money.ts';
import { loadQrLib, qrSvg } from '../lib/qr-code.ts';
import type { InsuranceOffer } from '../types/index.ts';

function durationText(days: number): string {
  return days % 30 === 0 ? String(days / 30).padStart(2, '0') + ' tháng' : days + ' ngày';
}

/**
 * Nhận bảo hiểm sau thanh toán: chính sách (quyền lợi, số suất, thời hạn) + mã QR dẫn tới trang đăng ký
 * + nút mở thẳng trang đó. `url`: link của đơn vị bảo hiểm (Admin → Chương trình bảo hiểm) nếu có, không thì trang
 * đăng ký trên web Việt Cam cho suất chưa đăng ký của đơn (/kich-hoat?suat=…).
 * `success` (tuỳ chọn): dải "Thanh toán thành công" phía trên, dùng cho đơn chuyển khoản vừa nhận tiền.
 */
export function InsuranceRegisterCard({ offer, url, success }: { offer: InsuranceOffer; url: string; success?: React.ReactNode }) {
  const external = !!offer.registerUrl;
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
              {'. ' + ruleText(offer.minOrderKg, offer.minBagKg)}
            </p>
          </div>
        </div>

        {choose ? <b className="ins-reg-sub ins-reg-choose">{'Chọn 1 trong ' + offer.benefits.length + ' gói bảo hiểm khi đăng ký'}</b> : null}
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
              <li><span>2</span><div>{choose ? <><b>Chọn 1 gói bảo hiểm</b>, điền thông tin người được bảo hiểm</> : external ? <>Điền <b>thông tin người được bảo hiểm</b> trên trang của đơn vị bảo hiểm</> : <>Đăng nhập tài khoản đã đặt đơn, chụp CCCD và <b>kiểm tra thông tin</b></>}</div></li>
              <li><span>3</span><div>{external ? <><b>Gửi đăng ký</b> — giấy chứng nhận được gửi về cho bạn</> : <><b>Nhập mã OTP</b> — bảo hiểm có hiệu lực khi đơn đã được xác nhận</>}</div></li>
            </ol>
            <div className="ins-reg-actions">
              <a className="btn ins-reg-go" id="insurance-register-link" href={url} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                Đăng ký bảo hiểm ngay <Icon name={external ? 'external-link' : 'arrow-right'} size={16} />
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

/**
 * Popup "Quét mã nhận bảo hiểm" — mở sau khi thanh toán xong (đơn chuyển khoản vừa nhận tiền, hoặc lần đầu
 * khách mở đơn đã đủ điều kiện). Mã QR to, khung ngắm, nút mở thẳng trang đăng ký của đơn vị bảo hiểm.
 */
export function InsuranceQrModal({
  offer,
  url,
  orderCode,
  heading,
  amount,
  onClose,
}: {
  offer: InsuranceOffer;
  url: string;
  orderCode: string;
  heading: string;
  amount?: number;
  onClose: () => void;
}) {
  const external = !!offer.registerUrl;
  const [svg, setSvg] = React.useState('');
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;
  const goRef = React.useRef<HTMLAnchorElement | null>(null);

  React.useEffect(() => {
    let alive = true;
    if (url) loadQrLib().then(() => { if (alive) setSvg(qrSvg(url, 8, 2)); }).catch(() => null);
    return () => { alive = false; };
  }, [url]);

  React.useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    if (goRef.current) goRef.current.focus({ preventScroll: true });
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = previous; };
  }, []);

  if (!url) return null;
  const choose = offer.benefitMode === 'choose' && offer.benefits.length > 1;
  const double = !choose && offer.benefits.length > 1;

  return (
    <div
      className="insqr-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="insqr-title"
      onClick={(event: any) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="insqr" id="insurance-qr-modal">
        <button className="insqr-x" type="button" onClick={onClose} aria-label="Đóng">
          <Icon name="x" size={18} />
        </button>

        <div className="insqr-top">
          <span className="insqr-check" aria-hidden="true"><Icon name="check" size={22} /></span>
          <div>
            <b>{heading}</b>
            <span>{'Đơn ' + orderCode + (amount ? ' · ' + money(amount) : '')}</span>
          </div>
        </div>

        <div className="insqr-body">
          <span className="insqr-gift"><Icon name="shield-check" size={15} /> Quà tặng kèm đơn hàng</span>
          <h2 id="insqr-title">Quét mã để nhận bảo hiểm</h2>
          <p className="insqr-lead">
            {'Bạn được tặng '}<b className="nowrap">{offer.bags + ' suất bảo hiểm' + (double ? ' kép' : '')}</b>
            {' · '}<span className="nowrap">{'thời hạn '}<b>{durationText(offer.durationDays)}</b></span>
          </p>

          <div className="insqr-frame">
            <i className="c1" /><i className="c2" /><i className="c3" /><i className="c4" />
            {svg
              ? <div className="insqr-svg" dangerouslySetInnerHTML={{ __html: svg }} />
              : <span className="tiny muted">Đang tạo mã QR…</span>}
            <span className="insqr-scan" aria-hidden="true" />
          </div>
          <p className="insqr-hint insqr-hint-desk"><Icon name="smartphone" size={15} /> Mở camera điện thoại và hướng vào mã</p>
          <p className="insqr-hint insqr-hint-mobile"><Icon name="smartphone" size={15} /> Trên điện thoại? Bấm nút bên dưới</p>

          {choose ? <b className="insqr-choose">{'Chọn 1 trong ' + offer.benefits.length + ' gói khi đăng ký'}</b> : null}
          {offer.benefits.length ? (
            <ul className="insqr-benefits" aria-label="Quyền lợi bảo hiểm">
              {offer.benefits.map((b, i) => (
                <React.Fragment key={b.title + i}>
                  {i > 0 ? <li className="insqr-plus" aria-hidden="true">{choose ? 'hoặc' : '+'}</li> : null}
                  <li className="insqr-benefit">
                    {b.logo ? <img src={b.logo} alt={b.title} /> : <b>{b.title}</b>}
                    {b.amount > 0 ? <span>{'đến ' + money(b.amount)}</span> : null}
                  </li>
                </React.Fragment>
              ))}
            </ul>
          ) : null}

          <a ref={goRef} className="btn insqr-go" id="insurance-qr-go" href={url} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            Mở trang đăng ký bảo hiểm <Icon name={external ? 'external-link' : 'arrow-right'} size={16} />
          </a>
          <button className="insqr-later" type="button" onClick={onClose}>Để sau</button>
          <p className="insqr-foot">{external ? 'Mã QR luôn có trong trang chi tiết đơn hàng này, bạn có thể đăng ký bất cứ lúc nào.' : 'Mã QR luôn có trong trang đơn hàng này. Đăng ký trong 30 ngày kể từ khi mua.'}</p>
        </div>
      </div>
    </div>
  );
}
