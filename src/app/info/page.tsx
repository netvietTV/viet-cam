// Trang thông tin (/trang/:slug) — mỗi trang một bố cục riêng, dùng chung khung đầu trang có ảnh
// và khối "Trang liên quan" cuối trang (thay cho thanh menu dọc cũ).
// Nội dung: src/constants/info-content.js (dùng chung với server/seo.js để Google đọc được ngay).

import { Icon } from '../../components/icon.tsx';
import { RiceIcon } from '../../components/rice-icons.tsx';
import {
  ABOUT_PRODUCTS,
  INFO_PAGES,
  INFO_PAGE_ORDER,
  mapDirectionsUrl,
  mapEmbedUrl,
} from '../../constants/info-content.js';
import { BRAND, HOTLINE_HREF } from '../../lib/brand.ts';
import { setSeo } from '../../lib/seo.ts';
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
      </div>
    </header>
  );
}

function Related({ slug }: { slug: string }) {
  const icons: Record<string, string> = {
    've-chung-toi': 'ear',
    'chuong-trinh-bao-hiem': 'shield',
    'tro-giup': 'bowl',
    'van-chuyen': 'truck',
    'doi-tra': 'home',
    'bao-mat': 'jar',
    'dieu-khoan': 'sack',
    'lien-he': 'gift',
  };
  return (
    <section className="ip-related" aria-labelledby="ip-related-h">
      <h2 id="ip-related-h">Thông tin khác từ Việt Cam</h2>
      <div className="ip-related-grid">
        {INFO_PAGE_ORDER.filter((key: string) => key !== slug).map((key: string) => (
          <a key={key} href={'/trang/' + key} className="ip-related-card">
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
      </div>
    </section>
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
  return (
    <>
      <section className="ip-story">
        <div className="ip-story-text">
          <h2>Hạt Ngọc Gia Đình Việt</h2>
          {page.story.map((p: string) => <p key={p}>{p}</p>)}
        </div>
        <div className="ip-story-bags" aria-hidden="true">
          {ABOUT_PRODUCTS.map((p: AnyPage, i: number) => (
            <img key={p.href} src={p.image} alt="" className={'bag bag-' + i} loading="lazy" width={300} height={300} />
          ))}
        </div>
      </section>

      <section>
        <h2 className="ip-h2">Gạo của chúng tôi</h2>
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

      <section className="ip-split">
        <a className="ip-promo ip-promo-red" href="/bao-hiem">
          <RiceIcon name="shield" size={56} />
          <div>
            <h2>Mua gạo – nhận quyền lợi bảo hiểm</h2>
            <p>Túi 2kg hoặc 5kg · hiệu lực 01 tháng · MIC 50 triệu hoặc Bảo Minh 80 triệu.</p>
            <span className="ip-more">Xem chương trình <Icon name="arrow-right" size={14} /></span>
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

      <section className="ip-company">
        <h2 className="ip-h2">Thông tin doanh nghiệp</h2>
        <dl>
          <div><dt>{BRAND.companyLabel}</dt><dd>{BRAND.companyAddress}</dd></div>
          <div><dt>Mã số thuế</dt><dd>{BRAND.taxId}</dd></div>
          <div><dt>{BRAND.officeLabel}</dt><dd>{BRAND.address}</dd></div>
          <div><dt>Hotline</dt><dd><a href={HOTLINE_HREF}>{BRAND.hotline}</a> · {BRAND.workHours}</dd></div>
          <div><dt>Email</dt><dd><a href={'mailto:' + BRAND.email}>{BRAND.email}</a></dd></div>
        </dl>
      </section>
    </>
  );
}

function Insurance({ page }: { page: AnyPage }) {
  return (
    <>
      <section className="ip-plans-wrap">
        <p className="ip-plan-note">{page.planNote}</p>
        <div className="ip-plans">
          {page.plans.map((plan: AnyPage, i: number) => (
            <React.Fragment key={plan.name}>
              {i > 0 ? <span className="ip-or">hoặc</span> : null}
              <div className="ip-plan">
                <RiceIcon name="shield" size={48} />
                <span className="ip-plan-name">{plan.name}</span>
                <strong>{plan.amount}</strong>
                <small>{plan.note}</small>
              </div>
            </React.Fragment>
          ))}
        </div>
        <div className="ip-center">
          <a className="btn" href="/bao-hiem"><Icon name="scan-qr-code" size={16} /> Xem poster & mã QR chương trình</a>
        </div>
      </section>
      <section>
        <h2 className="ip-h2">Cách nhận quyền lợi</h2>
        <Steps steps={page.steps} />
      </section>
      <section className="ip-cards-2">
        {page.sections.map((s: AnyPage) => (
          <div key={s.h} className="ip-card">
            <h2>{s.h}</h2>
            <p>{s.p}</p>
          </div>
        ))}
      </section>
      <section className="ip-card ip-notes">
        <h2>Lưu ý</h2>
        <ul>{page.notes.map((n: string) => <li key={n}><Icon name="check" size={15} /> {n}</li>)}</ul>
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
  return (
    <>
      <section className="ip-rates">
        {page.rates.map((r: AnyPage) => (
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

function Privacy({ page }: { page: AnyPage }) {
  return (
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

const LAYOUTS: Record<string, (props: { page: AnyPage }) => any> = {
  've-chung-toi': About,
  'chuong-trinh-bao-hiem': Insurance,
  'tro-giup': Faq,
  'van-chuyen': Shipping,
  'doi-tra': Returns,
  'bao-mat': Privacy,
  'dieu-khoan': Terms,
  'lien-he': Contact,
};

export default function InfoPage({ params }: PageProps) {
  const slug = INFO_PAGES[params.slug || ''] ? (params.slug as string) : 've-chung-toi';
  const page = INFO_PAGES[slug];
  const Layout = LAYOUTS[slug];

  React.useEffect(() => {
    setSeo({ title: page.seoTitle, description: page.description, image: page.image, path: '/trang/' + slug });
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
