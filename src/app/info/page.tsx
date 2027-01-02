// Trang thông tin (URL gọn: /gioi-thieu, /lien-he… — xem INFO_PATHS) — mỗi trang một bố cục riêng, dùng chung khung đầu trang có ảnh
// và khối "Trang liên quan" cuối trang (thay cho thanh menu dọc cũ).
// Nội dung: src/constants/info-content.js (dùng chung với server/seo.js để Google đọc được ngay).

import { Icon } from '../../components/icon.tsx';
import { InsuranceTerms } from './insurance-terms.tsx';
import { RiceIcon } from '../../components/rice-icons.tsx';
import {
  ABOUT_PRODUCTS,
  INFO_PAGES,
  INFO_PAGE_ORDER,
  certImage,
  infoPath,
  viDate,
  mapDirectionsUrl,
  mapEmbedUrl,
} from '../../constants/info-content.js';
import { policyInline } from '../../constants/policy-content.js';
import { BRAND, HOTLINE_HREF } from '../../lib/brand.ts';
import { setSeo } from '../../lib/seo.ts';
import { useShipping } from '../../lib/shipping.ts';
import { money } from '../../lib/money.ts';
import { LoadingRow } from '../../components/loading-row.tsx';
import type { PageProps } from '../../types/index.ts';

type AnyPage = any;

// ------------------------------------------------------------------ khung chung
function InfoHero({ page, slug }: { page: AnyPage; slug: string }) {
  return (
    <header className={'ip-hero ip-hero-' + slug}>
      <img className="ip-hero-img" src={page.image} alt={page.imageAlt} width={1080} height={810} fetchPriority="high" />
      <div className="ip-hero-shade" />
      <div className="container ip-hero-inner">
        <nav className="ip-crumbs" aria-label="Breadcrumb">
          <a href="/">Trang chủ</a>
          <Icon name="chevron-right" size={13} />
          <span aria-current="page">{page.title}</span>
        </nav>
        <span className="ip-kicker">{page.kicker}</span>
        <h1>{page.title}</h1>
        <p className="ip-lead">{page.lead}</p>
        {slug === 've-chung-toi' ? (
          <div className="ab-hero-ctas">
            <a className="btn" href={HOTLINE_HREF}><Icon name="phone" size={16} /> Gọi {BRAND.hotline}</a>
            <a className="btn ab-btn-light" href="/yeu-cau-bao-gia"><Icon name="file-text" size={16} /> Yêu cầu báo giá</a>
            <a className="btn ab-btn-glass" href="/lien-he"><Icon name="mail" size={16} /> Liên hệ Việt Cam</a>
          </div>
        ) : null}
      </div>
    </header>
  );
}

function Related({ slug }: { slug: string }) {
  const icons: Record<string, string> = {
    've-chung-toi': 'ear',
    'chung-nhan': 'parcel',
    'chuong-trinh-bao-hiem': 'shield',
    'tro-giup': 'bowl',
    'van-chuyen': 'truck',
    'doi-tra': 'home',
    'bao-mat': 'jar',
    'thanh-toan': 'credit',
    've-gia': 'invest',
    'khieu-nai': 'bowl',
    'dieu-kien-cung-cap': 'combo',
    'quyen-nghia-vu': 'parcel',
    'dieu-khoan': 'sack',
    'lien-he': 'gift',
  };
  return (
    <section className="ip-related" aria-labelledby="ip-related-h">
      <h2 id="ip-related-h">Thông tin khác từ Việt Cam</h2>
      <div className="ip-related-grid">
        {INFO_PAGE_ORDER.filter((key: string) => key !== slug).map((key: string) => (
          <a key={key} href={infoPath(key)} className="ip-related-card">
            <RiceIcon name={icons[key]} size={36} />
            <span>{INFO_PAGES[key].nav}</span>
            <Icon name="arrow-right" size={15} />
          </a>
        ))}
      </div>
    </section>
  );
}

function HelpBand() {
  return (
    <section className="ip-help">
      <div>
        <h2>Cần hỗ trợ thêm?</h2>
        <p>Đội ngũ Việt Cam hỗ trợ trong giờ làm việc: {BRAND.workHours}.</p>
      </div>
      <div className="ip-help-actions">
        <a className="btn" href={HOTLINE_HREF}>
          <Icon name="phone" size={16} /> {BRAND.hotline}
        </a>
        <a className="btn btn-ghost" href={'mailto:' + BRAND.email}>
          <Icon name="mail" size={16} /> {BRAND.email}
        </a>
        <a className="btn btn-ghost" href="/lien-he">
          <Icon name="map-pin" size={16} /> Địa chỉ &amp; liên hệ
        </a>
      </div>
    </section>
  );
}

/** Dải kêu gọi liên hệ ngắn đặt giữa các khối nội dung. */
function ContactStrip({ title, text, actions }: { title: string; text: string; actions: { href: string; label: string; icon: string; primary?: boolean }[] }) {
  return (
    <div className="ab-cta">
      <div>
        <strong>{title}</strong>
        <span>{text}</span>
      </div>
      <div className="ab-cta-actions">
        {actions.map((a) => (
          <a key={a.href} className={'btn btn-sm' + (a.primary ? '' : ' btn-ghost')} href={a.href}>
            <Icon name={a.icon} size={15} /> {a.label}
          </a>
        ))}
      </div>
    </div>
  );
}

function Steps({ steps }: { steps: { title: string; text: string }[] }) {
  return (
    <ol className="ip-steps">
      {steps.map((step, i) => (
        <li key={step.title}>
          <span className="ip-step-no">{i + 1}</span>
          <h3>{step.title}</h3>
          <p>{step.text}</p>
        </li>
      ))}
    </ol>
  );
}

// ------------------------------------------------------------------ từng trang
function About({ page }: { page: AnyPage }) {
  const eco = page.ecosystem;
  const layers = page.layers;
  const partner = page.partner;
  const lines = page.productLines;
  const trace = page.trace;
  const program = page.program;
  return (
    <>
      <section className="ip-story">
        <div className="ip-story-text">
          <span className="ab-kicker">Việt Cam</span>
          <h2>{page.storyTitle}</h2>
          {page.story.map((p: string) => <p key={p}>{p}</p>)}
        </div>
        <div className="ip-story-bags" aria-hidden="true">
          {ABOUT_PRODUCTS.map((p: AnyPage, i: number) => (
            <img key={p.href} src={p.image} alt="" className={'bag bag-' + i} loading="lazy" width={300} height={300} />
          ))}
        </div>
      </section>

      <section id="he-sinh-thai" className="ab-eco">
        <h2 className="ip-h2">{eco.title}</h2>
        <p className="ab-sub">{eco.intro}</p>
        <ol className="ab-chain">
          {eco.steps.map((st: AnyPage, i: number) => (
            <li key={st.title}>
              <span className="ab-num">{i + 1}</span>
              <RiceIcon name={st.icon} size={46} />
              <h3>{st.title}</h3>
              <p>{st.text}</p>
            </li>
          ))}
        </ol>
        <p className="ab-goal"><Icon name="circle-check" size={18} /> {eco.goal}</p>
      </section>

      <section id="5-lop-bao-ve" className="ab-layers">
        <div className="ab-layers-head">
          <span className="ab-kicker light">Từ vùng trồng đến người tiêu dùng</span>
          <h2>5 lớp bảo vệ của Việt Cam</h2>
        </div>
        <ol className="ab-layer-list">
          {layers.items.map((it: AnyPage, i: number) => (
            <li key={it.title} className={'ab-layer l' + (i + 1)}>
              <span className="ab-layer-no">{String(i + 1).padStart(2, '0')}</span>
              <RiceIcon name={it.icon} size={44} />
              <div>
                <h3>{it.title}</h3>
                <p>{it.text}</p>
                {it.href ? <a className="ab-layer-link" href={it.href}>Xem chương trình đang áp dụng <Icon name="arrow-right" size={14} /></a> : null}
              </div>
            </li>
          ))}
        </ol>
        <p className="ab-layers-note"><Icon name="info" size={16} /> {layers.note}</p>
      </section>

      <section id="doi-tac-san-xuat" className="ab-partner">
        <div className="ab-partner-head">
          <span className="ab-badge">{partner.badge}</span>
          <h2 className="ip-h2">{partner.title}</h2>
          <p className="ab-sub">{partner.intro}</p>
        </div>
        <dl className="ab-facts">
          {partner.facts.map((x: AnyPage) => (
            <div key={x.label}>
              <dt>{x.label}</dt>
              <dd>{x.value}{x.href ? <> · <a href={x.href} {...(x.href.startsWith('http') ? { target: '_blank', rel: 'noopener' } : {})}>{x.cta}</a></> : null}</dd>
            </div>
          ))}
        </dl>
        <div className="ab-sides">
          {partner.sides.map((side: AnyPage, i: number) => (
            <div key={side.name} className={'ab-side' + (i === 0 ? ' vc' : '')}>
              <h3>{side.name}</h3>
              <ul>{side.items.map((t: string) => <li key={t}><Icon name="check" size={16} /> {t}</li>)}</ul>
            </div>
          ))}
        </div>
        <p className="ab-closing">{partner.closing}</p>
        <ContactStrip
          title="Cần gạo số lượng lớn hoặc muốn hợp tác phân phối?"
          text={'Nhà hàng, bếp ăn, cửa hàng, đại lý — Việt Cam hỗ trợ trong giờ làm việc: ' + BRAND.workHours + '.'}
          actions={[
            { href: '/yeu-cau-bao-gia', label: 'Yêu cầu báo giá', icon: 'file-text', primary: true },
            { href: '/dang-ky-dai-ly', label: 'Đăng ký đại lý', icon: 'store' },
            { href: HOTLINE_HREF, label: BRAND.hotline, icon: 'phone' },
          ]}
        />
      </section>

      <section id="san-pham">
        <h2 className="ip-h2">Sản phẩm gạo Việt Cam</h2>
        <p className="ab-sub">{lines.intro}</p>
        <div className="ip-products">
          {ABOUT_PRODUCTS.map((p: AnyPage) => (
            <a key={p.href} href={p.href} className="ip-product">
              <img src={p.image} alt={'Túi ' + p.name + ' Việt Cam ' + p.spec.toLowerCase()} loading="lazy" width={300} height={300} />
              <div>
                <h3>{p.name}</h3>
                <span className="ip-spec">{p.spec}</span>
                <p>{p.text}</p>
                <span className="ip-more">Xem sản phẩm <Icon name="arrow-right" size={14} /></span>
              </div>
            </a>
          ))}
        </div>
        <div className="ab-lines">
          <h3>Danh mục sản phẩm</h3>
          <ul>{lines.lines.map((t: string) => <li key={t}><RiceIcon name="sack" size={20} /> {t}</li>)}</ul>
          <p><b>{lines.packs}</b> {lines.note}</p>
        </div>
        <div className="ab-factory">
          <h3>{lines.factory.title}</h3>
          <p>{lines.factory.intro}</p>
          <div className="ab-table-wrap">
            <table>
              <thead><tr><th>Dòng gạo</th><th>Tỉ lệ tấm</th><th>Độ ẩm</th><th>Chiều dài hạt</th></tr></thead>
              <tbody>
                {lines.factory.rows.map((r: string[], i: number) => (
                  <tr key={i}>{r.map((c, j) => (j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j}>{c}</td>))}</tr>
                ))}
              </tbody>
            </table>
          </div>
          <small>Nguồn: <a href={lines.factory.source} target="_blank" rel="noopener">congthanhuthanh.com</a></small>
          <div className="ab-factory-cta">
            <span>Cần một dòng gạo trong bảng, quy cách 50kg hoặc quy cách riêng?</span>
            <a className="btn btn-sm" href="/yeu-cau-bao-gia"><Icon name="file-text" size={15} /> Gửi yêu cầu báo giá</a>
            <a className="btn btn-sm btn-ghost" href={HOTLINE_HREF}><Icon name="phone" size={15} /> Gọi tư vấn</a>
          </div>
        </div>
      </section>

      <section id="truy-xuat-nguon-goc" className="ab-trace">
        <div className="ab-trace-text">
          <h2 className="ip-h2">{trace.title} <span className="ab-status">{trace.status}</span></h2>
          <p className="ab-sub">{trace.intro}</p>
          <ul className="ab-fields">{trace.fields.map((t: string) => <li key={t}><Icon name="check" size={15} /> {t}</li>)}</ul>
        </div>
        <div className="ab-trace-art" aria-hidden="true"><Icon name="scan-qr-code" size={96} /></div>
      </section>

      <section className="ip-split">
        <a className="ip-promo ip-promo-red" href="/bao-hiem">
          <RiceIcon name="shield" size={56} />
          <div>
            <h2>{program.title}</h2>
            <p>{program.intro}</p>
            <ul className="ab-points">{program.points.map((t: string) => <li key={t}>{t}</li>)}</ul>
            <span className="ip-more">Xem chương trình đang áp dụng <Icon name="arrow-right" size={14} /></span>
          </div>
        </a>
        <a className="ip-promo" href="/affiliate">
          <RiceIcon name="invest" size={56} />
          <div>
            <h2>Chương trình KOC & Cộng tác viên</h2>
            <p>{page.koc}</p>
            <span className="ip-more">Tìm hiểu thêm <Icon name="arrow-right" size={14} /></span>
          </div>
        </a>
      </section>

      <section className="ab-vision">
        <div className="ab-vm">
          <div><span className="ab-kicker">Tầm nhìn</span><p>{page.vision}</p></div>
          <div><span className="ab-kicker">Sứ mệnh</span><p>{page.mission}</p></div>
        </div>
        <div className="ab-core">
          <span className="ab-kicker">Giá trị cốt lõi</span>
          <ul>{page.coreValues.map((t: string) => <li key={t}>{t}</li>)}</ul>
        </div>
      </section>

      <section>
        <h2 className="ip-h2">Vì sao chọn Việt Cam?</h2>
        <div className="ip-values">
          {page.values.map((v: AnyPage) => (
            <div key={v.title} className="ip-value">
              <RiceIcon name={v.icon} size={52} />
              <h3>{v.title}</h3>
              <p>{v.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="ab-message">
        <h2>{page.message.title}</h2>
        {page.message.lines.map((t: string) => <p key={t}>{t}</p>)}
        <div className="ab-message-ctas">
          <a className="btn ab-btn-light" href="/tim-kiem"><Icon name="shopping-bag" size={16} /> Mua gạo ngay</a>
          <a className="btn ab-btn-glass" href={HOTLINE_HREF}><Icon name="phone" size={16} /> {BRAND.hotline}</a>
          <a className="btn ab-btn-glass" href={'mailto:' + BRAND.email}><Icon name="mail" size={16} /> Gửi email</a>
        </div>
      </section>

      <section className="ip-company">
        <h2 className="ip-h2">Thông tin doanh nghiệp</h2>
        <dl>
          <div className="wide"><dt>Tên doanh nghiệp</dt><dd>{page.legalName}</dd></div>
          <div><dt>{BRAND.companyLabel}</dt><dd>{BRAND.companyAddress}</dd></div>
          <div><dt>Mã số thuế</dt><dd>{BRAND.taxId}</dd></div>
          <div><dt>{BRAND.officeLabel}</dt><dd>{BRAND.address}</dd></div>
          <div><dt>{BRAND.canThoLabel}</dt><dd>{BRAND.canThoAddress}</dd></div>
          <div><dt>Hotline</dt><dd><a href={HOTLINE_HREF}>{BRAND.hotline}</a> · {BRAND.workHours}</dd></div>
          <div><dt>Email</dt><dd><a href={'mailto:' + BRAND.email}>{BRAND.email}</a></dd></div>
          <div><dt>Giấy tờ</dt><dd><a href="/chung-nhan">Giấy chứng nhận đối tác &amp; kết quả kiểm nghiệm gạo →</a></dd></div>
        </dl>
      </section>
    </>
  );
}

function Faq({ page }: { page: AnyPage }) {
  const [query, setQuery] = React.useState('');
  const q = query.trim().toLowerCase();
  const groups = page.groups
    .map((g: AnyPage) => ({ ...g, items: g.items.filter((it: string[]) => !q || (it[0] + ' ' + it[1]).toLowerCase().includes(q)) }))
    .filter((g: AnyPage) => g.items.length);
  return (
    <div className="ip-faq-layout">
      <div>
        <label className="ip-faq-search">
          <Icon name="search" size={17} />
          <input value={query} onChange={(e: any) => setQuery(e.target.value)} placeholder="Tìm câu hỏi: giao hàng, hoá đơn, bảo quản…" aria-label="Tìm câu hỏi" />
        </label>
        {groups.map((g: AnyPage) => (
          <section key={g.name} className="ip-faq-group">
            <h2>{g.name}</h2>
            {g.items.map((it: string[], i: number) => (
              <details key={it[0]} className="ip-faq" open={!!q || undefined}>
                <summary>
                  <span>{it[0]}</span>
                  <Icon name="chevron-down" size={18} />
                </summary>
                <p>{it[1]}</p>
              </details>
            ))}
          </section>
        ))}
        {!groups.length ? <p className="muted">Không có câu hỏi phù hợp. Gọi hotline {BRAND.hotline} để được hỗ trợ.</p> : null}
      </div>
      <aside className="ip-faq-aside">
        <RiceIcon name="bowl" size={64} />
        <h2>Vẫn cần hỗ trợ?</h2>
        <p>Gọi cho chúng tôi trong giờ làm việc ({BRAND.workHours}).</p>
        <a className="btn" href={HOTLINE_HREF}><Icon name="phone" size={16} /> {BRAND.hotline}</a>
        <a className="ip-more" href="/don-hang">Tra cứu đơn hàng <Icon name="arrow-right" size={14} /></a>
      </aside>
    </div>
  );
}

function Shipping({ page }: { page: AnyPage }) {
  // Bảng phí theo cấu hình Admin → Vận chuyển → Phí giao hàng.
  const info = useShipping();
  const rates = info.options.map((o) => ({
    name: o.label, price: money(o.fee), time: o.desc, highlight: o.key === 'standard',
    note: o.freeFrom ? 'Miễn phí cho đơn từ ' + money(o.freeFrom) : '',
  }));
  return (
    <>
      <section className="ip-rates">
        {!info.loaded ? <LoadingRow text="Đang tải phí giao hàng…" /> : null}
        {rates.map((r: AnyPage) => (
          <div key={r.name} className={'ip-rate' + (r.highlight ? ' on' : '')}>
            <RiceIcon name="truck" size={56} />
            <h2>{r.name}</h2>
            <strong>{r.price}</strong>
            <span className="ip-rate-time"><Icon name="clock" size={14} /> {r.time}</span>
            <p>{r.note}</p>
          </div>
        ))}
      </section>
      <section>
        <h2 className="ip-h2">Hành trình đơn hàng</h2>
        <ol className="ip-timeline">
          {page.timeline.map((t: string, i: number) => (
            <li key={t}><span>{i + 1}</span>{t}</li>
          ))}
        </ol>
      </section>
      <section className="ip-cards-3">
        {page.sections.map((s: AnyPage) => (
          <div key={s.h} className="ip-card">
            <h2>{s.h}</h2>
            <p>{s.p}</p>
          </div>
        ))}
      </section>
    </>
  );
}

function Returns({ page }: { page: AnyPage }) {
  return (
    <>
      <section className="ip-stats">
        {page.stats.map((s: AnyPage) => (
          <div key={s.value + s.label} className="ip-stat">
            <strong>{s.value}</strong>
            <span>{s.label}</span>
          </div>
        ))}
      </section>
      <section className="ip-card ip-conditions">
        <RiceIcon name="home" size={60} />
        <div>
          <h2>Trường hợp được đổi trả</h2>
          <ul>{page.conditions.map((c: string) => <li key={c}><Icon name="check" size={15} /> {c}</li>)}</ul>
          <p className="muted">{page.conditionsNote}</p>
        </div>
      </section>
      <section>
        <h2 className="ip-h2">Quy trình đổi trả</h2>
        <Steps steps={page.steps} />
      </section>
    </>
  );
}

function PolicyText({ text }: { text: string }) {
  return (
    <>
      {policyInline(text).map((part: AnyPage, i: number) => {
        const body = part.href ? <a href={part.href}>{part.text}</a> : part.text;
        return part.bold ? <strong key={i}>{body}</strong> : <React.Fragment key={i}>{body}</React.Fragment>;
      })}
    </>
  );
}

function PolicyBlock({ block }: { block: AnyPage }) {
  if (typeof block === 'string') return <p><PolicyText text={block} /></p>;
  if (block.h3) return <h3>{block.h3}</h3>;
  if (block.ul) return <ul>{block.ul.map((t: string) => <li key={t}><PolicyText text={t} /></li>)}</ul>;
  return (
    <div className="ip-doc-table">
      <table>
        <thead><tr>{block.table.head.map((t: string) => <th key={t} scope="col">{t}</th>)}</tr></thead>
        <tbody>
          {block.table.rows.map((row: string[]) => (
            <tr key={row[0]}>{row.map((t, i) => <td key={i} data-label={block.table.head[i]}>{t}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Văn bản chính sách dài (nội dung ở policy-content.js): mục lục bên trái, các mục bên phải. */
function PolicyDoc({ sections }: { sections: AnyPage[] }) {
  return (
    <div className="ip-doc">
      <nav className="ip-toc" aria-label="Mục lục">
        <b>Mục lục</b>
        {sections.map((s, i) => <a key={s.h} href={'#muc-' + (i + 1)}>{s.h}</a>)}
      </nav>
      <div className="ip-card ip-doc-body ip-policy">
        {sections.map((s, i) => (
          <section key={s.h} id={'muc-' + (i + 1)}>
            <h2>{s.h}</h2>
            {s.blocks.map((b: AnyPage, j: number) => <PolicyBlock key={j} block={b} />)}
          </section>
        ))}
      </div>
    </div>
  );
}

function Policy({ page }: { page: AnyPage }) {
  return <PolicyDoc sections={page.sections} />;
}

function Privacy({ page }: { page: AnyPage }) {
  return (
    <>
      <section className="ip-privacy">
        {page.sections.map((s: AnyPage) => (
          <article key={s.h} className="ip-card ip-privacy-card">
            <span className="ip-privacy-ico"><Icon name={s.icon} size={20} /></span>
            <div>
              <h2>{s.h}</h2>
              <p>{s.p}</p>
            </div>
          </article>
        ))}
      </section>
      <PolicyDoc sections={page.details} />
    </>
  );
}

function Terms({ page }: { page: AnyPage }) {
  return (
    <div className="ip-doc">
      <nav className="ip-toc" aria-label="Mục lục">
        <b>Mục lục</b>
        {page.sections.map((s: AnyPage, i: number) => (
          <a key={s.h} href={'#dieu-' + (i + 1)}>{i + 1}. {s.h}</a>
        ))}
      </nav>
      <div className="ip-card ip-doc-body">
        {page.sections.map((s: AnyPage, i: number) => (
          <section key={s.h} id={'dieu-' + (i + 1)}>
            <h2>Điều {i + 1}. {s.h}</h2>
            <p>{s.p}</p>
          </section>
        ))}
      </div>
    </div>
  );
}

function Contact({ page }: { page: AnyPage }) {
  return (
    <>
      <section className="ip-channels">
        {page.channels.map((c: AnyPage) => (
          <a key={c.label} href={c.href} className="ip-channel">
            <span className="ip-channel-ico"><Icon name={c.icon} size={22} /></span>
            <span>
              <small>{c.label}</small>
              <strong>{c.value}</strong>
              <em>{c.note}</em>
            </span>
          </a>
        ))}
      </section>
      <section className="ip-places">
        {page.places.map((p: AnyPage) => (
          <article key={p.label} className="ip-place">
            <iframe
              title={'Bản đồ ' + p.label + ' Việt Cam'}
              src={mapEmbedUrl(p.mapQuery)}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
            <div className="ip-place-body">
              <h2><Icon name="map-pin" size={18} /> {p.label}</h2>
              <p>{p.address}</p>
              {p.extra ? <p className="muted">{p.extra}</p> : null}
              <a className="btn btn-ghost btn-sm" href={mapDirectionsUrl(p.mapQuery)} target="_blank" rel="noopener noreferrer">
                <Icon name="navigation" size={15} /> Chỉ đường
              </a>
            </div>
          </article>
        ))}
      </section>
    </>
  );
}

// ------------------------------------------------------------------ Giấy chứng nhận & đối tác
type CertDoc = { id: string; kind: string; title: string; issuer: string; date: string; summary: string; link?: { href: string; label: string }; pages: string[] };

/** Xem giấy tờ toàn màn hình: lật trang bằng nút/phím ←→, đóng bằng Esc hoặc bấm nền. */
function DocViewer({ doc, onClose }: { doc: CertDoc; onClose: () => void }) {
  const [index, setIndex] = React.useState(0);
  const total = doc.pages.length;
  const closeRef = React.useRef<HTMLButtonElement | null>(null);
  React.useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      else if (event.key === 'ArrowRight') setIndex((i) => Math.min(total - 1, i + 1));
      else if (event.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prevFocus?.focus?.();
    };
  }, []);
  const page = doc.pages[index];
  return (
    <div className="cert-viewer" role="dialog" aria-modal="true" aria-label={doc.title} onClick={(event: any) => event.target === event.currentTarget && onClose()}>
      <div className="cert-viewer-bar">
        <div className="cert-viewer-title">
          <small>{doc.kind}</small>
          <b>{doc.title}</b>
        </div>
        {total > 1 ? <span className="cert-viewer-count">{'Trang ' + (index + 1) + '/' + total}</span> : null}
        <a className="cert-viewer-btn" href={certImage(page)} target="_blank" rel="noopener" aria-label="Mở ảnh gốc">
          <Icon name="external-link" size={18} />
        </a>
        <button ref={closeRef} type="button" className="cert-viewer-btn" aria-label="Đóng" onClick={onClose}>
          <Icon name="x" size={20} />
        </button>
      </div>
      <div className="cert-viewer-stage" onClick={(event: any) => event.target === event.currentTarget && onClose()}>
        {total > 1 ? (
          <button type="button" className="cert-viewer-nav prev" aria-label="Trang trước" disabled={index === 0} onClick={() => setIndex(index - 1)}>
            <Icon name="chevron-left" size={26} />
          </button>
        ) : null}
        <img key={page} src={certImage(page)} alt={doc.title + ' — trang ' + (index + 1)} width={1100} height={1556} />
        {total > 1 ? (
          <button type="button" className="cert-viewer-nav next" aria-label="Trang sau" disabled={index === total - 1} onClick={() => setIndex(index + 1)}>
            <Icon name="chevron-right" size={26} />
          </button>
        ) : null}
      </div>
      {total > 1 ? (
        <div className="cert-viewer-thumbs">
          {doc.pages.map((p, i) => (
            <button key={p} type="button" className={i === index ? 'on' : ''} aria-label={'Trang ' + (i + 1)} onClick={() => setIndex(i)}>
              <img src={certImage(p, true)} alt="" width={60} height={85} />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function CertCard({ doc, onOpen }: { doc: CertDoc; onOpen: (doc: CertDoc) => void }) {
  return (
    <article className="cert-card" id={doc.id}>
      <button type="button" className="cert-thumb" onClick={() => onOpen(doc)} aria-label={'Xem ' + doc.kind.toLowerCase() + ': ' + doc.title}>
        <img src={certImage(doc.pages[0], true)} alt={doc.kind + ' — ' + doc.title} loading="lazy" width={360} height={509} />
        {doc.pages.length > 1 ? <span className="cert-pages">{doc.pages.length + ' trang'}</span> : null}
        <span className="cert-zoom"><Icon name="zoom-in" size={18} /> Xem giấy tờ</span>
      </button>
      <div className="cert-info">
        <span className="cert-kind">{doc.kind}</span>
        <h3>{doc.title}</h3>
        <p className="cert-issuer">{doc.issuer}</p>
        <p className="cert-date"><Icon name="calendar" size={13} /> <time dateTime={doc.date}>{viDate(doc.date)}</time></p>
        <p className="cert-summary">{doc.summary}</p>
        <div className="cert-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => onOpen(doc)}>
            <Icon name="file-text" size={15} /> Xem giấy tờ
          </button>
          {doc.link ? (
            <a className="cert-link" href={doc.link.href}>
              {doc.link.label} <Icon name="arrow-right" size={14} />
            </a>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function Certificates({ page }: { page: AnyPage }) {
  const [open, setOpen] = React.useState<CertDoc | null>(null);
  const counts = page.groups.map((g: AnyPage) => g.docs.length);
  return (
    <>
      <section className="cert-intro">
        <div>
          <h2>Thông tin pháp lý</h2>
          <p>
            {page.company} — mã số thuế {BRAND.taxId}. {BRAND.companyLabel}: {BRAND.companyAddress}.
          </p>
        </div>
        <nav className="cert-toc" aria-label="Mục lục giấy tờ">
          {page.groups.map((g: AnyPage, i: number) => (
            <a key={g.id} href={'#' + g.id}>
              <b>{counts[i]}</b>
              <span>{g.title}</span>
            </a>
          ))}
        </nav>
      </section>
      {page.groups.map((g: AnyPage) => (
        <section key={g.id} id={g.id} className="cert-group" aria-labelledby={g.id + '-h'}>
          <h2 id={g.id + '-h'}>{g.title}</h2>
          <p className="cert-lead">{g.intro}</p>
          <div className={'cert-grid' + (g.docs.length === 1 ? ' one' : '')}>
            {g.docs.map((doc: CertDoc) => (
              <CertCard key={doc.id} doc={doc} onOpen={setOpen} />
            ))}
          </div>
        </section>
      ))}
      {open ? <DocViewer doc={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

const LAYOUTS: Record<string, (props: { page: AnyPage }) => any> = {
  've-chung-toi': About,
  'chuong-trinh-bao-hiem': InsuranceTerms,
  'tro-giup': Faq,
  'van-chuyen': Shipping,
  'doi-tra': Returns,
  'bao-mat': Privacy,
  'thanh-toan': Policy,
  've-gia': Policy,
  'khieu-nai': Policy,
  'dieu-kien-cung-cap': Policy,
  'quyen-nghia-vu': Policy,
  'dieu-khoan': Terms,
  'lien-he': Contact,
  'chung-nhan': Certificates,
};

export default function InfoPage({ params }: PageProps) {
  const slug = INFO_PAGES[params.slug || ''] ? (params.slug as string) : 've-chung-toi';
  const page = INFO_PAGES[slug];
  const Layout = LAYOUTS[slug];

  React.useEffect(() => {
    setSeo({ title: page.seoTitle, description: page.description, image: page.image, path: infoPath(slug) });
  }, [slug]);

  // Link có #mục (vd. /gioi-thieu#5-lop-bao-ve, /chung-nhan#kiem-nghiem): cuộn tới mục sau khi trang dựng xong.
  React.useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id || id.startsWith('/')) return;
    const t = window.setTimeout(() => {
      const el = document.getElementById(id);
      if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 90, behavior: 'smooth' });
    }, 80);
    return () => window.clearTimeout(t);
  }, [slug]);

  return (
    <div className="ip">
      <InfoHero page={page} slug={slug} />
      <div className="container ip-body">
        <Layout page={page} />
        {slug !== 'lien-he' ? <HelpBand /> : null}
        <Related slug={slug} />
      </div>
    </div>
  );
}
