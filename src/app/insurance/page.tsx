// /bao-hiem — Trang giới thiệu chương trình "Mua gạo Việt Cam tặng bảo hiểm", hiển thị TOÀN MÀN HÌNH
// (layout.tsx bỏ header/footer cho đường dẫn này).
//
// Ảnh bao bì là ảnh THẬT của sản phẩm đang bán (API /insurance/program → bags, mỗi cỡ túi một ảnh);
// chưa có ảnh thì dùng túi vẽ bằng CSS. Nội dung (quyền lợi MIC/Bảo Minh, bảo hiểm chất lượng gạo, thời hạn,
// điều kiện kg) đọc từ chương trình đang chạy — sửa ở /admin/chuong-trinh. Kích hoạt: /kich-hoat
// (đăng nhập + CCCD). Mã QR (chỉ hiện khi in) trỏ về trang này. In được khổ A4 để dán tại cửa hàng / đại lý.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { get } from '../../lib/api.ts';
import { BRAND, HOTLINE_HREF } from '../../lib/brand.ts';
import { loadQrLib, qrSvg } from '../../lib/qr-code.ts';
import { toast } from '../../features/toast/store.ts';

import type { PublicProgram } from '../../types/admin.ts';

/** Cỡ túi Việt Cam đang bán — poster chỉ hiện các cỡ đạt điều kiện kg của chương trình. */
const BAG_SIZES = [2, 5];

/** 50000000 → '50.000.000'. */
function vnd(amount: number): string {
  return Math.round(amount).toLocaleString('vi-VN');
}

function durationText(days: number): string {
  if (days >= 28 && days <= 31) return '01 tháng';
  if (days % 30 === 0) return String(days / 30).padStart(2, '0') + ' tháng';
  return days + ' ngày';
}

function RiceBag({ kg, big }: { kg: number; big?: boolean }) {
  return (
    <div className={'bp-bag' + (big ? ' big' : '')} aria-label={'Túi gạo Việt Cam ' + kg + 'kg'}>
      <span className="bp-bag-seal" />
      <span className="bp-bag-logo"><Icon name="wheat" size={big ? 26 : 22} /></span>
      <b className="bp-bag-brand">VIỆT CAM</b>
      <span className="bp-bag-tag">Gạo Việt cho mọi nhà</span>
      <span className="bp-bag-field" />
      <span className="bp-bag-kg">{kg}kg</span>
    </div>
  );
}

export default function InsurancePosterPage() {
  const { data, error, loading } = useLoad(() => get<{ program: PublicProgram | null }>('/insurance/program'), []);
  const [qr, setQr] = React.useState('');
  const pageUrl = location.origin + '/bao-hiem';

  React.useEffect(() => {
    document.title = 'Mua gạo Việt Cam tặng bảo hiểm — ' + BRAND.name;
    let alive = true;
    loadQrLib()
      .then(() => {
        if (alive) setQr(qrSvg(pageUrl, 6, 0));
      })
      .catch(() => {
        if (alive) setQr('');
      });
    return () => {
      alive = false;
    };
  }, [pageUrl]);

  if (loading && !data) return <LoadingRow text="Đang tải chương trình…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;
  const program = data.program;
  if (!program) {
    return (
      <div className="container page">
        <PageError message="Chương trình tặng bảo hiểm hiện đang tạm dừng. Vui lòng quay lại sau." />
      </div>
    );
  }

  const photos = program.bags || [];
  const bags = photos.length ? [...new Set(photos.map((b) => b.kg))] : BAG_SIZES.filter((kg) => kg >= (program.minBagKg || 0));
  const bagText = bags.map((kg) => kg + 'kg').join(' hoặc ');
  const all = program.benefitMode === 'all';
  const quality = program.qualityItems.length > 0;

  const downloadQr = () => {
    if (!qr) return;
    const blob = new Blob([qr.includes('xmlns=') ? qr : qr.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')], { type: 'image/svg+xml' });
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = 'vietcam-qr-bao-hiem.svg';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 2000);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(pageUrl);
      toast('Đã chép link trang chương trình', 'ok');
    } catch (_) {
      toast(pageUrl, 'ok');
    }
  };

  return (
    <div className="bp-page">
      <nav className="bp-top no-print" aria-label="Việt Cam">
        <a className="bp-home" href="/" aria-label="Về trang chủ Việt Cam">
          <img src="/images/logo.png" alt="" width={32} height={32} />
          <b>VIỆT CAM</b>
        </a>
        <div className="bp-tools">
          <a className="bp-tool strong" href="/kich-hoat" id="bp-activate-top"><Icon name="badge-check" size={15} /> <span>Kích hoạt</span></a>
          <a className="bp-tool" href="/the-le-bao-hiem"><Icon name="file-text" size={15} /> <span>Thể lệ</span></a>
          <button className="bp-tool" type="button" onClick={copyLink} aria-label="Chép link"><Icon name="link" size={15} /></button>
          <button className="bp-tool" type="button" id="ip-download-qr" disabled={!qr} onClick={downloadQr} aria-label="Tải mã QR"><Icon name="qr-code" size={15} /></button>
          <button className="bp-tool" type="button" id="ip-print" onClick={() => window.print()} aria-label="In poster"><Icon name="printer" size={15} /></button>
        </div>
      </nav>

      <article className="bp-poster" id="ip-poster">
        <span className="bp-rays" aria-hidden="true" />

        <header className="bp-head">
          <h1 className="bp-title">
            <span className="bp-title-top">Mua gạo Việt Cam</span>
            <span className="bp-ribbon">Tặng bảo hiểm</span>
          </h1>
          {quality ? (
            <div className="bp-shield" aria-label={program.qualityTitle || 'Bảo hiểm chất lượng gạo'}>
              <Icon name="wheat" size={22} />
              <b>{program.qualityTitle || 'Bảo hiểm chất lượng gạo'}</b>
              <Icon name="check" size={20} />
            </div>
          ) : null}
        </header>

        <section className={'bp-intro' + (quality ? '' : ' solo')}>
          {photos.length ? (
            <div className={'bp-photos n' + photos.length}>
              {photos.map((bag, index) => (
                <a key={bag.href} className={'bp-photo' + (index === photos.length - 1 ? ' big' : '')} href={bag.href}>
                  <img src={bag.image} alt={bag.name} loading={index ? 'lazy' : 'eager'} />
                  <span className="bp-photo-kg">{bag.kg}kg</span>
                </a>
              ))}
            </div>
          ) : (
            <div className="bp-bags">
              {bags.map((kg, index) => <RiceBag key={kg} kg={kg} big={index === bags.length - 1} />)}
            </div>
          )}
          {quality ? (
            <ul className="bp-quality">
              {program.qualityItems.map((item) => (
                <li key={item}><span className="bp-check"><Icon name="check" size={14} /></span>{item}</li>
              ))}
            </ul>
          ) : null}
        </section>

        <section className="bp-panel">
          <h2 className="bp-panel-title">Quyền lợi bảo hiểm khi mua gạo</h2>
          {!all && program.benefits.length > 1 ? <p className="bp-panel-note">{'Chọn 1 trong ' + program.benefits.length + ' gói'}</p> : null}
          <div className={'bp-cards n' + Math.min(program.benefits.length, 3)}>
            {program.benefits.map((benefit, index) => (
              <div className="bp-card" key={benefit.title + index}>
                <div className="bp-card-brand">
                  <Icon name={benefit.icon || 'shield-check'} size={26} />
                  <b>{benefit.title}</b>
                </div>
                {benefit.note ? <span className="bp-card-sub">{benefit.note}</span> : null}
                {benefit.amount > 0 ? (
                  <div className="bp-card-amount">
                    <Icon name="shield-check" size={30} />
                    <div>
                      <small>Quyền lợi lên đến</small>
                      <strong>{vnd(benefit.amount)} <em>VNĐ</em></strong>
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
          <div className="bp-equation">
            <div className="bp-eq-item">
              <Icon name="shopping-bag" size={26} />
              <span>Mua <b>01</b> túi gạo<br /><b>{bagText}</b></span>
            </div>
            <span className="bp-eq-sign" aria-hidden="true">=</span>
            <div className="bp-eq-item">
              <Icon name="shield-check" size={26} />
              <span>Nhận <b>01 suất</b><br />bảo hiểm</span>
            </div>
            <span className="bp-eq-bar" aria-hidden="true" />
            <div className="bp-eq-item">
              <Icon name="calendar-days" size={26} />
              <span>Thời hạn<br /><b>{durationText(program.durationDays)}</b></span>
            </div>
          </div>
        </section>

        <section className="bp-activate">
          <h2 className="bp-pill">Cách nhận bảo hiểm</h2>
          <div className="bp-ways">
            <div className="bp-way">
              <span className="bp-way-tag"><Icon name="globe" size={16} /> Mua trên website</span>
              <ol className="bp-steps">
                <li><span>1</span><div>Đặt mua gạo tại <b>{location.host}</b></div></li>
                <li><span>2</span><div>Bảo hiểm <b>tự có hiệu lực</b> khi Việt Cam xác nhận đơn</div></li>
                <li><span>3</span><div>Bổ sung <b>CCCD</b> người được bảo hiểm tại trang đơn hàng</div></li>
              </ol>
              <a className="bp-cta no-print" href="/danh-muc/gao-dac-san">Mua gạo ngay <Icon name="arrow-right" size={16} /></a>
            </div>
            <div className="bp-way">
              <span className="bp-way-tag"><Icon name="store" size={16} /> Mua tại cửa hàng, đại lý</span>
              <ol className="bp-steps">
                <li><span>1</span><div>Quét mã QR <b>trên bao bì</b> hoặc vào <a href="/kich-hoat">{location.host + '/kich-hoat'}</a></div></li>
                <li><span>2</span><div>Đăng nhập, khai <b>CCCD</b> người được bảo hiểm</div></li>
                <li><span>3</span><div>Xác nhận — bảo hiểm <b>có hiệu lực ngay</b></div></li>
              </ol>
              <a className="bp-cta alt no-print" href="/kich-hoat">Kích hoạt bảo hiểm</a>
            </div>
          </div>
          {/* Mã QR chỉ có ích trên poster in dán tại cửa hàng (dẫn về trang này); xem trên web thì ẩn. */}
          <div className="bp-print-qr">
            {qr ? <div className="bp-qr-svg" dangerouslySetInnerHTML={{ __html: qr }} /> : null}
            <span>Quét mã để xem chi tiết &amp; thể lệ chương trình</span>
          </div>
        </section>

        <footer className="bp-foot">
          <a href={HOTLINE_HREF}><Icon name="phone" size={15} /> Hotline: <b>{BRAND.hotline}</b></a>
          <span><Icon name="globe" size={15} /> {location.host}</span>
        </footer>
        <p className="bp-legal">
          Quyền lợi theo quy tắc bảo hiểm của đơn vị bảo hiểm và thể lệ chương trình {program.code}. Chương trình có thể kết
          thúc sớm khi hết hạn mức. Mỗi số CCCD tối đa 1 suất đang hiệu lực khi kích hoạt bằng QR trên bao bì.
          <br />*Theo điều kiện, điều khoản bảo hiểm chi tiết.
        </p>
      </article>

      {program.terms ? (
        <section className="card pad bp-terms no-print">
          <h2>Thể lệ tóm tắt</h2>
          <p>{program.terms}</p>
          <a href="/the-le-bao-hiem">Xem thể lệ đầy đủ <Icon name="arrow-right" size={14} /></a>
        </section>
      ) : null}
    </div>
  );
}
