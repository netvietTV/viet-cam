// Trang Tin tức — /tin-tuc, /tin-tuc/chuyen-muc/:category, /tin-tuc/the/:tag (?q= tìm kiếm).
// Lần tải đầu server đã dựng sẵn nội dung cho Google (server/seo.js); trang này là giao diện đầy đủ.

import { Icon } from '../../components/icon.tsx';
import { EmptyState } from '../../components/empty-state.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { errorMessage } from '../../lib/api.ts';
import { navigate } from '../../lib/router.ts';
import { useSeo } from '../../lib/seo.ts';
import { fetchPostCategories, fetchPosts } from '../../services/posts.ts';
import { toast } from '../../features/toast/store.ts';
import type { PageProps, PostCard, PostCategory } from '../../types/index.ts';
import { PostCardView, PostCover, postDate } from './post-card.tsx';

const PAGE_SIZE = 9;

export default function BlogListPage({ params, query }: PageProps) {
  const category = params.category || '';
  const tag = params.tag || '';
  const q = (query.q || '').trim();
  const key = category + '|' + tag + '|' + q;

  const cats = useLoad(() => fetchPostCategories(), []);
  const { data, error, loading } = useLoad(() => fetchPosts({ page: 1, pageSize: PAGE_SIZE, category, tag, q }), [key]);

  const [items, setItems] = React.useState<PostCard[]>([]);
  const [page, setPage] = React.useState(1);
  const [hasMore, setHasMore] = React.useState(false);
  const [more, setMore] = React.useState(false);
  const [search, setSearch] = React.useState(q);

  React.useEffect(() => setSearch(q), [q]);
  React.useEffect(() => {
    if (!data) return;
    setItems(data.posts);
    setPage(1);
    setHasMore(data.hasMore);
  }, [data]);

  const categories: PostCategory[] = (cats.data && cats.data.categories) || [];
  const current = categories.find((c) => c.slug === category);
  const heading = current ? current.name : tag ? 'Chủ đề #' + tag : q ? 'Kết quả cho "' + q + '"' : 'Tin tức & kiến thức về gạo';
  const intro = current
    ? current.description || 'Bài viết chuyên mục ' + current.name + '.'
    : tag
      ? 'Các bài viết gắn thẻ "' + tag + '".'
      : 'Kiến thức chọn gạo, cách nấu cơm ngon, bảo quản gạo và tin tức mới nhất từ Việt Cam.';

  useSeo(
    {
      title: heading,
      description: intro,
      path: current ? '/tin-tuc/chuyen-muc/' + category : tag ? '/tin-tuc/the/' + encodeURIComponent(tag) : '/tin-tuc',
      noindex: !!tag || !!q,
    },
    [heading, intro],
  );

  const loadMore = async () => {
    setMore(true);
    try {
      const next = page + 1;
      const result = await fetchPosts({ page: next, pageSize: PAGE_SIZE, category, tag, q });
      setItems((list) => [...list, ...result.posts]);
      setPage(next);
      setHasMore(result.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setMore(false);
    }
  };

  const submit = (event: any) => {
    event.preventDefault();
    const value = search.trim();
    navigate('/tin-tuc' + (value ? '?q=' + encodeURIComponent(value) : ''));
  };

  const featured = !category && !tag && !q && items.length > 3 ? items[0] : null;
  const grid = featured ? items.slice(1) : items;

  return (
    <div className="blog-page">
      <section className="blog-hero">
        <div className="container">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <a href="/">Trang chủ</a> <span>/</span>
            {category || tag || q ? (
              <>
                <a href="/tin-tuc">Tin tức</a> <span>/</span> <span>{current ? current.name : tag ? '#' + tag : 'Tìm kiếm'}</span>
              </>
            ) : (
              <span>Tin tức</span>
            )}
          </nav>
          <div className="blog-hero-row">
            <div>
              <span className="blog-eyebrow">
                <Icon name="newspaper" size={14} /> Góc Việt Cam
              </span>
              <h1>{heading}</h1>
              <p>{intro}</p>
            </div>
            <form className="blog-search" role="search" onSubmit={submit}>
              <Icon name="search" size={17} />
              <input
                value={search}
                onChange={(event: any) => setSearch(event.target.value)}
                placeholder="Tìm bài viết…"
                aria-label="Tìm bài viết"
                maxLength={80}
              />
              <button type="submit" className="btn btn-sm">Tìm</button>
            </form>
          </div>
          {categories.length ? (
            <nav className="blog-chips" aria-label="Chuyên mục">
              <a href="/tin-tuc" className={!category && !tag ? 'active' : undefined}>
                Tất cả
              </a>
              {categories.map((c) => (
                <a key={c.slug} href={'/tin-tuc/chuyen-muc/' + c.slug} className={c.slug === category ? 'active' : undefined}>
                  {c.name}
                  {c.count ? <small>{c.count}</small> : null}
                </a>
              ))}
            </nav>
          ) : null}
        </div>
      </section>

      <div className="container page blog-body">
        {loading && !data ? (
          <LoadingRow text="Đang tải bài viết…" />
        ) : error || !data ? (
          <PageError message={error || 'Vui lòng thử lại.'} />
        ) : !items.length ? (
          <EmptyState
            icon="newspaper"
            title={q || tag || category ? 'Chưa có bài viết phù hợp' : 'Chưa có bài viết nào'}
            sub={q ? 'Thử từ khoá khác, hoặc xem tất cả bài viết.' : 'Các bài viết mới sẽ sớm được cập nhật tại đây.'}
            action={
              q || tag || category ? (
                <a className="btn btn-outline btn-sm" href="/tin-tuc">Xem tất cả bài viết</a>
              ) : (
                <a className="btn btn-outline btn-sm" href="/">Về trang chủ</a>
              )
            }
          />
        ) : (
          <>
            {featured ? (
              <a className="blog-featured card" href={'/tin-tuc/' + featured.slug}>
                <PostCover post={featured} eager />
                <div className="blog-featured-text">
                  {featured.categoryName ? <span className="blog-cat">{featured.categoryName}</span> : null}
                  <h2>{featured.title}</h2>
                  <p>{featured.excerpt}</p>
                  <span className="blog-meta">
                    {postDate(featured.publishedAt)} · {featured.readingMinutes} phút đọc
                  </span>
                  <span className="blog-readmore">
                    Đọc bài viết <Icon name="arrow-right" size={15} />
                  </span>
                </div>
              </a>
            ) : null}
            <div className="blog-grid">
              {grid.map((post) => (
                <PostCardView post={post} key={post.slug} />
              ))}
            </div>
            {hasMore ? (
              <div className="center" style={{ marginTop: 22 }}>
                <button className="btn btn-outline" type="button" onClick={loadMore} disabled={more}>
                  {more ? 'Đang tải…' : 'Xem thêm bài viết'}
                </button>
              </div>
            ) : null}
          </>
        )}

        <section className="blog-cta card">
          <div>
            <h2>Mua gạo Việt Cam — nhận quyền lợi bảo hiểm 01 tháng</h2>
            <p>Mỗi túi gạo 2kg hoặc 5kg đi kèm một suất quyền lợi bảo hiểm cho gia đình bạn.</p>
          </div>
          <div className="blog-cta-actions">
            <a className="btn" href="/danh-muc/gao-dac-san">Xem sản phẩm</a>
            <a className="btn btn-outline" href="/bao-hiem">Tìm hiểu chương trình</a>
          </div>
        </section>
      </div>
    </div>
  );
}
