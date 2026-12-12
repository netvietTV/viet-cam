// /bao-hiem — Poster giới thiệu chương trình tặng bảo hiểm khi mua gạo.
//
// Dựng hoàn toàn bằng HTML/CSS (không dùng ảnh): túi gạo, hoa giấy, ruy băng là CSS; biểu tượng là
// SVG vector (lucide); mã QR sinh bằng code (qrcode-generator) trỏ về chính trang này. Nội dung
// (quyền lợi, thời hạn, điều kiện kg) đọc từ chương trình đang chạy — sửa ở /admin/chuong-trinh.
// In được khổ A4 (nút "In poster") để dán tại cửa hàng / đại lý.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { get } from '../../lib/api.ts';
import { BRAND, HOTLINE_HREF } from '../../lib/brand.ts';
import { loadQrLib, qrSvg } from '../../lib/qr-code.ts';
import { toast } from '../../features/toast/store.ts';

interface PosterBenefit {
  icon: string;
  title: string;
  amount: number;
  note: string;
}

interface PosterProgram {
  code: string;
  name: string;
  partner: string;
  durationDays: number;
  minBagKg: number;
  benefits: PosterBenefit[];
  terms: string;
}

/** Cỡ túi Việt Cam đang bán — poster chỉ hiện các cỡ đạt điều kiện kg của chương trình. */
const BAG_SIZES = [2, 5];

const STEPS = [
  { icon: 'shopping-bag', title: 'Mua túi gạo', text: 'Túi Việt Cam đủ điều kiện, mỗi túi một suất' },
  { icon: 'scan-line', title: 'Quét mã QR trên túi', text: 'Mã in trên túi hoặc gửi kèm đơn hàng' },
  { icon: 'badge-check', title: 'Khai báo & kích hoạt', text: 'Nhập thông tin người được bảo hiểm' },
];

/** 30.000.000 → { big: '30', unit: 'TRIỆU' }; số lẻ → định dạng đầy đủ. */
function amountParts(amount: number): { big: string; unit: string } {
  if (amount >= 1000000000 && amount % 100000000 === 0) return { big: String(amount / 1000000000).replace('.', ','), unit: 'TỶ ĐỒNG' };
  if (amount >= 1000000 && amount % 100000 === 0) return { big: String(amount / 1000000).replace('.', ','), unit: 'TRIỆU ĐỒNG' };
  return { big: amount.toLocaleString('vi-VN'), unit: 'ĐỒNG' };
}

function durationText(days: number): string {
  if (days >= 28 && days <= 31) return '1 THÁNG';
  if (days % 30 === 0) return days / 30 + ' THÁNG';
  return days + ' NGÀY';
}

function Confetti() {
  // Hoa giấy trang trí: các mảnh CSS xoay ngẫu nhiên cố định (không dùng ảnh).
  const pieces = [
    [6, 4, 'r', -20], [18, 9, 'g', 35], [31, 3, 'b', 10], [47, 7, 'y', -40], [62, 2, 'r', 25], [77, 8, 'g', -15],
    [90, 4, 'b', 50], [12, 20, 'y', 15], [86, 18, 'r', -30], [95, 30, 'y', 20], [3, 34, 'b', -45], [70, 14, 'y', 60],
  ];
  return (
    <div className="ip-confetti" aria-hidden="true">
      {pieces.map(([left, top, tone, rotate], index) => (
        <i key={index} className={'c-' + tone} style={{ left: left + '%', top: top + '%', transform: 'rotate(' + rotate + 'deg)' }} />
      ))}
    </div>
  );
}

function RiceBag({ kg }: { kg: number }) {
  return (
    <div className="ip-bag" aria-label={'Túi gạo ' + kg + 'kg'}>
      <div className="ip-bag-top" />
      <div className="ip-bag-body">
        <span className="ip-bag-brand">VIỆT CAM</span>
        <span className="ip-bag-stripe" />
        <Icon name="wheat" size={22} className="ip-bag-ico" />
        <span className="ip-bag-kg">{kg}kg</span>
      </div>
    </div>
  );
}

export default function InsurancePosterPage() {
  const { data, error, loading } = useLoad(() => get<{ program: PosterProgram | null }>('/insurance/program'), []);
  const [qr, setQr] = React.useState('');
  const pageUrl = location.origin + '/bao-hiem';

  React.useEffect(() => {
    document.title = 'Mua gạo tặng bảo hiểm — ' + BRAND.name;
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

  const bags = BAG_SIZES.filter((kg) => kg >= (program.minBagKg || 0));
  const duration = durationText(program.durationDays);
  const durationLower = duration === '1 THÁNG' ? '01 tháng' : duration.toLowerCase();
  const bagText = bags.map((kg) => kg + 'kg').join(' hoặc ');
  const choose = program.benefits.length > 1;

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
      toast('Đã chép link poster', 'ok');
    } catch (_) {
      toast(pageUrl, 'ok');
    }
  };

  return (
    <div className="container page ip-page">
      <div className="ip-toolbar no-print">
        <a className="btn btn-ghost btn-sm" href="/trang/chuong-trinh-bao-hiem">
          <Icon name="file-text" size={15} /> Thể lệ đầy đủ
        </a>
        <span className="ip-toolbar-gap" />
        <button className="btn btn-ghost btn-sm" type="button" onClick={copyLink}>
          <Icon name="link" size={15} /> Chép link
        </button>
        <button className="btn btn-ghost btn-sm" type="button" id="ip-download-qr" disabled={!qr} onClick={downloadQr}>
          <Icon name="qr-code" size={15} /> Tải mã QR
        </button>
        <button className="btn btn-sm" type="button" id="ip-print" onClick={() => window.print()}>
          <Icon name="printer" size={15} /> In poster
        </button>
      </div>

      <article className="ip-poster" id="ip-poster">
        <Confetti />
        <span className="ip-glow g1" aria-hidden="true" />
        <span className="ip-glow g2" aria-hidden="true" />

        <header className="ip-head">
          <div className="ip-wordmark">
            <span className="ip-tri" aria-hidden="true"><i /><i /><i /></span>
            <b>VIỆT CAM</b>
          </div>
          <span className="ip-kicker">Gạo ngon mỗi nhà</span>
        </header>

        <section className="ip-hero">
          <p className="ip-pre">Mua gạo</p>
          <h1 className="ip-title">
            Nhận quyền lợi bảo hiểm
            <span className="ip-duration">{duration}</span>
          </h1>
          <p className="ip-lead">
            Khi mua 01 gói gạo Việt Cam {bagText}, khách hàng được hưởng quyền lợi bảo hiểm trong thời hạn {durationLower}.
          </p>
        </section>

        <section className="ip-bags">
          <div className="ip-bag-row">
            {bags.map((kg, index) => (
              <React.Fragment key={kg}>
                {index > 0 ? <span className="ip-or">hoặc</span> : null}
                <RiceBag kg={kg} />
              </React.Fragment>
            ))}
          </div>
          <div className="ip-equals">
            <span className="ip-eq-sign"><Icon name="arrow-right" size={22} /></span>
            <div>
              <b>1 túi = 1 suất bảo hiểm</b>
              <span>Mua nhiều túi — bảo vệ được nhiều người thân</span>
            </div>
          </div>
        </section>

        <section className="ip-benefits">
          <div className="ip-ribbon">
            <span>{choose ? 'Chọn 1 trong ' + program.benefits.length + ' gói bảo hiểm' : 'Quyền lợi bảo hiểm'}</span>
          </div>
          <div className="ip-benefit-list">
            {program.benefits.map((benefit, index) => {
              const parts = amountParts(benefit.amount);
              return (
                <React.Fragment key={benefit.title + index}>
                {choose && index > 0 ? <div className="ip-or-line"><span>hoặc</span></div> : null}
                <div className={index % 2 ? 'ip-benefit alt' : 'ip-benefit'}>
                  <div className="ip-benefit-ico">
                    <Icon name={benefit.icon || 'shield-plus'} size={30} />
                  </div>
                  <div className="ip-benefit-text">
                    <span className="ip-benefit-tag">{(choose ? 'Gói ' : 'Quyền lợi ') + String.fromCharCode(65 + index)}</span>
                    <b>{benefit.title}</b>
                    {benefit.note ? <small>{benefit.note}</small> : null}
                  </div>
                  {benefit.amount > 0 ? (
                    <div className="ip-amount">
                      <strong>{parts.big}</strong>
                      <span>{parts.unit}</span>
                    </div>
                  ) : null}
                </div>
                </React.Fragment>
              );
            })}
          </div>
          <p className="ip-valid">
            <Icon name="calendar-check" size={15} /> Hiệu lực {program.durationDays} ngày kể từ khi kích hoạt
          </p>
        </section>

        <section className="ip-steps">
          {STEPS.map((step, index) => (
            <div className="ip-step" key={step.title}>
              <span className="ip-step-no">{index + 1}</span>
              <Icon name={step.icon} size={22} />
              <b>{step.title}</b>
              <span>{step.text}</span>
            </div>
          ))}
        </section>

        <section className="ip-qr-band">
          <div className="ip-qr" aria-label="Mã QR xem chương trình">
            {qr ? <div className="ip-qr-svg" dangerouslySetInnerHTML={{ __html: qr }} /> : <div className="ip-qr-wait">Đang tạo mã QR…</div>}
          </div>
          <div className="ip-qr-text">
            <b>Quét mã để xem chi tiết &amp; thể lệ</b>
            <span>Mở camera điện thoại, hướng vào mã QR</span>
            <a className="ip-cta no-print-link" href="/danh-muc/gao-dac-san">
              Mua gạo ngay <Icon name="arrow-right" size={16} />
            </a>
            <span className="ip-url">{location.host + '/bao-hiem'}</span>
          </div>
        </section>

        <footer className="ip-foot">
          <a href={HOTLINE_HREF}>
            <Icon name="phone" size={15} /> Hotline: <b>{BRAND.hotline}</b>
          </a>
          <span>
            <Icon name="globe" size={15} /> {location.host}
          </span>
        </footer>
        <p className="ip-legal">
          Quyền lợi theo quy tắc bảo hiểm của đơn vị bảo hiểm và thể lệ chương trình {program.code}. Chương trình có thể kết
          thúc sớm khi hết hạn mức.
        </p>
      </article>
    </div>
  );
}
