// Phần dùng chung của website đầu tư. Giao diện theo web gạo: dùng lại các lớp của styles/main.css và styles/pages.css.
// Gồm: đầu trang, chân trang, banner trang con, danh sách dự án, tin tức.
import { Icon } from '../components/icon.tsx';
import { BrandLockup } from '../components/brand-logo.tsx';
import { BRAND } from '../lib/brand.ts';
import { navigate } from '../lib/router.ts';
import { CATEGORY_LABELS, PHASE_LABELS, type InvestDoc, type InvestNews, type InvestProject, type InvestSettings, type InvestSite } from '../services/invest.ts';
import { FIELDS, MENU, STEPS } from './content.ts';

/** '' trên vietcam360.vn, '/dau-tu' ở localhost và bản preview (khớp server/invest-page.js). */
export const BASE = /^(www\.)?vietcam360\.vn$/.test(location.hostname) ? '' : '/dau-tu';
export const SHOP = 'https://www.vtvvietcam.vn';
export const to = (path: string) => (path === '/' ? BASE || '/' : BASE + path);
export const dmy = (iso: string) => iso.split('-').reverse().join('/');

export type OnDoc = (doc: InvestDoc) => void;
export interface PageProps { site: InvestSite; onDoc: OnDoc }

export const contactOf = (settings: InvestSettings) => {
  const phone = settings.phone || BRAND.hotline;
  return { phone, tel: 'tel:' + phone.replace(/[^\d+]/g, ''), email: settings.email || BRAND.email, hours: settings.workHours || BRAND.workHours };
};

function Search() {
  const [term, setTerm] = React.useState('');
  return (
    <div className="search-wrap">
      <form className="search-form" role="search" autoComplete="off" onSubmit={(e: any) => { e.preventDefault(); if (term.trim()) navigate(to('/tim-kiem') + '?q=' + encodeURIComponent(term.trim())); }}>
        <input type="search" placeholder="Tìm dự án, đối tác, giấy tờ, tin tức" aria-label="Tìm trên website" value={term} maxLength={80} onChange={(e: any) => setTerm(e.target.value)} />
        <button type="submit" aria-label="Tìm kiếm"><Icon name="search" size={19} /></button>
      </form>
      <div className="search-hints">{FIELDS.map((f) => <a key={f.slug} href={to('/linh-vuc/' + f.slug)}>{f.title}</a>)}</div>
    </div>
  );
}

export function Header({ path, settings }: { path: string; settings: InvestSettings }) {
  const c = contactOf(settings);
  const nav = React.useRef<any>(null);
  // Điện thoại: menu vuốt ngang, kéo mục đang xem vào giữa.
  React.useEffect(() => {
    const on = nav.current?.querySelector('.active');
    const box = on?.closest('.catnav-scroll');
    if (box) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }, [path]);
  const item = ([href, label, icon]: (typeof MENU)[number]) => {
    const active = href === '/' ? path === '/' : path === href || path.startsWith(href + '/');
    return <a key={href} href={to(href)} className={active ? 'active' : undefined} aria-current={active ? 'page' : undefined}>{icon ? <Icon name={icon} size={15} /> : null}{label}</a>;
  };
  return (
    <>
      <div className="topbar"><div className="container">
        <div className="topbar-left">
          <a className="topbar-hot" href={c.tel}><Icon name="phone-call" size={13} /><span>Hotline {c.phone}</span></a>
          <a className="topbar-help" href={'mailto:' + c.email}><Icon name="mail" size={13} /><span>{c.email}</span></a>
        </div>
        <ul className="topbar-links"><li className="tb-md">{c.hours}</li><li><a href={SHOP}>Mua gạo Việt Cam</a></li></ul>
      </div></div>
      <header className="site-header"><div className="header-inner">
        <a className="brand" href={to('/')} aria-label="Việt Cam Đầu Tư, trang chủ"><BrandLockup size={30} /><span className="iv-badge">Đầu tư</span></a>
        <Search />
        <div className="header-actions"><a className="btn btn-gold" href={to('/lien-he')}><Icon name="message-circle" size={17} /> <span>Liên hệ<span className="iv-wide"> đầu tư</span></span></a></div>
      </div></header>
      <nav className="catnav" aria-label="Menu chính" ref={nav}><div className="catnav-inner">
        <div className="catnav-main"><div className="catnav-scroll">{MENU.map(item)}</div></div>
      </div></nav>
    </>
  );
}

const FOOT: [string, [string, string][]][] = [
  ['Đầu tư', [['/du-an', 'Dự án'], ['/hop-tac', 'Quy trình hợp tác'], ['/hop-tac', 'Câu hỏi thường gặp'], ['/lien-he', 'Liên hệ đầu tư']]],
  ['Lĩnh vực', FIELDS.map((f) => ['/linh-vuc/' + f.slug, f.title] as [string, string])],
  ['Về Việt Cam', [['/gioi-thieu', 'Giới thiệu'], ['/doi-tac', 'Đối tác'], ['/giay-to', 'Giấy tờ pháp lý'], ['/tin-tuc', 'Tin tức']]],
];

export function Footer({ settings }: { settings: InvestSettings }) {
  const c = contactOf(settings);
  const promises: [string, string, string, string][] = [
    ['file-check', 'Giấy tờ công khai', 'Xem được bản scan', to('/giay-to')], ['handshake', 'Đối tác có xác nhận', 'Kèm giấy chứng nhận', to('/doi-tac')],
    ['file-signature', 'Ký hợp đồng trực tiếp', 'Không nhận tiền qua website', to('/hop-tac')], ['phone', c.phone, c.hours, c.tel],
  ];
  return (
    <footer className="site-footer">
      <div className="footer-promises"><div className="container footer-promises-grid">
        {promises.map(([icon, title, text, href]) => <a className="fp-item" href={href} key={title}><span className="fp-ico"><Icon name={icon} size={20} /></span><span className="fp-text"><b>{title}</b><small>{text}</small></span></a>)}
      </div></div>
      <div className="container"><div className="footer-main iv-footer">
        <div className="footer-brand">
          <BrandLockup size={40} />
          <p className="footer-company">{BRAND.companyName}</p>
          <ul className="footer-contact">
            <li><Icon name="building-2" size={15} /><span><b>{BRAND.companyLabel}</b>{BRAND.companyAddress}</span></li>
            <li><Icon name="map-pin" size={15} /><span><b>{BRAND.officeLabel}</b>{BRAND.address}</span></li>
            <li><Icon name="receipt" size={15} /><span><b>Mã số thuế</b>{BRAND.taxId}</span></li>
          </ul>
        </div>
        {FOOT.map(([title, links]) => <nav className="footer-col" key={title} aria-label={title}><h4>{title}</h4><ul>{links.map(([href, label]) => <li key={label}><a href={to(href)}>{label}</a></li>)}</ul></nav>)}
        <div className="footer-col footer-pay-col">
          <h4>Liên hệ</h4>
          <a className="footer-hotline" href={c.tel}><small>Hotline đầu tư</small><b>{c.phone}</b></a>
          <a href={'mailto:' + c.email}>{c.email}</a>
          <a href={SHOP}>Mua gạo Việt Cam</a>
        </div>
      </div>
      <p className="iv-note">Website chỉ giới thiệu dự án, không phải lời chào bán chứng khoán hay cam kết lợi nhuận. Việt Cam không nhận tiền đầu tư qua website này. Ảnh thành phố, cảng, kho và công trường là ảnh minh hoạ, không phải ảnh dự án của Việt Cam.</p></div>
      <div className="footer-bottom"><div className="container footer-bottom-inner"><span>© {new Date().getFullYear()} {BRAND.name}. {BRAND.slogan}.</span><span className="footer-legal"><a href={SHOP + '/dieu-khoan-su-dung'}>Điều khoản sử dụng</a><a href={SHOP + '/chinh-sach-bao-mat'}>Chính sách bảo mật</a></span></div></div>
    </footer>
  );
}

/** Banner đầu trang con, cùng kiểu banner trang thông tin của web gạo. */
export function PageHead({ title, photo, crumbs = [], children }: { title: string; photo: string; crumbs?: [string, string][]; children?: any }) {
  return (
    <div className="ip-hero iv-page-head">
      <img className="ip-hero-img" src={photo} alt="" />
      <div className="ip-hero-shade" />
      <div className="container">
        <nav aria-label="Đường dẫn"><a href={to('/')}>Trang chủ</a>{crumbs.map(([href, label]) => <a key={href} href={to(href)}>{label}</a>)}<span aria-current="page">{title}</span></nav>
        <h1>{title}</h1>
        {children ? <p>{children}</p> : null}
      </div>
    </div>
  );
}

/** Tiêu đề khối: gạch ba màu + chữ nhỏ + tiêu đề, link xem thêm bên phải. */
export function Head({ kicker, title, more }: { kicker: string; title: string; more?: [string, string] }) {
  return (
    <div className="section-head hm-head">
      <div><span className="hm-kicker">{kicker}</span><h2>{title}</h2></div>
      {more ? <a className="link" href={to(more[0])}>{more[1]} <Icon name="chevron-right" size={14} /></a> : null}
    </div>
  );
}

export const More = ({ href, children }: { href: string; children: any }) => <a className="iv-more" href={to(href)}>{children} <Icon name="arrow-right" size={17} /></a>;

/** Dải đỏ cuối trang, cùng kiểu dải KOC của web gạo: lời mời + 4 bước hợp tác. */
export function Cta({ title = 'Cùng Việt Cam đầu tư dài hạn', text = 'Để lại thông tin, người phụ trách sẽ gọi lại và giải thích từng dự án.' }: { title?: string; text?: string }) {
  return (
    <section className="container section"><div className="aff-band iv-band"><div className="inner">
      <div><h2>{title}</h2><p>{text}</p>
        <div className="hero-cta"><a className="btn btn-gold btn-lg" href={to('/lien-he')}>Liên hệ đầu tư</a><a className="btn btn-ghost btn-lg" href={to('/hop-tac')}>Quy trình hợp tác</a></div></div>
      <ol className="aff-steps">{STEPS.map(([step], i) => <li className="aff-step" key={step}><b>{i + 1}</b><span>{step}</span></li>)}</ol>
    </div></div></section>
  );
}

export function Status({ project }: { project: InvestProject }) {
  return (
    <p className="iv-status">
      <span className={'iv-tag ' + project.phase}>{PHASE_LABELS[project.phase]}</span>
      {project.calling ? <span className="iv-tag calling">Đang mời hợp tác</span> : null}
      <span>{CATEGORY_LABELS[project.category]}</span>
    </p>
  );
}

export function ProgressLine({ value }: { value: number }) {
  return (
    <div className="iv-progress">
      <span>Tiến độ</span>
      <div role="progressbar" aria-label="Tiến độ dự án" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}><i style={{ width: value + '%' }} /></div>
      <b>{value}%</b>
    </div>
  );
}

/** Một dự án: hàng lớn. Từ hai dự án: lưới thẻ. */
export function ProjectList({ projects }: { projects: InvestProject[] }) {
  if (!projects.length) return <p className="iv-empty">Thông tin dự án đang được cập nhật. <a href={to('/lien-he')}>Để lại liên hệ</a> để nhận tin khi có dự án mới.</p>;
  return (
    <div className={'iv-cards' + (projects.length === 1 ? ' single' : '')}>
      {projects.map((p) => {
        const href = to('/du-an/' + p.slug);
        return (
          <article className="card" key={p.id}>
            {p.cover ? <a className="iv-shot" href={href} tabIndex={-1} aria-hidden="true"><img src={p.cover} alt="" loading="lazy" /></a> : null}
            <div>
              <Status project={p} />
              <h3><a href={href}>{p.title}</a></h3>
              {p.location ? <p className="iv-loc"><Icon name="map-pin" size={16} />{p.location}</p> : null}
              <p>{p.summary}</p>
              {projects.length === 1 && p.facts.length ? <dl>{p.facts.slice(0, 3).map((f, i) => <div key={i}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl> : null}
              {p.progress !== null ? <ProgressLine value={p.progress} /> : null}
              <a className="iv-more" href={href} aria-label={'Xem chi tiết ' + p.title}>Xem chi tiết <Icon name="arrow-right" size={17} /></a>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function NewsList({ news }: { news: InvestNews[] }) {
  if (!news.length) return <p className="iv-empty">Chưa có bài viết nào.</p>;
  return (
    <div className="iv-cards">
      {news.map((n) => {
        const href = to('/tin-tuc/' + n.slug);
        return (
          <article className="card" key={n.id}>
            {n.cover ? <a className="iv-shot" href={href} tabIndex={-1} aria-hidden="true"><img src={n.cover} alt="" loading="lazy" /></a> : null}
            <div><time dateTime={n.postedOn}>{dmy(n.postedOn)}</time><h3><a href={href}>{n.title}</a></h3><p>{n.summary}</p></div>
          </article>
        );
      })}
    </div>
  );
}

/** Nội dung nhập ở admin: "## " là tiêu đề, "- " là gạch đầu dòng, còn lại là đoạn văn. */
export function RichText({ text }: { text: string }) {
  const blocks: any[] = [];
  let items: string[] = [];
  const flush = () => { if (items.length) blocks.push(<ul key={blocks.length}>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>); items = []; };
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (line.startsWith('- ')) { items.push(line.slice(2)); continue; }
    flush();
    blocks.push(line.startsWith('## ') ? <h2 key={blocks.length}>{line.slice(3)}</h2> : <p key={blocks.length}>{line}</p>);
  }
  flush();
  return <div className="iv-rich">{blocks}</div>;
}
