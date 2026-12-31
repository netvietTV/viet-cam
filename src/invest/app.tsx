// Website Việt Cam Đầu Tư: chọn trang theo đường dẫn. Thêm trang: khai báo ở PAGES và PAGES trong server/invest-page.js.
import { ContactFabs } from '../components/contact-fabs.tsx';
import { useLoad } from '../hooks/use-load.ts';
import { useRoute } from '../lib/router.ts';
import { fetchInvestSite, type InvestDoc, type InvestSite } from '../services/invest.ts';
import { FIELDS } from './content.ts';
import { DocViewer } from './docs.tsx';
import { AboutPage, ContactPage, DocsPage, FieldPage, FieldsPage, Home, InvestPage, NewsPage, PartnersPage, PostPage, ProjectPage, ProjectsPage, SearchPage } from './pages.tsx';
import { BASE, Footer, Header, contactOf, to, type PageProps } from './parts.tsx';

export { BASE };

const PAGES: Record<string, [string, (props: PageProps) => any]> = {
  '/': ['', Home], '/gioi-thieu': ['Giới thiệu', AboutPage], '/linh-vuc': ['Lĩnh vực hoạt động', FieldsPage], '/du-an': ['Dự án', ProjectsPage], '/doi-tac': ['Đối tác', PartnersPage],
  '/giay-to': ['Giấy tờ', DocsPage], '/hop-tac': ['Hợp tác đầu tư', InvestPage], '/tin-tuc': ['Tin tức', NewsPage], '/lien-he': ['Liên hệ đầu tư', ContactPage], '/tim-kiem': ['Tìm kiếm', SearchPage],
};

/** Trang ứng với đường dẫn: [tên trang, nội dung]. null = không có trang này. */
function resolve(path: string, props: PageProps): [string, any] | null {
  if (Object.hasOwn(PAGES, path)) return [PAGES[path][0], React.createElement(PAGES[path][1], props)];
  const [, group, slug] = path.match(/^\/([a-z-]+)\/([a-z0-9-]+)$/) || [];
  const field = group === 'linh-vuc' && FIELDS.find((f) => f.slug === slug);
  if (field) return [field.title, <FieldPage {...props} field={field} />];
  const project = group === 'du-an' && props.site.projects.find((p) => p.slug === slug);
  if (project) return [project.title, <ProjectPage {...props} project={project} />];
  const post = group === 'tin-tuc' && props.site.news.find((n) => n.slug === slug);
  return post ? [post.title, <PostPage {...props} post={post} />] : null;
}

export function InvestApp() {
  const route = useRoute();
  const [doc, setDoc] = React.useState<InvestDoc | null>(null);
  const { data, error, loading, reload } = useLoad<InvestSite>(fetchInvestSite, []);
  const path = route.path.slice(BASE.length).replace(/\/+$/, '') || '/';
  const page = data ? resolve(path, { site: data, onDoc: setDoc }) : null;
  const name = page ? page[0] : 'Không tìm thấy trang';
  const settings = data ? data.settings : {};

  React.useEffect(() => { if (data) document.title = name ? name + ' — Việt Cam Đầu Tư' : 'Việt Cam Đầu Tư — Dự án và cơ hội hợp tác'; }, [data, name]);
  React.useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' as any }); }, [path]);

  return (
    <>
      <a className="iv-skip" href="#noi-dung">Tới nội dung chính</a>
      <Header path={path} settings={settings} />
      <main id="noi-dung" key={path}>
        {page ? page[1] : data ? (
          <div className="container iv-state"><h1>Không tìm thấy trang này</h1><p>Nội dung có thể đã được gỡ hoặc đường dẫn bị sai.</p><a className="btn" href={to('/')}>Về trang chủ</a></div>
        ) : error ? (
          <div className="container iv-state" role="alert"><h1>Chưa tải được dữ liệu</h1><p>{error}</p><button className="btn" type="button" onClick={reload}>Tải lại</button></div>
        ) : loading ? <div className="container iv-state" role="status">Đang tải…</div> : null}
      </main>
      <Footer settings={settings} />
      <div className="fab-dock"><ContactFabs phone={contactOf(settings).phone} /></div>
      {doc ? <DocViewer doc={doc} onClose={() => setDoc(null)} key={doc.id} /> : null}
    </>
  );
}
