// /bao-hiem — Trang giới thiệu chương trình "Mua gạo Việt Cam tặng bảo hiểm", hiển thị TOÀN MÀN HÌNH
// (layout.tsx bỏ header/footer cho đường dẫn này).
//
// Ảnh bao bì là ảnh THẬT của sản phẩm đang bán (API /insurance/program → bags, mỗi cỡ túi một ảnh);
// chưa có ảnh thì dùng túi vẽ bằng CSS. Nội dung (quyền lợi Bảo Minh, bảo hiểm chất lượng gạo, thời hạn,
// điều kiện kg) đọc từ chương trình đang chạy — sửa ở /admin/chuong-trinh. Kích hoạt: /kich-hoat
// (đăng nhập + CCCD). Mã QR (chỉ hiện khi in) trỏ về trang này. In được khổ A4 để dán tại cửa hàng / đại lý.

import { insurerOf } from '../../lib/insurance-rule.js';
import { MIC_BENEFITS, MIC_NAME } from '../../constants/mic-an-tam.ts';
import { Icon } from '../../components/icon.tsx';
import { Loader } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { get } from '../../lib/api.ts';
import { BRAND, HOTLINE_HREF } from '../../lib/brand.ts';
import { loadQrLib, qrSvg } from '../../lib/qr-code.ts';
import { toast } from '../../features/toast/store.ts';
import { BM_BENEFITS, BM_INSURER, BM_PRODUCT_NAME, BM_WEBSITE } from '../../constants/bao-minh-certificate.ts';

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

  if (loading && !data) return <div className="bp-page"><Loader text="Đang tải chương trình bảo hiểm…" tone="dark" /></div>;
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
  const double = all && program.benefits.length >= 2;
  // Chương trình Bảo Minh → hiện phạm vi bảo hiểm A/B/C theo poster "Bảo hiểm Chăm sóc sức khỏe" của Bảo Minh.
  const baoMinh = program.benefits.some((b) => /b[ảa]o\s*minh/i.test(b.title + ' ' + (b.note || '')));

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
          <img src="/images/logo-mark.webp" alt="" width={32} height={32} />
          <b>VIỆT CAM</b>
        </a>
        <div className="bp-tools">
          <a className="bp-tool strong" href={program.registerUrl || '/kich-hoat'} id="bp-activate-top" {...(program.registerUrl ? { target: '_blank', rel: 'noopener noreferrer' } : {})}><Icon name="badge-check" size={15} /> <span>Kích hoạt</span></a>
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
            <span className="bp-ribbon">{double ? 'Tặng bảo hiểm kép' : 'Tặng bảo hiểm'}</span>
          </h1>
          {quality ? (
            <QualityShield title={program.qualityTitle || 'Bảo hiểm chất lượng gạo'} />
          ) : null}
        </header>

        <section className={'bp-intro' + (quality ? '' : ' solo')}>
          {photos.length ? (
            <div className={'bp-photos n' + photos.length}>
              <span className="bp-glow" aria-hidden="true" />
              {photos.map((bag, index) => (
                <BagPhoto key={bag.href} bag={bag} index={index} count={photos.length} />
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
                <li key={item}><span className="bp-check"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></svg></span><span>{item}</span></li>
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
                {benefit.logo ? (
                  <div className="bp-card-brand logo"><img src={benefit.logo} alt={benefit.title} /></div>
                ) : (
                  <div className="bp-card-brand">
                    <Icon name={benefit.icon || 'shield-check'} size={26} />
                    <b>{benefit.title}</b>
                  </div>
                )}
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
          {baoMinh ? (
            <div className="bp-scope" id="bp-scope">
              <h3>Phạm vi bảo hiểm Bảo Minh · <span>{BM_PRODUCT_NAME}</span></h3>
              <ol>
                {BM_BENEFITS.map((b) => (
                  <li key={b.key}>
                    <span className="bp-scope-key">{b.key}</span>
                    <span className="bp-scope-title">{b.title}</span>
                    <strong>{Math.round(b.sum / 1000000)} <em>triệu</em></strong>
                  </li>
                ))}
              </ol>
              <p>
                <span><Icon name="phone" size={13} /> Hotline Bảo Minh: <a href={'tel:' + BM_INSURER.hotline.replace(/\D/g, '')}>{BM_INSURER.hotline.replace('-', ' ').replace(/(\d{3})(\d{3})$/, '$1 $2')}</a></span>
                <span><Icon name="globe" size={13} /> <a href={'https://www.' + BM_WEBSITE} target="_blank" rel="noopener noreferrer">{BM_WEBSITE}</a></span>
              </p>
            </div>
          ) : null}
          {program.benefits.some((b) => insurerOf(b) === 'mic') ? (
            <div className="bp-scope" id="bp-scope-mic">
              <h3>Phạm vi bảo hiểm · <span>{MIC_NAME}</span></h3>
              <ol>
                {MIC_BENEFITS.map((b) => (
                  <li key={b.key}>
                    <span className="bp-scope-key">{b.key}</span>
                    <span className="bp-scope-title">{b.title}</span>
                    <strong>{/^30/.test(b.amount) ? <>30 <em>triệu</em></> : <em>theo tỷ lệ</em>}</strong>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
          <div className="bp-equation">
            <div className="bp-eq-item">
              <Icon name="shopping-bag" size={26} />
              {program.minOrderKg ? <span>Mua <b>{program.minOrderKg}kg</b> gạo<br />(tím than: <b>1 túi 2kg</b>)</span> : <span>Mua <b>01</b> túi gạo<br /><b>{bagText}</b></span>}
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
                <li><span>2</span><div>Việt Cam <b>xác nhận đơn</b> hàng của bạn</div></li>
                {program.registerUrl
                  ? <li><span>3</span><div>Thanh toán xong, <b>quét mã QR</b> hiện ở trang đơn hàng để đăng ký bảo hiểm</div></li>
                  : <li><span>3</span><div>Ở trang đơn hàng, bấm <b>Đăng ký bảo hiểm</b> và khai <b>CCCD</b>; đăng ký trong <b>30 ngày</b> kể từ khi mua, thời hạn tính từ khi đăng ký xong</div></li>}
              </ol>
              <a className="bp-cta no-print" href="/danh-muc/gao-dac-san">Mua gạo ngay <Icon name="arrow-right" size={16} /></a>
            </div>
            <div className="bp-way">
              <span className="bp-way-tag"><Icon name="store" size={16} /> Mua tại cửa hàng, đại lý</span>
              <ol className="bp-steps">
                <li><span>1</span><div>Quét mã QR <b>trên bao bì</b> hoặc vào <b>{location.host + '/bao-hiem'}</b></div></li>
                {program.registerUrl ? (
                  <>
                    <li><span>2</span><div>Bấm <b>Kích hoạt bảo hiểm</b> để mở trang đăng ký</div></li>
                    <li><span>3</span><div>Điền thông tin người được bảo hiểm và <b>gửi đăng ký</b></div></li>
                  </>
                ) : (
                  <>
                    <li><span>2</span><div>Bấm <b>Kích hoạt</b>, đăng nhập, chụp <b>CCCD</b> để tự điền thông tin và chụp <b>số seri</b> trên bao bì</div></li>
                    <li><span>3</span><div>Chọn gói bảo hiểm, kiểm tra lại thông tin và nhập <b>mã OTP</b> để hoàn tất</div></li>
                  </>
                )}
              </ol>
              <a className="bp-cta alt no-print" href={program.registerUrl || '/kich-hoat'} {...(program.registerUrl ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>Kích hoạt bảo hiểm</a>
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
          thúc sớm khi hết hạn mức. Mỗi số seri trên bao bì chỉ dùng để đăng ký 01 lần.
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

/** Huy hiệu khiên vàng "Bảo hiểm chất lượng gạo" — vẽ bằng SVG để in sắc nét. */
function QualityShield({ title }: { title: string }) {
  const leaves = (side: 1 | -1) =>
    [0, 1, 2, 3, 4, 5].map((i) => {
      const t = i / 5;
      const x = 100 + side * (54 - t * 30);
      const y = 150 + t * 46;
      const rot = side * (-25 - t * 40);
      return <ellipse key={side + '-' + i} cx={x} cy={y} rx="4.4" ry="9" transform={'rotate(' + rot + ' ' + x + ' ' + y + ')'} />;
    });
  const ear = (rot: number) => (
    <g transform={'rotate(' + rot + ' 100 64)'}>
      <path d="M100 64 V30" stroke="#8a5a00" strokeWidth="2" fill="none" />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <ellipse cx="95.5" cy={36 + i * 7} rx="3.2" ry="5.6" transform={'rotate(-28 95.5 ' + (36 + i * 7) + ')'} />
          <ellipse cx="104.5" cy={36 + i * 7} rx="3.2" ry="5.6" transform={'rotate(28 104.5 ' + (36 + i * 7) + ')'} />
        </g>
      ))}
      <ellipse cx="100" cy="28" rx="3" ry="5.4" />
    </g>
  );
  return (
    <div className="bp-shield" role="img" aria-label={title}>
      <svg viewBox="0 0 200 240" aria-hidden="true">
        <defs>
          <linearGradient id="bps-rim" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff3b0" />
            <stop offset=".35" stopColor="#f5c542" />
            <stop offset=".6" stopColor="#c8860d" />
            <stop offset="1" stopColor="#ffe08a" />
          </linearGradient>
          <linearGradient id="bps-face" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fffbe8" />
            <stop offset=".55" stopColor="#ffe9a6" />
            <stop offset="1" stopColor="#f6c94c" />
          </linearGradient>
          <linearGradient id="bps-gold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f7d36a" />
            <stop offset="1" stopColor="#b97a06" />
          </linearGradient>
        </defs>
        <path d="M100 4 L188 32 Q192 34 192 39 L192 118 Q192 188 100 236 Q8 188 8 118 L8 39 Q8 34 12 32 Z" fill="url(#bps-rim)" />
        <path d="M100 18 L178 42 L178 118 Q178 178 100 220 Q22 178 22 118 L22 42 Z" fill="#b01217" />
        <path d="M100 25 L171 47 L171 118 Q171 173 100 212 Q29 173 29 118 L29 47 Z" fill="url(#bps-face)" />
        <path d="M100 25 L171 47 L171 80 Q100 100 29 80 L29 47 Z" fill="#fff" opacity=".35" />
        <g fill="url(#bps-gold)">{leaves(1)}{leaves(-1)}</g>
        <g fill="url(#bps-gold)">{ear(-24)}{ear(0)}{ear(24)}</g>
        <circle cx="100" cy="190" r="14" fill="#b01217" />
        <path d="M92.5 190 l5.5 5.5 l10 -11" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <b>{title}</b>
    </div>
  );
}

type Bag = { kg: number; name: string; image: string; href: string };

/**
 * Ảnh sản phẩm lưu trên nền trắng — tách nền ngay trên trình duyệt (canvas, cùng nguồn) để túi
 * gạo "đứng" trên nền poster. Không tách được (ảnh khác nguồn, lỗi) → dùng ảnh gốc trong khung sáng.
 */
function cutoutImage(src: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    try {
      if (new URL(src, location.href).origin !== location.origin) img.crossOrigin = 'anonymous';
    } catch (_) { /* đường dẫn tương đối */ }
    img.onerror = () => reject(new Error('load'));
    img.onload = () => {
      try {
        const scale = Math.min(1, 720 / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('ctx');
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h);
        const px = data.data;
        // Nền = điểm trong suốt (ảnh WebP nền trong) hoặc trắng sát mép (ảnh JPG cũ).
        const light = (i: number) => {
          if (px[i + 3] < 24) return true;
          const r = px[i], g = px[i + 1], b = px[i + 2];
          return Math.min(r, g, b) > 246 && Math.max(r, g, b) - Math.min(r, g, b) < 10;
        };
        const bg = new Uint8Array(w * h);
        const stack: number[] = [];
        const seed = (x: number, y: number) => {
          const p = y * w + x;
          if (!bg[p] && light(p * 4)) { bg[p] = 1; stack.push(p); }
        };
        for (let x = 0; x < w; x++) { seed(x, 0); seed(x, h - 1); }
        for (let y = 0; y < h; y++) { seed(0, y); seed(w - 1, y); }
        while (stack.length) {
          const p = stack.pop() as number;
          const x = p % w, y = (p - x) / w;
          if (x > 0) seed(x - 1, y);
          if (x < w - 1) seed(x + 1, y);
          if (y > 0) seed(x, y - 1);
          if (y < h - 1) seed(x, y + 1);
        }
        // Chống "tràn": túi màu trắng sát nền có thể bị tô lan vào thân túi → giữa ảnh bị xoá
        // nhiều thì bỏ tách nền, dùng ảnh gốc trong khung sáng.
        let leak = 0, area = 0;
        for (let y = Math.floor(h * 0.3); y < Math.floor(h * 0.8); y++) {
          for (let x = Math.floor(w * 0.35); x < Math.floor(w * 0.65); x++) { area++; if (bg[y * w + x]) leak++; }
        }
        if (area && leak / area > 0.08) throw new Error('leak');
        let minX = w, minY = h, maxX = -1, maxY = -1;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const p = y * w + x;
            if (bg[p]) { px[p * 4 + 3] = 0; continue; }
            // Viền mềm: điểm sáng sát nền → bán trong suốt.
            const edge = (x > 0 && bg[p - 1]) || (x < w - 1 && bg[p + 1]) || (y > 0 && bg[p - w]) || (y < h - 1 && bg[p + w]);
            if (edge && px[p * 4 + 3] > 200 && Math.min(px[p * 4], px[p * 4 + 1], px[p * 4 + 2]) > 228) px[p * 4 + 3] = 120;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
        if (maxX < 0 || (maxX - minX) * (maxY - minY) < w * h * 0.05) throw new Error('empty');
        ctx.putImageData(data, 0, 0);
        const out = document.createElement('canvas');
        out.width = maxX - minX + 1;
        out.height = maxY - minY + 1;
        const octx = out.getContext('2d');
        if (!octx) throw new Error('ctx');
        octx.drawImage(canvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
        resolve(out.toDataURL('image/png'));
      } catch (error) {
        reject(error);
      }
    };
    img.src = src;
  });
}

function BagPhoto({ bag, index, count }: { bag: Bag; index: number; count: number }) {
  const [cut, setCut] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    let alive = true;
    cutoutImage(bag.image).then((url) => { if (alive) setCut(url); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [bag.image]);
  const cls = 'bp-photo' + (index === count - 1 ? ' last' : '') + (failed ? ' raw' : '') + (cut || failed ? '' : ' wait');
  return (
    <a className={cls} href={bag.href} style={{ zIndex: index + 1 }}>
      <img src={cut || bag.image} alt={bag.name} />
      <span className="bp-photo-kg">{bag.kg}kg</span>
    </a>
  );
}
