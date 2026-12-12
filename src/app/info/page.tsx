import { INFO_PAGES, INFO_PAGE_ORDER } from '../../constants/info-pages.ts';
import { BRAND } from '../../lib/brand.ts';
import type { PageProps } from '../../types/index.ts';

export default function InfoPage({ params }: PageProps) {
  const slug = params.slug || 've-chung-toi';
  const page = INFO_PAGES[slug] || INFO_PAGES['ve-chung-toi'];

  return (
    <div className="container page">
      <nav className="breadcrumb">
        <a href="#/">Trang chủ</a> <span>/</span> <span>{page.title}</span>
      </nav>
      <div className="info-layout">
        <aside className="info-nav">
          {INFO_PAGE_ORDER.map((key) => (
            <a key={key} href={'#/trang/' + key} className={key === slug ? 'active' : undefined}>
              {INFO_PAGES[key].title}
            </a>
          ))}
        </aside>
        <article className="card pad prose-block">
          <h1 style={{ fontSize: 24 }}>{page.title}</h1>
          <p>{page.lead}</p>
          {page.sections.map((section) => (
            <React.Fragment key={section.h}>
              <h2>{section.h}</h2>
              <p>{section.p}</p>
            </React.Fragment>
          ))}
          {page.bullets && page.bullets.length ? (
            <>
              <h3>Thông tin nhanh</h3>
              <ul>
                {page.bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            </>
          ) : null}
          <div className="notice" style={{ marginTop: 8 }}>
            Cần hỗ trợ thêm? Gửi email tới <b>{BRAND.email}</b>, gọi{' '}
            <a href={'tel:' + BRAND.hotline.replace(/\s/g, '')} style={{ color: 'var(--blue)', fontWeight: 600 }}>
              {BRAND.hotline}
            </a>{' '}
            hoặc{' '}
            <a href="#/affiliate" style={{ color: 'var(--blue)', fontWeight: 600 }}>
              tìm hiểu chương trình KOC
            </a>
            .
          </div>
        </article>
      </div>
    </div>
  );
}
