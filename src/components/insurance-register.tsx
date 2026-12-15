import { Icon } from './icon.tsx';
import { loadQrLib, qrSvg } from '../lib/qr-code.ts';

/**
 * Đăng ký nhận bảo hiểm qua trang của đơn vị bảo hiểm (link cấu hình ở Admin → Chương trình bảo hiểm).
 * Hiện sau khi thanh toán: mã QR (quét bằng điện thoại khác) + nút mở thẳng trang đăng ký.
 */
export function InsuranceRegisterCard({ url, bags, title = 'Đăng ký nhận bảo hiểm' }: { url: string; bags?: number; title?: string }) {
  const [svg, setSvg] = React.useState('');
  React.useEffect(() => {
    let alive = true;
    loadQrLib().then(() => { if (alive) setSvg(qrSvg(url, 5, 2)); }).catch(() => null);
    return () => { alive = false; };
  }, [url]);
  return (
    <section className="card pad ins-reg" id="insurance-register">
      <div className="ins-reg-qr" aria-label="Mã QR đăng ký bảo hiểm">
        {svg ? <div dangerouslySetInnerHTML={{ __html: svg }} /> : <span className="tiny muted">Đang tạo mã QR…</span>}
      </div>
      <div className="ins-reg-body">
        <b className="ins-reg-title"><Icon name="shield-check" size={18} /> {title}</b>
        <p>
          {(bags ? 'Đơn của bạn được tặng ' + bags + ' suất bảo hiểm. ' : '') + 'Quét mã QR hoặc bấm nút bên dưới để đăng ký trên trang của đơn vị bảo hiểm.'}
        </p>
        <ol className="ins-reg-steps">
          <li>Mở trang đăng ký (quét mã hoặc bấm nút)</li>
          <li>Điền thông tin người được bảo hiểm</li>
          <li>Gửi đăng ký để nhận giấy chứng nhận</li>
        </ol>
        <a className="btn" id="insurance-register-link" href={url} target="_blank" rel="noopener noreferrer">
          Đăng ký bảo hiểm <Icon name="external-link" size={15} />
        </a>
      </div>
    </section>
  );
}
