// Nút nổi "Quà tặng bảo hiểm" ở góc phải dưới mọi trang cửa hàng.
// Bấm → thẻ nhỏ: tóm tắt các gói quyền lợi, mã QR (khách trên máy tính quét để mở bằng điện thoại)
// và nút xem poster đầy đủ /bao-hiem. Dữ liệu chỉ tải khi mở thẻ lần đầu; ẩn khi chương trình tạm dừng.

import { Icon } from './icon.tsx';
import { get } from '../lib/api.ts';
import { navigate } from '../lib/router.ts';
import { loadQrLib, qrSvg } from '../lib/qr-code.ts';

interface FabBenefit {
  title: string;
  amount: number;
}

interface FabProgram {
  durationDays: number;
  minBagKg: number;
  benefitMode?: 'all' | 'choose';
  benefits: FabBenefit[];
}

const HIDDEN_ON = ['/bao-hiem', '/thanh-toan', '/kich-hoat'];

function shortAmount(amount: number): string {
  if (amount >= 1000000 && amount % 100000 === 0) return String(amount / 1000000).replace('.', ',') + ' triệu';
  return amount.toLocaleString('vi-VN') + 'đ';
}

function durationLabel(days: number): string {
  if (days >= 28 && days <= 31) return '01 tháng';
  return days % 30 === 0 ? days / 30 + ' tháng' : days + ' ngày';
}

export function InsuranceFab({ path }: { path: string }) {
  const [open, setOpen] = React.useState(false);
  const [program, setProgram] = React.useState<FabProgram | null | undefined>(undefined);
  const [qr, setQr] = React.useState('');
  const rootRef = React.useRef<HTMLDivElement | null>(null);

  // Kiểm tra chương trình còn chạy không (một lần) — tạm dừng thì không hiện nút.
  React.useEffect(() => {
    let alive = true;
    get<{ program: FabProgram | null }>('/insurance/program')
      .then((data) => alive && setProgram(data.program))
      .catch(() => alive && setProgram(null));
    return () => {
      alive = false;
    };
  }, []);

  React.useEffect(() => {
    if (!open || qr) return;
    loadQrLib()
      .then(() => setQr(qrSvg(location.origin + '/bao-hiem', 4, 0)))
      .catch(() => setQr(''));
  }, [open, qr]);

  // Đóng khi bấm ra ngoài / nhấn Esc / chuyển trang.
  React.useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  React.useEffect(() => setOpen(false), [path]);

  if (!program || HIDDEN_ON.includes(path)) return null;

  const bags = [2, 5].filter((kg) => kg >= (program.minBagKg || 0)).map((kg) => kg + 'kg').join(' hoặc ');
  const goPoster = (event: any) => {
    event.preventDefault();
    setOpen(false);
    navigate('/bao-hiem');
  };

  return (
    <div className={'ins-fab' + (open ? ' is-open' : '')} ref={rootRef}>
      {open ? (
        <div className="ins-fab-card" role="dialog" aria-label="Quà tặng bảo hiểm khi mua gạo" id="ins-fab-card">
          <button className="ins-fab-close" type="button" aria-label="Đóng" onClick={() => setOpen(false)}>
            <Icon name="x" size={16} />
          </button>
          <div className="ins-fab-head">
            <span className="ins-fab-kicker">
              <Icon name="gift" size={13} /> Quà tặng kèm túi gạo
            </span>
            <b>Mua gạo – nhận quyền lợi bảo hiểm {durationLabel(program.durationDays)}</b>
            <span>Áp dụng cho mỗi túi gạo Việt Cam {bags}.</span>
          </div>
          <ul className="ins-fab-list">
            {program.benefits.map((benefit, index) => (
              <li key={benefit.title + index}>
                {index > 0 ? <em>{program.benefitMode === 'choose' ? 'hoặc' : 'và'}</em> : null}
                <span>
                  <Icon name="shield-check" size={16} /> {benefit.title}
                </span>
                {benefit.amount > 0 ? <strong>{shortAmount(benefit.amount)}</strong> : null}
              </li>
            ))}
          </ul>
          <div className="ins-fab-qr">
            {qr ? <div className="ins-fab-qr-svg" dangerouslySetInnerHTML={{ __html: qr }} /> : <div className="ins-fab-qr-wait" />}
            <span>Quét mã bằng điện thoại để xem chi tiết &amp; thể lệ</span>
          </div>
          <a className="btn btn-block" href="/bao-hiem" id="ins-fab-more" onClick={goPoster}>
            Xem chi tiết chương trình <Icon name="arrow-right" size={16} />
          </a>
        </div>
      ) : null}
      <button
        className="ins-fab-btn"
        type="button"
        id="ins-fab-btn"
        aria-expanded={open}
        aria-controls="ins-fab-card"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="ins-fab-ico">
          <Icon name={open ? 'x' : 'shield-check'} size={26} />
          {!open ? <i className="ins-fab-badge">QR</i> : null}
        </span>
        <span className="ins-fab-label">
          <small>Mua gạo tặng</small>
          <b>Bảo hiểm</b>
        </span>
      </button>
    </div>
  );
}
