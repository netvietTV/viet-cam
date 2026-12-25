// Trang chi tiết bài viết — /tin-tuc/:slug.
// Cấu trúc SEO: 1 thẻ H1 (tiêu đề), H2/H3 trong thân bài (có mục lục neo), breadcrumb, ngày đăng
// <time datetime>, ảnh có alt, thẻ chủ đề, bài liên quan. JSON-LD do server gắn sẵn.

import { Icon } from '../../components/icon.tsx';
import { EmptyState } from '../../components/empty-state.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { BRAND } from '../../lib/brand.ts';
import { useSeo } from '../../lib/seo.ts';
import { fetchPost } from '../../services/posts.ts';
import { toast } from '../../features/toast/store.ts';
import type { PageProps } from '../../types/index.ts';
import { PostCardView, postDate, CoverFrame } from './post-card.tsx';

function ShareBar({ title }: { title: string }) {
  const url = location.origin + location.pathname;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast('Đã copy link bài viết', 'ok');
    } catch (_) {
      toast('Không copy được — hãy copy link trên thanh địa chỉ', 'err');
    }
  };
  return (
    <div className="post-share" aria-label="Chia sẻ bài viết">
      <span>Chia sẻ</span>
      <a
        href={'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chia sẻ lên Facebook"
        title="Facebook"
      >
        <Icon name="facebook" size={16} />
      </a>
      <a
        href={'https://zalo.me/share?u=' + encodeURIComponent(url) + '&t=' + encodeURIComponent(title)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chia sẻ qua Zalo"
        title="Zalo"
        className="post-share-zalo"
      >
        Zalo
      </a>
      <button type="button" onClick={copy} aria-label="Copy link bài viết" title="Copy link">
        <Icon name="link" size={16} />
      </button>
    </div>
  );
}

export default function BlogPostPage({ params }: PageProps) {
  const slug = params.slug || '';
  const { data, error, loading } = useLoad(() => fetchPost(slug), [slug]);
  const [active, setActive] = React.useState('');
  const bodyRef = React.useRef<HTMLDivElement | null>(null);

  const post = data ? data.post : null;
  useSeo(
    post
      ? {
          title: post.metaTitle || post.title,
          description: post.metaDescription || post.excerpt,
          path: '/tin-tuc/' + post.slug,
          image: post.ogImage || post.cover,
          type: 'article',
        }
      : null,
    [post && post.slug],
  );

  // Đánh dấu mục đang đọc trên mục lục
  React.useEffect(() => {
    if (!post || !post.headings.length || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive((visible[0].target as HTMLElement).id);
      },
      { rootMargin: '-120px 0px -65% 0px' },
    );
    post.headings.forEach((h) => {
      const element = document.getElementById(h.id);
      if (element) observer.observe(element);
    });
    return () => observer.disconnect();
  }, [post && post.slug]);

  if (loading && !data) return <LoadingRow text="Đang tải bài viết…" />;
  if (error || !post) {
    const missing = /không tồn tại|chưa được xuất bản/i.test(String(error || ''));
    if (missing) {
      return (
        <div className="container page">
          <EmptyState
            icon="file-x"
            title="Không tìm thấy bài viết"
            sub="Bài viết có thể đã được gỡ hoặc đường dẫn không đúng."
            action={<a className="btn btn-outline btn-sm" href="/tin-tuc">Xem các bài viết khác</a>}
          />
        </div>
      );
    }
    return <PageError message={error || 'Vui lòng thử lại.'} />;
  }

  const related = (data && data.related) || [];

  return (
    <div className="post-page">
      <div className="container page">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <a href="/">Trang chủ</a> <span>/</span> <a href="/tin-tuc">Tin tức</a>
          {post.category ? (
            <>
              <span>/</span> <a href={'/tin-tuc/chuyen-muc/' + post.category}>{post.categoryName || post.category}</a>
            </>
          ) : null}
        </nav>

        <header className="post-head">
          {post.categoryName ? (
            <a className="blog-cat" href={'/tin-tuc/chuyen-muc/' + post.category}>
              {post.categoryName}
            </a>
          ) : null}
          <h1>{post.title}</h1>
          {post.excerpt ? <p className="post-lead">{post.excerpt}</p> : null}
          <div className="post-byline">
            <span className="post-author">
              <span className="post-avatar" aria-hidden="true">VC</span>
              {post.authorName || BRAND.name}
            </span>
            {post.publishedAt ? (
              <time dateTime={new Date(post.publishedAt * 1000).toISOString()}>
                <Icon name="calendar" size={14} /> {postDate(post.publishedAt)}
              </time>
            ) : null}
            <span>
              <Icon name="clock" size={14} /> {post.readingMinutes} phút đọc
            </span>
            <ShareBar title={post.title} />
          </div>
        </header>

        {post.cover ? (
          <figure className="post-hero-wrap">
            <CoverFrame className="post-hero" src={post.cover} alt={post.coverAlt || post.title} eager />
          </figure>
        ) : null}

        <div className={'post-layout' + (post.headings.length >= 2 ? '' : ' no-toc')}>
          {post.headings.length >= 2 ? (
            <aside className="post-toc" aria-label="Mục lục">
              <b>Mục lục</b>
              <ol>
                {post.headings.map((h) => (
                  <li key={h.id} className={(h.level === 3 ? 'sub ' : '') + (active === h.id ? 'active' : '')}>
                    <a
                      href={'#' + h.id}
                      onClick={(event: any) => {
                        event.preventDefault();
                        const target = document.getElementById(h.id);
                        if (target) window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 140, behavior: 'smooth' });
                      }}
                    >
                      {h.text}
                    </a>
                  </li>
                ))}
              </ol>
            </aside>
          ) : null}

          <article className="post-article">
            {/* HTML đã được server làm sạch theo danh sách cho phép (server/lib/html.js) */}
            <div className="article-body" ref={bodyRef} dangerouslySetInnerHTML={{ __html: post.body }} />

            {post.tags.length ? (
              <div className="post-tags">
                <Icon name="tag" size={15} />
                {post.tags.map((t) => (
                  <a key={t} href={'/tin-tuc/the/' + encodeURIComponent(t)}>
                    #{t}
                  </a>
                ))}
              </div>
            ) : null}

            <div className="post-endbar">
              <a href="/tin-tuc" className="btn btn-ghost btn-sm">
                <Icon name="arrow-left" size={15} /> Tất cả bài viết
              </a>
              <ShareBar title={post.title} />
            </div>

            <aside className="post-promo card">
              <Icon name="shield-check" size={28} />
              <div>
                <b>Mua gạo Việt Cam — nhận quyền lợi bảo hiểm 01 tháng</b>
                <span>Cứ đủ 10kg gạo (riêng gạo tím than: mỗi túi 2kg) được tặng một suất bảo hiểm.</span>
              </div>
              <a className="btn btn-sm" href="/bao-hiem">Tìm hiểu</a>
            </aside>
          </article>
        </div>

        {related.length ? (
          <section className="post-related">
            <div className="section-head">
              <h2>Bài viết liên quan</h2>
              <a className="link" href="/tin-tuc">
                Xem tất cả <Icon name="chevron-right" size={15} />
              </a>
            </div>
            <div className="blog-grid">
              {related.map((item) => (
                <PostCardView post={item} key={item.slug} />
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}

