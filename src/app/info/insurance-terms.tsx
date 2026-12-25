// /the-le-bao-hiem — thân trang "Chương trình quyền lợi bảo hiểm" (phần hero dùng khung chung của trang thông tin).
// Số liệu chương trình (thời hạn, túi từ bao nhiêu kg, tổng quyền lợi) đọc từ chương trình đang chạy (/api/insurance/program,
// sửa ở /admin/chuong-trinh); quyền lợi A/B/C, thời gian chờ, điều kiện, quy tắc lấy từ mẫu giấy chứng nhận Bảo Minh
// (src/constants/bao-minh-certificate.ts). Phần chữ riêng của Việt Cam (lưu ý, hạn mức) ở info-content.js.

import { Icon } from '../../components/icon.tsx';
import { BmSummary } from '../../components/bao-minh-rules.tsx';
import {
  BM_BENEFITS, BM_ELIGIBILITY, BM_INSURER, BM_RULE_DECISION, BM_WAITING, BM_WAITING_NOTE, BM_RULES_URL,
} from '../../constants/bao-minh-certificate.ts';
import { useLoad } from '../../hooks/use-load.ts';
import { get } from '../../lib/api.ts';
import { BRAND, HOTLINE_HREF } from '../../lib/brand.ts';
import { MIC_BENEFITS, MIC_ELIGIBILITY, MIC_NAME, MIC_TREATMENT_NOTE } from '../../constants/mic-an-tam.ts';
import { REGISTER_DAYS, insurerOf, ruleText } from '../../lib/insurance-rule.js';
import type { PublicProgram } from '../../types/admin.ts';

type AnyPage = Record<string, any>;

const BENEFIT_LOOK: Record<string, { icon: string; tone: string; short: string; desc: string }> = {
  A: { icon: 'heart-pulse', tone: 'rose', short: 'Tử vong do ốm đau, bệnh tật, thai sản', desc: 'Chi trả 100% số tiền bảo hiểm.' },
  B: { icon: 'shield-plus', tone: 'amber', short: 'Tử vong, thương tật thân thể do tai nạn', desc: 'Chi trả theo tỷ lệ thương tật, tối đa 100% số tiền bảo hiểm.' },
  C: { icon: 'bed-double', tone: 'blue', short: 'Nằm viện, phẫu thuật do ốm đau, bệnh tật, thai sản', desc: 'Trợ cấp ngày nằm viện và chi phí phẫu thuật theo bảng tỷ lệ của Bảo Minh.' },
};

function durationText(days: number): string {
  if (days >= 28 && days <= 31) return '01 tháng';
  if (days && days % 30 === 0) return String(days / 30).padStart(2, '0') + ' tháng';
  return days ? days + ' ngày' : '01 tháng';
}

const vnd = (n: number) => Math.round(n).toLocaleString('vi-VN');

export function InsuranceTerms({ page }: { page: AnyPage }) {
  const { data } = useLoad(() => get<{ program: PublicProgram | null }>('/insurance/program'), []);
  const program = data && data.program;
  const bm = program && program.benefits.find((b) => /b[ảa]o\s*minh/i.test(b.title + ' ' + (b.note || '')));
  const total = (bm && bm.amount) || 80000000;
  const duration = durationText(program ? program.durationDays : 30);
  const rule = ruleText(program ? program.minOrderKg : 10, program ? program.minBagKg : 0);
  const hasMic = !!program && program.benefitMode === 'choose' && program.benefits.some((b) => insurerOf(b) === 'mic');
  const activateHref = (program && program.registerUrl) || '/kich-hoat';

  return (
    <div className="tl">
      {/* 1. Tổng quan */}
      <section className="tl-over">
        <div className="tl-over-main">
          <span className="tl-kicker"><Icon name="gift" size={15} /> Quà tặng khi mua gạo Việt Cam</span>
          <h2>Mua gạo Việt Cam — nhận suất <em>bảo hiểm</em> miễn phí</h2>
          <p id="tl-rule"><b>{rule}</b>{hasMic ? ' Mỗi suất chọn 1 trong 2: Bảo Minh hoặc MIC An Tâm.' : ''}</p>
          <div className="tl-total">
            <small>Tổng quyền lợi lên đến</small>
            <strong>{vnd(total)}<span>đ</span></strong>
          </div>
          <ul className="tl-chips">
            <li><Icon name="calendar-days" size={15} /> Hiệu lực {duration}</li>
            <li><Icon name="users" size={15} /> Cho bạn hoặc người thân</li>
            <li><Icon name="map-pin" size={15} /> Phạm vi: Việt Nam</li>
            <li><Icon name="badge-check" size={15} /> Miễn phí, không cần đóng phí</li>
          </ul>
          <div className="tl-cta">
            <a className="btn" href={activateHref} id="tl-activate"><Icon name="shield-check" size={17} /> Kích hoạt bảo hiểm</a>
            <a className="btn btn-ghost" href="/bao-hiem"><Icon name="scan-qr-code" size={17} /> Poster & mã QR</a>
          </div>
        </div>
        <aside className="tl-over-card" aria-label="Đơn vị bảo hiểm">
          <img src="/images/bao-minh/logo-gcn.jpg" alt="Bảo Minh" width={64} height={76} />
          <b>{BM_INSURER.name}</b>
          <span>Đơn vị bảo hiểm · Tổng Công ty Cổ phần Bảo Minh</span>
          <hr />
          <b>Bên mua bảo hiểm</b>
          <span>Công ty CP XNK ĐT TM DV Việt Cam mua bảo hiểm tặng khách hàng</span>
        </aside>
      </section>

      {/* 2. Quyền lợi A/B/C */}
      <section className="tl-sec">
        <header className="tl-head">
          <h2>{hasMic ? 'Lựa chọn 1: Bảo Minh' : 'Quyền lợi bảo hiểm'}</h2>
          <p>Mỗi suất gồm 3 quyền lợi, tổng cộng {vnd(total)} đồng.</p>
        </header>
        <div className="tl-benefits">
          {BM_BENEFITS.map((b) => {
            const look = BENEFIT_LOOK[b.key];
            const [amount, unit] = [b.amount.split(' ')[0], b.amount.split(' ').slice(1).join(' ')];
            return (
              <article key={b.key} className={'tl-benefit ' + look.tone}>
                <span className="tl-benefit-ico"><Icon name={look.icon} size={24} /></span>
                <span className="tl-benefit-key">Quyền lợi {b.key}</span>
                <h3>{look.short}</h3>
                <p className="tl-benefit-amt"><strong>{amount}</strong> {unit}</p>
                <p className="tl-benefit-desc">{look.desc}</p>
              </article>
            );
          })}
        </div>
        <p className="tl-fine">{BM_RULE_DECISION}</p>
      </section>

      {hasMic ? (
        <section className="tl-sec" id="tl-mic">
          <header className="tl-head">
            <h2>Lựa chọn 2: MIC An Tâm</h2>
            <p>{MIC_NAME}, hiệu lực {duration}. MIC gửi Giấy chứng nhận qua email.</p>
          </header>
          <div className="tl-two">
            <div className="tl-card">
              <h2><Icon name="shield-plus" size={19} /> Quyền lợi</h2>
              <ul className="tl-wait">
                {MIC_BENEFITS.map((b) => <li key={b.key}><span>{b.title}</span><b>{b.amount}</b></li>)}
              </ul>
            </div>
            <div className="tl-card">
              <h2><Icon name="user-check" size={19} /> Ai được tham gia?</h2>
              <ul className="tl-check">
                {MIC_ELIGIBILITY.map((x) => <li key={x}><Icon name="check" size={15} /> <span>{x}</span></li>)}
              </ul>
              <p className="tl-muted">{MIC_TREATMENT_NOTE}</p>
            </div>
          </div>
        </section>
      ) : null}

      {/* 3. Cách nhận */}
      <section className="tl-sec">
        <header className="tl-head">
          <h2>Cách nhận quyền lợi</h2>
          <p>Thực hiện ngay trên điện thoại, không cần giấy tờ bản cứng.</p>
        </header>
        <div className="tl-ways">
          <div className="tl-way">
            <span className="tl-way-tag"><Icon name="globe" size={15} /> Mua trên {location.host.replace(/^www\./, '')}</span>
            <ol>
              <li><b>Đặt mua gạo</b> trên website, đủ số kg như trên.</li>
              <li>Vào trang đơn hàng, bấm <b>Đăng ký bảo hiểm</b>: {hasMic ? 'chọn bảo hiểm và khai' : 'khai'} thông tin người được bảo hiểm.</li>
              <li>Thời hạn {duration} tính từ khi bạn <b>đăng ký xong</b> và Việt Cam đã <b>xác nhận đơn</b>.</li>
              <li>Đăng ký trong <b>{REGISTER_DAYS} ngày</b> kể từ khi mua; quá hạn suất không còn giá trị.</li>
            </ol>
          </div>
          <div className="tl-way">
            <span className="tl-way-tag"><Icon name="store" size={15} /> Mua tại cửa hàng, đại lý</span>
            <ol>
              <li><b>Quét mã QR</b> trên bao bì hoặc vào <b>{location.host.replace(/^www\./, '')}</b>.</li>
              <li>Bấm <b>Kích hoạt bảo hiểm</b>, đăng nhập tài khoản.</li>
              <li>Chụp <b>CCCD / VNeID</b> để tự điền thông tin, chụp <b>số seri</b> trên bao bì (gạo tím than 1 túi; loại khác 2 túi 5kg). Mỗi seri đăng ký 01 lần.</li>
              <li>Kiểm tra lại thông tin, xác nhận bằng <b>mã OTP</b> là hoàn tất. Đăng ký trong <b>{REGISTER_DAYS} ngày</b> kể từ khi mua.</li>
            </ol>
          </div>
          <div className="tl-way tl-way-cert">
            <span className="tl-way-tag"><Icon name="file-badge" size={15} /> Giấy chứng nhận điện tử</span>
            <div className="tl-cert-mini" aria-hidden="true">
              <img src="/images/bao-minh/logo-gcn.jpg" alt="" />
              <b>GIẤY CHỨNG NHẬN BẢO HIỂM</b>
              <i /><i /><i className="s" /><i /><i className="s" />
            </div>
            <p>{hasMic ? 'Với Bảo Minh: kích' : 'Kích'} hoạt xong, bạn nhận <b>Giấy chứng nhận bảo hiểm</b> do Bảo Minh Bến Nghé cấp. Xem và lưu PDF bất cứ lúc nào tại <b>Tài khoản → Bảo hiểm của tôi</b>.</p>
            <a className="tl-link" href="/tai-khoan?muc=bao-hiem">Bảo hiểm của tôi <Icon name="arrow-right" size={14} /></a>
          </div>
        </div>
      </section>

      {/* 4. Thời gian chờ + điều kiện */}
      <section className="tl-two">
        <div className="tl-card">
          <h2><Icon name="hourglass" size={19} /> Thời gian chờ{hasMic ? ' (Bảo Minh)' : ''}</h2>
          <p className="tl-muted">{BM_WAITING_NOTE}</p>
          <ul className="tl-wait">
            {BM_WAITING.map(([risk, wait]) => (
              <li key={risk} className={/không/i.test(wait) ? 'now' : ''}>
                <span>{risk}</span>
                <b>{wait}</b>
              </li>
            ))}
          </ul>
        </div>
        <div className="tl-card">
          <h2><Icon name="user-check" size={19} /> Ai được tham gia{hasMic ? ' Bảo Minh' : ''}?</h2>
          <p className="tl-muted">{BM_ELIGIBILITY.intro}</p>
          <ul className="tl-check">
            {BM_ELIGIBILITY.list.map((x) => <li key={x}><Icon name="check" size={15} /> <span>{x}</span></li>)}
          </ul>
        </div>
      </section>

      {/* 5. Tóm tắt quy tắc đầy đủ */}
      <section className="tl-sec">
        <details className="tl-rules" id="tom-tat-quy-tac">
          <summary>
            <span><Icon name="scroll-text" size={19} /> Tóm tắt quy tắc Bảo hiểm Sức khỏe toàn diện</span>
            <small>Phạm vi, quyền lợi chi tiết, điều khoản loại trừ, nghĩa vụ kê khai, bảo vệ dữ liệu cá nhân</small>
            <Icon name="chevron-down" size={20} />
          </summary>
          <div className="tl-rules-body"><BmSummary /></div>
        </details>
      </section>

      {/* 6. Đơn vị bảo hiểm & lưu ý */}
      <section className="tl-two">
        <div className="tl-card">
          <h2><Icon name="building-2" size={19} /> Đơn vị bảo hiểm & hỗ trợ</h2>
          <dl className="tl-dl">
            <div><dt>Đơn vị bảo hiểm</dt><dd>{BM_INSURER.name}</dd></div>
            <div><dt>Địa chỉ</dt><dd>{BM_INSURER.address}</dd></div>
            <div><dt>Hotline Bảo Minh</dt><dd><a href={'tel:' + BM_INSURER.hotline.replace(/\D/g, '')}>{BM_INSURER.hotline}</a></dd></div>
            <div><dt>Hotline Việt Cam</dt><dd><a href={HOTLINE_HREF}>{BRAND.hotline}</a></dd></div>
            <div><dt>Quy tắc đầy đủ</dt><dd><a href={BM_RULES_URL} target="_blank" rel="noopener noreferrer">baominh.com.vn</a></dd></div>
          </dl>
        </div>
        <div className="tl-card">
          <h2><Icon name="info" size={19} /> Lưu ý</h2>
          <ul className="tl-check">
            {(page.sections || []).map((s: AnyPage) => <li key={s.h}><Icon name="dot" size={15} /> <span><b>{s.h}:</b> {s.p}</span></li>)}
            {(page.notes || []).map((n: string) => <li key={n}><Icon name="dot" size={15} /> <span>{n}</span></li>)}
          </ul>
        </div>
      </section>
    </div>
  );
}
