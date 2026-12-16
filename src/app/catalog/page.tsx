import { ProductGrid } from '../../components/product-card.tsx';
import { EmptyState } from '../../components/empty-state.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { fetchCategories, fetchProducts } from '../../services/catalog.ts';
import { CATALOG_PAGE_SIZE, PRICE_FILTERS, SORT_OPTIONS } from '../../constants/index.ts';
import { errorMessage } from '../../lib/api.ts';
import { navigate } from '../../lib/format.ts';
import { toast } from '../../features/toast/store.ts';
import type { Category, PageProps, Product, ProductListResponse } from '../../types/index.ts';
import { setSeo } from '../../lib/seo.ts';
import { Icon } from '../../components/icon.tsx';
import { CategoryIcon } from '../../components/rice-icons.tsx';
import { BRAND, HOTLINE_HREF, ZALO_HREF } from '../../lib/brand.ts';

interface CatalogBundle {
  list: ProductListResponse;
  categories: Category[];
}


export default function CatalogPage({ params, query }: PageProps) {
  const sort = query.sort || 'popular';
  const minPrice = query.minPrice || '';
  const maxPrice = query.maxPrice || '';

  // Trang "Tất cả sản phẩm" chia theo danh mục → tải nhiều hơn mỗi lần để các nhóm đủ hàng.
  const allView = (!params.category || params.category === 'all') && !params.q && !params.flash && !minPrice && !maxPrice && sort === 'popular';
  const pageSize = allView ? 40 : CATALOG_PAGE_SIZE;
  const { data, error, loading } = useLoad<CatalogBundle>(async () => {
    const [list, categories] = await Promise.all([
      fetchProducts({
        page: 1,
        pageSize,
        sort,
        category: params.category,
        q: params.q,
        flash: params.flash,
        minPrice,
        maxPrice,
      }),
      fetchCategories().catch(() => [] as Category[]),
    ]);
    return { list, categories };
  }, [params.category, params.q, params.flash, sort, minPrice, maxPrice, pageSize]);

  const [page, setPage] = React.useState(1);
  const [extra, setExtra] = React.useState<Product[]>([]);
  const [moreOverride, setMoreOverride] = React.useState<boolean | null>(null);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [term, setTerm] = React.useState(params.q || '');
  React.useEffect(() => setTerm(params.q || ''), [params.q]);

  // Tiêu đề tab / mô tả cho trang danh mục khi khách chuyển trang trong ứng dụng (lần tải đầu server đã gắn sẵn).
  React.useEffect(() => {
    if (data && params.flash) {
      setSeo({ title: 'Flash Sale gạo Việt Cam — giá ưu đãi theo khung giờ | Việt Cam', description: 'Flash Sale gạo Việt Cam: giá ưu đãi theo khung giờ, số lượng có hạn. Giao 1–3 ngày toàn quốc, kiểm tra hàng trước khi thanh toán.' });
      return;
    }
    if (!data || !params.category) return;
    const cat = (data.categories || []).find((c) => c.slug === params.category);
    if (cat) setSeo({ title: cat.name + ' | Việt Cam', description: 'Mua ' + cat.name.toLowerCase() + ' Việt Cam — giao 1–3 ngày toàn quốc, kiểm tra trước khi thanh toán.' });
  }, [data, params.category]);

  if (loading && !data) return <LoadingRow text="Đang tải…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const found = (data.categories || []).find((category) => category.slug === params.category);
  const title = params.flash
    ? 'Flash Sale'
    : params.q
      ? 'Kết quả cho “' + params.q + '”'
      : found
        ? found.name
        : 'Tất cả sản phẩm';

  const items = [...(data.list.items || []), ...extra];
  const hasMore = moreOverride === null ? !!data.list.hasMore : moreOverride;
  const totalLabel = data.list.total ? data.list.total + ' sản phẩm' : 'Chưa có sản phẩm';

  const hashBase = params.category
    ? '/danh-muc/' + params.category
    : params.flash
      ? '/flash-sale'
      : '/tim-kiem';

  const buildHash = (patch: { sort?: string; minPrice?: string; maxPrice?: string }): string => {
    const nextSort = patch.sort !== undefined ? patch.sort : sort;
    const nextMin = patch.minPrice !== undefined ? patch.minPrice : minPrice;
    const nextMax = patch.maxPrice !== undefined ? patch.maxPrice : maxPrice;

    const search = new URLSearchParams();
    if (params.q) search.set('q', params.q);
    if (nextSort && nextSort !== 'popular') search.set('sort', nextSort);
    if (nextMin) search.set('minPrice', nextMin);
    if (nextMax) search.set('maxPrice', nextMax);
    const queryString = search.toString();
    return hashBase + (queryString ? '?' + queryString : '');
  };

  const loadMore = async () => {
    const next = page + 1;
    setLoadingMore(true);
    try {
      const result = await fetchProducts({
        page: next,
        pageSize,
        sort,
        category: params.category,
        q: params.q,
        flash: params.flash,
        minPrice,
        maxPrice,
      });
      setExtra((current) => [...current, ...(result.items || [])]);
      setPage(next);
      setMoreOverride(!!result.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  const cats = (data.categories || []).filter((c) => c.productCount === undefined || c.productCount > 0);
  const allCount = cats.reduce((n, c) => n + (c.productCount || 0), 0);
  const heroSub = params.flash
    ? 'Giá ưu đãi theo khung giờ, số lượng có hạn.'
    : (params.q ? 'Kết quả tìm kiếm trong toàn bộ sản phẩm Việt Cam.' : 'Gạo do Việt Cam trực tiếp phân phối · giao 1–3 ngày toàn quốc · kiểm tra hàng trước khi thanh toán.');
  // Trang "Tất cả sản phẩm" (không tìm kiếm / lọc giá / sắp xếp khác): chia theo danh mục.
  const grouped = allView
    ? [
        ...cats.map((c) => ({ slug: c.slug, name: c.name, items: items.filter((p) => p.categorySlug === c.slug) })),
        { slug: 'khac', name: 'Sản phẩm khác', items: items.filter((p) => !cats.some((c) => c.slug === p.categorySlug)) },
      ].filter((g) => g.items.length)
    : null;
  const submitSearch = (event: any) => {
    event.preventDefault();
    const q = term.trim();
    navigate(q ? '/tim-kiem?q=' + encodeURIComponent(q) : '/danh-muc/all');
  };

  return (
    <div className="container page">
      <nav className="breadcrumb">
        <a href="/">Trang chủ</a> <span>/</span> <span>{title}</span>
      </nav>

      <section className="cat-hero">
        <div>
          <span className="cat-hero-kicker">{params.flash ? 'Ưu đãi giới hạn' : params.q ? 'Tìm kiếm' : 'Cửa hàng Việt Cam'}</span>
          <h1>{title}</h1>
          <p>{heroSub}</p>
          <div className="cat-hero-chips">
            <span><Icon name="package" size={14} /> {totalLabel}</span>
            <span><Icon name="truck" size={14} /> Giao toàn quốc</span>
            <span><Icon name="shield-check" size={14} /> Kèm quyền lợi bảo hiểm</span>
          </div>
        </div>
        {found ? (
          <span className="cat-hero-ico" aria-hidden="true">
            <CategoryIcon slug={found.slug} size={92} />
          </span>
        ) : null}
      </section>

      <div className="cat-layout">
        <aside className="cat-side">
          <div className="cat-side-card">
            <h3>Danh mục</h3>
            <ul>
              <li>
                <a className={!params.category || params.category === 'all' ? 'on' : ''} href="/danh-muc/all">
                  <span>Tất cả sản phẩm</span>
                  {allCount ? <em>{allCount}</em> : null}
                </a>
              </li>
              {cats.map((c) => (
                <li key={c.slug}>
                  <a className={params.category === c.slug ? 'on' : ''} href={'/danh-muc/' + c.slug}>
                    <span>{c.name}</span>
                    {c.productCount ? <em>{c.productCount}</em> : null}
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div className="cat-help">
            <Icon name="headset" size={26} />
            <strong>Cần tư vấn chọn gạo?</strong>
            <p>Đặt số lượng lớn, giá sỉ hoặc hỏi về sản phẩm giá liên hệ.</p>
            <a className="btn btn-gold btn-sm" href={HOTLINE_HREF}>
              <Icon name="phone" size={14} /> {BRAND.hotline}
            </a>
            {ZALO_HREF ? <a className="cat-help-zalo" href={ZALO_HREF} target="_blank" rel="noopener">Nhắn Zalo</a> : null}
          </div>
        </aside>

        <div className="cat-main">
          <div className="cat-toolbar">
            <form className="cat-search" onSubmit={submitSearch} role="search">
              <Icon name="search" size={16} />
              <input
                type="search"
                placeholder="Tìm gạo theo tên…"
                aria-label="Tìm sản phẩm"
                value={term}
                onChange={(event: any) => setTerm(event.target.value)}
              />
            </form>
            <span className="cat-count">{totalLabel}</span>
            <label className="cat-sort">
              <span>Sắp xếp</span>
              <select
                className="select"
                id="sort-select"
                value={sort}
                onChange={(event: any) => navigate(buildHash({ sort: event.target.value }))}
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {items.length && items.every((p) => p.contactPrice) ? null : (
          <div className="cat-prices">
            {PRICE_FILTERS.map((filter) => {
              const active = minPrice === filter.min && maxPrice === filter.max;
              return (
                <button
                  key={filter.key || 'all'}
                  type="button"
                  className={'ck-chip' + (active ? ' on' : '')}
                  data-price={filter.key}
                  data-min={filter.min}
                  data-max={filter.max}
                  onClick={() => navigate(buildHash({ minPrice: filter.min, maxPrice: filter.max }))}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>
          )}

          <div id="catalog-grid" className="cat-grid">
            {items.length && grouped ? (
              <div className="cat-groups">
                {grouped.map((g) => (
                  <section className="cat-group" key={g.slug} id={'nhom-' + g.slug}>
                    <header>
                      <h2>{g.name}</h2>
                      <span>{g.items.length + ' sản phẩm'}</span>
                      <a className="link" href={'/danh-muc/' + g.slug}>
                        Xem danh mục <Icon name="chevron-right" size={14} />
                      </a>
                    </header>
                    <ProductGrid items={g.items} />
                  </section>
                ))}
              </div>
            ) : items.length ? (
              <ProductGrid items={items} />
            ) : params.flash ? (
              <EmptyState
                icon="zap"
                title="Hiện chưa có chương trình Flash Sale"
                sub="Flash Sale diễn ra theo khung giờ, số lượng có hạn. Quay lại sau hoặc xem các sản phẩm đang bán."
                action={
                  <a className="btn btn-outline btn-sm" href="/danh-muc/all">
                    Xem tất cả sản phẩm
                  </a>
                }
              />
            ) : (
              <EmptyState
                icon="search-x"
                title="Không tìm thấy sản phẩm"
                sub="Thử từ khoá khác hoặc bỏ bộ lọc giá."
                action={
                  <a className="btn btn-outline btn-sm" href="/danh-muc/all">
                    Xem tất cả sản phẩm
                  </a>
                }
              />
            )}
          </div>

          <div className="center" style={{ marginTop: 22 }}>
            {hasMore ? (
              <button className="btn btn-ghost" id="load-more" data-page={page} disabled={loadingMore} onClick={loadMore} type="button">
                {loadingMore ? 'Đang tải…' : 'Xem thêm sản phẩm'}
              </button>
            ) : items.length ? (
              <p className="tiny muted">{'Bạn đã xem hết ' + items.length + ' sản phẩm'}</p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
