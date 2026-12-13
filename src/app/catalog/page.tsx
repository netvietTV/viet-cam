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

interface CatalogBundle {
  list: ProductListResponse;
  categories: Category[];
}

export default function CatalogPage({ params, query }: PageProps) {
  const sort = query.sort || 'popular';
  const minPrice = query.minPrice || '';
  const maxPrice = query.maxPrice || '';

  const { data, error, loading } = useLoad<CatalogBundle>(async () => {
    const [list, categories] = await Promise.all([
      fetchProducts({
        page: 1,
        pageSize: CATALOG_PAGE_SIZE,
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
  }, [params.category, params.q, params.flash, sort, minPrice, maxPrice]);

  const [page, setPage] = React.useState(1);
  const [extra, setExtra] = React.useState<Product[]>([]);
  const [moreOverride, setMoreOverride] = React.useState<boolean | null>(null);
  const [loadingMore, setLoadingMore] = React.useState(false);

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
        pageSize: CATALOG_PAGE_SIZE,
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

  return (
    <div className="container page">
      <nav className="breadcrumb">
        <a href="/">Trang chủ</a> <span>/</span> <span>{title}</span>
      </nav>
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          <p className="tiny muted" style={{ marginTop: 4 }}>
            {data.list.total
              ? totalLabel + ' · Sản phẩm do Việt Cam trực tiếp phân phối'
              : totalLabel + ' · Danh mục đang được cập nhật'}
          </p>
        </div>
        <div className="row" style={{ gap: 10 }}>
          <label className="tiny muted" htmlFor="sort-select">
            Sắp xếp
          </label>
          <select
            className="select"
            id="sort-select"
            style={{ width: 'auto', padding: '9px 12px' }}
            value={sort}
            onChange={(event: any) => navigate(buildHash({ sort: event.target.value }))}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {PRICE_FILTERS.map((filter) => {
          const active = minPrice === filter.min && maxPrice === filter.max;
          return (
            <button
              key={filter.key || 'all'}
              type="button"
              className={'chip ' + (active ? 'chip-red' : 'chip-grey')}
              data-price={filter.key}
              data-min={filter.min}
              data-max={filter.max}
              style={{ cursor: 'pointer', padding: '7px 12px' }}
              onClick={() => navigate(buildHash({ minPrice: filter.min, maxPrice: filter.max }))}
            >
              {filter.label}
            </button>
          );
        })}
      </div>

      <div id="catalog-grid">
        {items.length ? (
          <ProductGrid items={items} />
        ) : (
          params.flash ? (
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
          ) : <EmptyState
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
  );
}
