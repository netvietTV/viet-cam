// Quyền lợi bảo hiểm cho khách có hạn mức công nợ được duyệt từ ngưỡng (dữ liệu: GET /api/credit-insurance).
// Mọi con số lấy từ cấu hình admin; chương trình tắt → không hiện gì.
//   <CreditInsuranceShowcase />  khối lớn ở trang Đăng ký công nợ
//   <CreditInsuranceBand />      dải giới thiệu ở trang Đại lý / Đăng ký đại lý / Báo giá
//   <CreditInsuranceHint />      gợi ý ngay dưới ô "Hạn mức mong muốn"

import { Icon } from './icon.tsx';
import { money } from '../lib/money.ts';
import { fetchCreditInsurance } from '../services/credit.ts';
import type { CreditInsurance } from '../services/credit.ts';

const BENEFIT_ICONS = ['heart-pulse', 'shield-plus', 'bed-double', 'hand-heart', 'stethoscope', 'badge-check'];

/** 1.000.000.000 → "1 tỷ", 500.000.000 → "500 triệu", 1.500.000.000 → "1,5 tỷ". */
export function shortVnd(value: number): string {
  const n = Number(value) || 0;
  const fmt = (x: number) => (Math.round(x * 10) / 10).toLocaleString('vi-VN');
  if (n >= 1e9) return fmt(n / 1e9) + ' tỷ';
  if (n >= 1e6) return fmt(n / 1e6) + ' triệu';
  return money(n);
}

export function useCreditInsurance(enabled = true): CreditInsurance | null {
  const [data, setData] = React.useState<CreditInsurance | null>(null);
  React.useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetchCreditInsurance().then((value) => { if (alive) setData(value); });
    return () => { alive = false; };
  }, [enabled]);
  return data;
}

export function CreditInsuranceShowcase({ insurance }: { insurance?: CreditInsurance | null }) {
  const fetched = useCreditInsurance(insurance === undefined);
  const ins = insurance === undefined ? fetched : insurance;
  if (!ins) return null;
  return (
    <section className="cri-show" id="cr-insurance" aria-labelledby="cri-show-h">
      <div className="cri-show-head">
        <div className="cri-show-copy">
          <span className="cri-eyebrow"><Icon name="gift" size={15} /> Quyền lợi dành cho khách công nợ</span>
          <h2 id="cri-show-h">
            Hạn mức từ <b>{shortVnd(ins.minLimit)}</b> — tặng bảo hiểm quyền lợi lên đến <em>{shortVnd(ins.topAmount)}</em>
          </h2>
          <p>
            {(ins.programName ? ins.programName + ' của ' : 'Bảo hiểm của ') + (ins.insurer || 'đơn vị bảo hiểm')
              + ' — áp dụng khi hạn mức công nợ được Việt Cam phê duyệt từ ' + money(ins.minLimit) + ' trở lên.'}
          </p>
        </div>
        <div className="cri-show-seal" aria-hidden="true">
          <Icon name="shield-check" size={34} />
          <small>Lên đến</small>
          <b>{shortVnd(ins.topAmount)}</b>
        </div>
      </div>
      <div className={'cri-cards n' + Math.min(ins.benefits.length, 3)}>
        {ins.benefits.map((b, i) => (
          <article className="cri-card" key={b.code + b.title}>
            <div className="cri-card-top">
              <span className="cri-card-ico"><Icon name={BENEFIT_ICONS[i % BENEFIT_ICONS.length]} size={20} /></span>
              <span className="cri-card-code">{'Quyền lợi ' + (b.code || String.fromCharCode(65 + i))}</span>
            </div>
            <p className="cri-card-title">{b.title}</p>
            <div className="cri-card-amount"><small>Tối đa</small><strong>{shortVnd(b.amount)}</strong></div>
          </article>
        ))}
      </div>
      <div className="cri-show-foot">
        {ins.insurer === 'Bảo Minh' ? <img src="/images/doi-tac/bao-minh.svg" alt="Bảo Minh" height={26} /> : <b>{ins.insurer}</b>}
        <p>{ins.note || 'Quyền lợi theo quy tắc, điều kiện của đơn vị bảo hiểm.'}</p>
      </div>
    </section>
  );
}

export function CreditInsuranceBand({ id }: { id?: string }) {
  const ins = useCreditInsurance();
  if (!ins) return null;
  return (
    <aside className="cri-band" id={id} aria-label="Quyền lợi bảo hiểm cho khách mua hàng công nợ">
      <span className="cri-band-seal" aria-hidden="true"><Icon name="shield-check" size={26} /></span>
      <div className="cri-band-copy">
        <b>{'Hạn mức công nợ từ ' + shortVnd(ins.minLimit) + ': tặng bảo hiểm ' + (ins.insurer || '') + ' lên đến ' + shortVnd(ins.topAmount)}</b>
        <ul>
          {ins.benefits.map((b, i) => (
            <li key={b.code + b.title}><span>{b.code || String.fromCharCode(65 + i)}</span>{b.title + ' · ' + shortVnd(b.amount)}</li>
          ))}
        </ul>
      </div>
      <a className="cri-band-cta" href="/dang-ky-cong-no#cr-insurance">Đăng ký công nợ <Icon name="arrow-right" size={15} /></a>
    </aside>
  );
}

export function CreditInsuranceHint({ limit }: { limit: number }) {
  const ins = useCreditInsurance();
  if (!ins) return null;
  const ok = limit >= ins.minLimit;
  return (
    <p className={'cri-hint' + (ok ? ' ok' : '')} id="cr-insurance-hint">
      <Icon name={ok ? 'shield-check' : 'shield'} size={15} />
      <span>
        {ok
          ? 'Mức đề nghị đạt ngưỡng quyền lợi bảo hiểm ' + (ins.insurer || '') + ' lên đến ' + shortVnd(ins.topAmount)
            + '. Quyền lợi áp dụng khi hạn mức được duyệt từ ' + shortVnd(ins.minLimit) + '.'
          : 'Hạn mức được duyệt từ ' + shortVnd(ins.minLimit) + ' trở lên được tặng bảo hiểm ' + (ins.insurer || '') + ' lên đến ' + shortVnd(ins.topAmount) + '.'}
      </span>
    </p>
  );
}
