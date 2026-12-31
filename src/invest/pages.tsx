// Các trang của website đầu tư. Đường dẫn khai báo ở app.tsx, nội dung cố định ở content.ts.
import { Icon } from '../components/icon.tsx';
import { BRAND, ZALO_HREF } from '../lib/brand.ts';
import type { InvestNews, InvestProject } from '../services/invest.ts';
import { useRoute } from '../lib/router.ts';
import { CHAIN, FACTS, FAQ, FIELDS, MISSION, PHASE_TEXT, PHOTOS, REASONS, RICE, ROLES, SLIDES, STEPS, STORY, TIMELINE, VALUES, VISION, type Field } from './content.ts';
import { DocCard, DocList } from './docs.tsx';
import { InquiryForm } from './inquiry-form.tsx';
import { Cta, Head, More, NewsList, PageHead, ProgressLine, ProjectList, RichText, SHOP, Status, contactOf, dmy, to, type PageProps } from './parts.tsx';

function FieldCards() {
  return (
    <div className="iv-cards">
      {FIELDS.map((f) => <article className="card" key={f.slug}><a className="iv-shot" href={to('/linh-vuc/' + f.slug)} tabIndex={-1} aria-hidden="true"><img src={f.photo} alt="" loading="lazy" /></a><div><h3><a href={to('/linh-vuc/' + f.slug)}>{f.title}</a></h3><p>{f.short}</p><More href={'/linh-vuc/' + f.slug}>Tìm hiểu</More></div></article>)}
    </div>
  );
}

/** Khung ảnh lớn: ảnh đầu lấy theo admin, hai ảnh sau là hai lĩnh vực. Tự chuyển, dừng khi rê chuột hoặc đang dùng bàn phím. */
function Hero({ site: { settings } }: { site: PageProps['site'] }) {
  const slides = [{ photo: settings.heroImage || PHOTOS.hero, eyebrow: 'Việt Cam Đầu tư', title: settings.headline || 'Đầu tư cùng Việt\u00a0Cam', text: settings.intro || 'Nông nghiệp, bất động sản công nghiệp và thương mại xuất nhập khẩu. Xem dự án, đọc giấy tờ, rồi trao đổi trực tiếp với chúng tôi.', cta: [['/du-an', 'Xem dự án'], ['/lien-he', 'Liên hệ đầu tư']] }, ...SLIDES];
  const [at, setAt] = React.useState(0);
  const [hold, setHold] = React.useState(false);
  React.useEffect(() => {
    if (hold || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setTimeout(() => setAt((at + 1) % slides.length), 7000);
    return () => clearTimeout(timer);
  }, [at, hold]);
  return (
    <div className="hero-main iv-hero" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
      {slides.map((s, i) => {
        const Title = i ? 'h2' : 'h1';
        return (
          <div className={'hero-slide' + (i === at ? ' active' : '')} key={s.eyebrow}>
            <img className="hero-bg" src={s.photo} alt="" />
            <div className="hero-copy">
              <span className="hero-eyebrow"><span className="dot" />{s.eyebrow}</span>
              <Title className="hero-title">{s.title}</Title>
              <p className="hero-sub">{s.text}</p>
              <div className="hero-cta"><a className="btn btn-lg" href={to(s.cta[0][0])}>{s.cta[0][1]}</a><a className="btn btn-lg hero-btn-outline" href={to(s.cta[1][0])}>{s.cta[1][1]}</a></div>
            </div>
          </div>
        );
      })}
      <div className="hero-dots">{slides.map((s, i) => <button type="button" key={s.eyebrow} className={i === at ? 'active' : ''} aria-label={'Xem ảnh ' + (i + 1) + ': ' + s.eyebrow} aria-current={i === at ? 'true' : undefined} onClick={() => setAt(i)} />)}</div>
    </div>
  );
}

export function Home({ site }: PageProps) {
  const { projects, partners, news, docs, settings } = site;
  const facts = [...FACTS, ['file-check', docs.length + ' giấy tờ công khai', 'Xem được bản scan']];
  return (
    <>
      <div className="container page">
        <div className="hero-grid">
          <Hero site={site} />
          <div className="hero-side">
            <a className="side-card blue" href={to('/hop-tac')}><h3>Hợp tác đầu tư</h3><p>Bốn bước, từ trao đổi đến ký hợp đồng</p><span className="go">Xem quy trình <Icon name="arrow-right" size={14} /></span><Icon name="handshake" size={92} className="side-ico" /></a>
            <a className="side-card green" href={to('/giay-to')}><h3>Giấy tờ pháp lý</h3><p>Giấy phép, xác nhận đối tác, kiểm nghiệm</p><span className="go">Xem bản scan <Icon name="arrow-right" size={14} /></span><Icon name="file-check" size={92} className="side-ico" /></a>
          </div>
        </div>
        <ul className="iv-facts card">{facts.map(([icon, title, text]) => <li key={title}><Icon name={icon} size={26} /><span><b>{title}</b><small>{text}</small></span></li>)}</ul>
      </div>
      <section className="container section"><Head kicker="Lĩnh vực" title="Ba lĩnh vực Việt Cam đang phát triển" more={['/linh-vuc', 'Xem tất cả']} /><FieldCards /></section>
      <section className="container section"><Head kicker="Dự án" title="Dự án của Việt Cam" more={['/du-an', 'Tất cả dự án']} /><ProjectList projects={projects.slice(0, 3)} /></section>
      <section className="container section">
        <div className="iv-about card">
          <div className="iv-duo"><img src={PHOTOS.bong} alt="Bông lúa chín" loading="lazy" /><img src={PHOTOS.gao} alt="Hạt gạo trắng" loading="lazy" /></div>
          <div><span className="hm-kicker">Về Việt Cam</span><h2>Bắt đầu từ hạt gạo, mở rộng cùng nhà đầu tư</h2>{settings.about ? <p>{settings.about}</p> : STORY.map((t) => <p key={t}>{t}</p>)}<a className="btn" href={to('/gioi-thieu')}>Tìm hiểu Việt Cam <Icon name="arrow-right" size={16} /></a></div>
        </div>
      </section>
      <section className="container section"><div className="hm-b2b iv-why">
        <div className="hm-b2b-intro"><span className="hm-kicker">Minh bạch</span><h2>Vì sao nên trao đổi với Việt Cam</h2><p>Mọi thông tin dưới đây bạn đều tự kiểm tra được trước khi gặp chúng tôi.</p></div>
        <div className="hm-b2b-cards">{REASONS.map(([icon, title, text, href, label]) => <a className="hm-b2b-card" href={to(href)} key={title}><span className="hm-b2b-ico"><Icon name={icon} size={22} /></span><b>{title}</b><span>{text}</span><span className="hm-b2b-cta">{label} <Icon name="arrow-right" size={14} /></span></a>)}</div>
      </div></section>
      {partners.length ? <section className="container section"><Head kicker="Đối tác" title="Đơn vị đồng hành cùng Việt Cam" more={['/doi-tac', 'Xem giấy xác nhận']} /><ul className="iv-strip">{partners.map((p) => <li className="card" key={p.id}>{p.logo ? <img src={p.logo} alt={p.name} loading="lazy" /> : <b>{p.name}</b>}{p.field ? <span>{p.field}</span> : null}</li>)}</ul></section> : null}
      {news.length ? <section className="container section"><Head kicker="Tin tức" title="Hoạt động mới của Việt Cam" more={['/tin-tuc', 'Xem tất cả']} /><NewsList news={news.slice(0, 3)} /></section> : null}
      <Cta />
    </>
  );
}

/** Tìm trên dữ liệu đã tải sẵn; bỏ dấu để gõ không dấu vẫn ra. */
const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
export function SearchPage({ site, onDoc }: PageProps) {
  const query = (useRoute().query.q || '').trim();
  const words = plain(query).split(/\s+/).filter(Boolean);
  const hit = (...parts: string[]) => { const all = plain(parts.join(' ')); return words.length > 0 && words.every((w) => all.includes(w)); };
  const projects = site.projects.filter((p) => hit(p.title, p.summary, p.location, p.body));
  const news = site.news.filter((n) => hit(n.title, n.summary, n.body));
  const docs = site.docs.filter((d) => hit(d.title, d.kind, d.issuer, d.summary));
  const partners = site.partners.filter((p) => hit(p.name, p.field, p.role));
  const fields = FIELDS.filter((f) => hit(f.title, f.short));
  const total = projects.length + news.length + docs.length + partners.length + fields.length;
  return (
    <div className="container page iv-search">
      <h1>{query ? 'Kết quả cho “' + query + '”' : 'Tìm trên website'}</h1>
      <p className="iv-soft" role="status">{!query ? 'Nhập từ khoá vào ô tìm kiếm phía trên.' : total ? total + ' kết quả' : 'Không tìm thấy nội dung phù hợp. Thử từ khoá ngắn hơn hoặc liên hệ Việt Cam.'}</p>
      {projects.length ? <section className="section"><h2>Dự án</h2><ProjectList projects={projects} /></section> : null}
      {fields.length || partners.length ? <section className="section"><h2>Lĩnh vực, đối tác</h2><ul className="iv-hits card">{fields.map((f) => <li key={f.slug}><a href={to('/linh-vuc/' + f.slug)}><b>{f.title}</b><span>{f.short}</span></a></li>)}{partners.map((p) => <li key={p.id}><a href={to('/doi-tac')}><b>{p.name}</b><span>{p.role || p.field}</span></a></li>)}</ul></section> : null}
      {docs.length ? <section className="section"><h2>Giấy tờ</h2><ul className="iv-docs">{docs.map((d) => <DocCard doc={d} onOpen={onDoc} key={d.id} />)}</ul></section> : null}
      {news.length ? <section className="section"><h2>Tin tức</h2><NewsList news={news} /></section> : null}
    </div>
  );
}

export function AboutPage({ site }: PageProps) {
  const rows = [
    ['Tên công ty', BRAND.companyName], ['Mã số thuế', BRAND.taxId], ['Đăng ký lần đầu', BRAND.taxIdIssuedDate], ['Nơi cấp', BRAND.taxIdIssuedBy],
    ['Người đại diện', BRAND.legalRepresentatives.map((p) => p.name + ', ' + p.title).join('; ')], [BRAND.companyLabel, BRAND.companyAddress], [BRAND.officeLabel, BRAND.address],
  ].filter((row) => row[1]);
  return (
    <>
      <PageHead title="Về Việt Cam" photo={PHOTOS.hero}>Doanh nghiệp tại TP. Hồ Chí Minh, hoạt động trong nông nghiệp, công nghiệp và thương mại.</PageHead>
      <section className="container section">
        <div className="iv-about card">
          <div className="iv-duo"><img src={PHOTOS.bong} alt="Bông lúa chín" /><img src={PHOTOS.kho} alt="Kho hàng (ảnh minh hoạ)" /></div>
          <div><h2>Kết nối vùng trồng, nhà máy và thị trường</h2>{site.settings.about ? <p>{site.settings.about}</p> : STORY.map((t) => <p key={t}>{t}</p>)}
            <ul className="iv-values" aria-label="Giá trị cốt lõi">{VALUES.map((v) => <li key={v}>{v}</li>)}</ul></div>
        </div>
      </section>
      <section className="container section iv-deep">
        <div className="iv-two"><div><h2>Tầm nhìn</h2><p>{VISION}</p></div><div><h2>Sứ mệnh</h2><p>{MISSION}</p></div></div>
      </section>
      <section className="container section">
        <div className="iv-split"><h2>Các dấu mốc</h2><ol className="iv-time">{TIMELINE.map(([year, text]) => <li key={year}><b>{year}</b><p>{text}</p></li>)}</ol></div>
      </section>
      <section className="container section iv-panel card">
        <div className="iv-split">
          <div><h2>Thông tin pháp nhân</h2><More href="/giay-to">Xem giấy tờ pháp lý</More></div>
          <dl className="iv-legal">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        </div>
      </section>
      <Cta />
    </>
  );
}

export function FieldsPage() {
  return (
    <>
      <PageHead title="Lĩnh vực hoạt động" photo={PHOTOS.cang}>Ba lĩnh vực bổ sung cho nhau: vùng nguyên liệu, nơi sản xuất và đầu ra thị trường.</PageHead>
      <div className="container section iv-page iv-fieldrows">
        {FIELDS.map((f) => <article className="card" key={f.slug}><a className="iv-shot" href={to('/linh-vuc/' + f.slug)} tabIndex={-1} aria-hidden="true"><img src={f.photo} alt="" /></a><div><h2>{f.title}</h2><p>{f.short}</p><More href={'/linh-vuc/' + f.slug}>Tìm hiểu</More></div></article>)}
      </div>
      <Cta />
    </>
  );
}

function Agriculture({ site, onDoc }: PageProps) {
  const quality = site.docs.filter((d) => d.category === 'quality');
  return (
    <>
      <section className="container section">
        <div>
          <h2>Từ ruộng lúa đến thị trường</h2>
          <ol className="iv-chain card">{CHAIN.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}</ol>
        </div>
      </section>
      <section className="container section iv-dark">
        <img src={PHOTOS.dong} alt="Lúa chín trên đồng" loading="lazy" />
        <div><h2>Mỗi bên một phần việc</h2>{ROLES.map(([name, items]) => <div className="iv-role" key={name}><h3>{name}</h3><ul>{items.map((t) => <li key={t}>{t}</li>)}</ul></div>)}</div>
      </section>
      <section className="container section">
        <div className="iv-split">
          <div><h2>Các dòng gạo tại nhà máy</h2><p className="iv-soft">Tiêu chuẩn theo công bố của Công Thành Út Hạnh, đơn vị sản xuất gạo Việt Cam.</p></div>
          <div className="iv-table" tabIndex={0} role="region" aria-label="Bảng tiêu chuẩn gạo"><table><thead><tr><th>Loại gạo</th><th>Tấm</th><th>Độ ẩm</th><th>Chiều dài hạt</th></tr></thead><tbody>{RICE.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody></table></div>
        </div>
      </section>
      {quality.length ? <section className="container section iv-panel card"><div><Head kicker="Kiểm nghiệm" title="Kết quả kiểm nghiệm" more={['/giay-to', 'Tất cả giấy tờ']} /><ul className="iv-docs">{quality.map((d) => <DocCard doc={d} onOpen={onDoc} key={d.id} />)}</ul></div></section> : null}
    </>
  );
}

function Industry() {
  return (
    <>
      <section className="container section">
        <div className="iv-about card">
          <div className="iv-duo"><img src={PHOTOS.thiCong} alt="Công trường xây dựng (ảnh minh hoạ)" /><img src={PHOTOS.banVe} alt="Bản vẽ thiết kế (ảnh minh hoạ)" /></div>
          <div><h2>Hạ tầng cho sản xuất và chế biến</h2>
            <p>Việt Cam định hướng phát triển khu công nghiệp và nhà máy, gắn với nhu cầu chế biến, lưu kho và xuất hàng của chuỗi nông sản đang có.</p>
            <p>Từng dự án chỉ được đăng khi đã đủ thông tin được phép công bố: địa điểm, quy mô, giai đoạn và giấy tờ kèm theo.</p>
            <More href="/lien-he">Đăng ký nhận thông tin dự án</More></div>
        </div>
      </section>
      <section className="container section iv-panel card">
        <div className="iv-split"><h2>Hiểu đúng trạng thái dự án</h2><dl className="iv-pairs">{PHASE_TEXT.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div>
      </section>
    </>
  );
}

function Trade() {
  return (
    <section className="container section">
      <div className="iv-about card">
        <div className="iv-duo"><img src={PHOTOS.tau} alt="Tàu container (ảnh minh hoạ)" /><img src={PHOTOS.kho} alt="Kho hàng (ảnh minh hoạ)" /></div>
        <div><h2>Đưa nông sản ra thị trường</h2>
          <p>Việt Cam phân phối gạo cho gia đình, nhà hàng, đại lý, siêu thị và doanh nghiệp. Hàng xuất khẩu được thực hiện cùng nhà máy Công Thành Út Hạnh.</p>
          <dl className="iv-pairs">
            <div><dt>Bán lẻ</dt><dd>Túi 5 kg, riêng gạo tím than túi 2 kg.</dd></div>
            <div><dt>Bán sỉ</dt><dd>Bao 50 kg và quy cách khác theo đơn của đại lý, doanh nghiệp.</dd></div>
            <div><dt>Mua hàng</dt><dd><a href={SHOP}>Xem sản phẩm trên vtvvietcam.vn</a></dd></div>
          </dl></div>
      </div>
    </section>
  );
}

const FIELD_BODY: Record<string, (props: PageProps) => any> = { 'nong-nghiep': Agriculture, 'cong-nghiep': Industry, 'thuong-mai': Trade };

export function FieldPage({ field, ...props }: PageProps & { field: Field }) {
  const projects = props.site.projects.filter((p) => field.categories.includes(p.category));
  return (
    <>
      <PageHead title={field.title} photo={field.photo} crumbs={[['/linh-vuc', 'Lĩnh vực']]}>{field.short}</PageHead>
      {React.createElement(FIELD_BODY[field.slug], props)}
      {projects.length ? <section className="container section"><div><Head kicker="Dự án" title="Dự án trong lĩnh vực này" more={['/du-an', 'Tất cả dự án']} /><ProjectList projects={projects} /></div></section> : null}
      <Cta />
    </>
  );
}

const FILTERS: [string, string, (p: InvestProject) => boolean][] = [
  ['all', 'Tất cả', () => true],
  ['calling', 'Đang mời hợp tác', (p) => p.calling],
  ['doing', 'Đang làm', (p) => p.phase !== 'done'],
  ['done', 'Đã hoàn thành', (p) => p.phase === 'done'],
];

export function ProjectsPage({ site: { projects } }: PageProps) {
  const [filter, setFilter] = React.useState('all');
  const filters = FILTERS.filter(([key, , test]) => key === 'all' || projects.some(test));
  const shown = projects.filter((FILTERS.find(([key]) => key === filter) || FILTERS[0])[2]);
  return (
    <>
      <PageHead title="Dự án" photo={PHOTOS.congTruong}>Các dự án Việt Cam đang làm, đã hoàn thành và đang mời hợp tác.</PageHead>
      <div className="container section iv-page">
        {projects.length > 1 && filters.length > 2 ? (
          <div className="iv-filter" role="group" aria-label="Lọc dự án">
            {filters.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}
          </div>
        ) : null}
        <ProjectList projects={shown} />
      </div>
      <Cta title="Muốn nhận tin khi có dự án mới?" text="Để lại liên hệ, Việt Cam sẽ báo bạn khi có dự án phù hợp được công bố." />
    </>
  );
}

export function ProjectPage({ project, site, onDoc }: PageProps & { project: InvestProject }) {
  const docs = site.docs.filter((d) => d.projectId === project.id);
  return (
    <>
      <PageHead title={project.title} photo={project.cover || PHOTOS.hero} crumbs={[['/du-an', 'Dự án']]}>{project.location || null}</PageHead>
      <div className="container section iv-page iv-detail">
        <div>
          <Status project={project} />
          <p className="iv-lead">{project.summary}</p>
          <RichText text={project.body} />
          {project.milestones.length ? <section><h2>Các mốc thực hiện</h2><ol className="iv-time">{project.milestones.map((m, i) => <li key={i}><b>{m.label}</b><p>{m.value}</p></li>)}</ol></section> : null}
          {project.gallery.length ? <section><h2>Hình ảnh dự án</h2><div className="iv-gallery">{project.gallery.map((src, i) => <a href={src} target="_blank" rel="noopener" key={src}><img src={src} alt={project.title + ', ảnh ' + (i + 1)} loading="lazy" /></a>)}</div></section> : null}
          {docs.length ? <section><h2>Giấy tờ liên quan</h2><ul className="iv-docs two">{docs.map((d) => <DocCard doc={d} onOpen={onDoc} key={d.id} />)}</ul></section> : null}
        </div>
        <aside>
          <h2>Thông tin dự án</h2>
          {project.progress !== null ? <ProgressLine value={project.progress} /> : null}
          {project.facts.length ? <dl>{project.facts.map((f, i) => <div key={i}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl> : null}
          {project.calling ? <div className="iv-offer"><h2>Nội dung mời hợp tác</h2><RichText text={project.offer} /></div> : null}
          <a className="btn btn-lg" href={to('/lien-he') + '?du-an=' + project.slug}>Trao đổi về dự án này</a>
        </aside>
      </div>
    </>
  );
}

export function PartnersPage({ site: { partners, docs }, onDoc }: PageProps) {
  return (
    <>
      <PageHead title="Đối tác" photo={PHOTOS.kho} crumbs={[['/gioi-thieu', 'Giới thiệu']]}>Các đơn vị đồng hành cùng Việt Cam, kèm giấy tờ bạn xem được ngay.</PageHead>
      <div className="container section iv-page">
        {partners.length ? null : <p className="iv-empty">Danh sách đối tác đang được cập nhật.</p>}
        <ul className="iv-partners card">
          {partners.map((p) => (
            <li key={p.id}>
              <div><h2>{p.name}</h2>{p.field ? <p className="iv-soft">{p.field}</p> : null}</div>
              <div>
                {p.role ? <p>{p.role}</p> : null}
                <div className="iv-links">
                  {docs.filter((d) => d.partnerId === p.id).map((d) => <button className="iv-more" type="button" key={d.id} aria-label={'Xem ' + d.kind + ' của ' + p.name} onClick={() => onDoc(d)}><Icon name="file-text" size={17} /> Xem {(d.kind && d.kind.length < 30 ? d.kind.toLowerCase() : 'giấy chứng nhận')}</button>)}
                  {p.link ? <a className="iv-more" href={p.link} target="_blank" rel="noopener noreferrer" aria-label={'Website của ' + p.name}>Website <Icon name="arrow-up-right" size={16} /></a> : null}
                </div>
              </div>
              {p.logo ? <img src={p.logo} alt={'Logo ' + p.name} loading="lazy" /> : null}
            </li>
          ))}
        </ul>
      </div>
      <Cta title="Bạn muốn trở thành đối tác?" text="Cho Việt Cam biết lĩnh vực của bạn và điều bạn muốn hợp tác." />
    </>
  );
}

export function DocsPage({ site, onDoc }: PageProps) {
  return (
    <>
      <PageHead title="Giấy tờ pháp lý" photo={PHOTOS.banVe} crumbs={[['/gioi-thieu', 'Giới thiệu']]}>Giấy phép, xác nhận của đối tác và kết quả kiểm nghiệm, đăng nguyên bản scan.</PageHead>
      <div className="container section iv-page">{site.docs.length ? <DocList docs={site.docs} onOpen={onDoc} /> : <p className="iv-empty">Giấy tờ đang được cập nhật.</p>}</div>
    </>
  );
}

export function InvestPage() {
  return (
    <>
      <PageHead title="Hợp tác đầu tư" photo={PHOTOS.tau}>Từ lúc bạn để lại thông tin đến khi ký hợp đồng với Việt Cam gồm bốn bước.</PageHead>
      <section className="container section"><div><h2>Quy trình hợp tác</h2><ol className="iv-chain four card">{STEPS.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}</ol></div></section>
      <section className="container section iv-panel card"><div className="iv-split"><h2>Câu hỏi thường gặp</h2><div className="iv-faq">{FAQ.map(([q, a]) => <details key={q}><summary>{q}<Icon name="chevron-down" size={20} /></summary><p>{a}</p></details>)}</div></div></section>
      <Cta />
    </>
  );
}

export function NewsPage({ site }: PageProps) {
  return <><PageHead title="Tin tức" photo={PHOTOS.lua}>Hoạt động, hợp tác và dự án của Việt Cam.</PageHead><div className="container section iv-page"><NewsList news={site.news} /></div></>;
}

export function PostPage({ post, site }: PageProps & { post: InvestNews }) {
  const others = site.news.filter((n) => n.id !== post.id).slice(0, 3);
  // Ảnh bản scan (khổ đứng) giữ nguyên khung giấy, không cắt.
  return (
    <>
      <article className="container iv-post">
        <nav aria-label="Đường dẫn"><a href={to('/tin-tuc')}><Icon name="arrow-left" size={17} /> Tin tức</a></nav>
        <h1>{post.title}</h1>
        <time dateTime={post.postedOn}>{dmy(post.postedOn)}</time>
        <p className="iv-lead">{post.summary}</p>
        {post.cover ? <img src={post.cover} alt="" /> : null}
        <RichText text={post.body} />
        <More href="/giay-to">Xem giấy tờ pháp lý</More>
      </article>
      {others.length ? <section className="container section"><h2 className="iv-h2">Tin khác</h2><NewsList news={others} /></section> : null}
    </>
  );
}

export function ContactPage({ site: { projects, settings } }: PageProps) {
  // Bấm từ trang dự án: ?du-an=<slug> để chọn sẵn dự án trong form.
  const slug = new URLSearchParams(location.search).get('du-an');
  const projectId = projects.find((p) => p.slug === slug)?.id || '';
  const c = contactOf(settings);
  return (
    <>
      <PageHead title="Liên hệ đầu tư" photo={PHOTOS.hero}>Để lại thông tin, người phụ trách sẽ liên hệ lại với bạn.</PageHead>
      <div className="container section iv-page iv-contact-in">
        <div>
          <h2>Liên hệ trực tiếp</h2>
          <ul className="iv-ways">
            <li><Icon name="phone" size={20} /><div><span>Điện thoại</span><a href={c.tel}>{c.phone}</a></div></li>
            {ZALO_HREF ? <li><Icon name="message-circle" size={20} /><div><span>Zalo</span><a href={ZALO_HREF} target="_blank" rel="noopener noreferrer">Nhắn Zalo</a></div></li> : null}
            <li><Icon name="mail" size={20} /><div><span>Email</span><a href={'mailto:' + c.email}>{c.email}</a></div></li>
            <li><Icon name="map-pin" size={20} /><div><span>{BRAND.officeLabel}</span><a href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(BRAND.address)} target="_blank" rel="noopener noreferrer">{BRAND.address}</a></div></li>
            <li><Icon name="clock" size={20} /><div><span>Giờ làm việc</span>{c.hours}</div></li>
          </ul>
        </div>
        <InquiryForm projects={projects} projectId={projectId} key={projectId} privacyHref={SHOP + '/chinh-sach-bao-mat'} />
      </div>
    </>
  );
}
