// Catalog API — /home, /categories, /products and product reviews.

import { api } from '../lib/api.ts';
import { CATALOG_PAGE_SIZE } from '../constants/index.ts';
import type {
  Category,
  HomeData,
  ProductDetailResponse,
  ProductListResponse,
  ProductQuery,
} from '../types/index.ts';

export const fetchHome = (): Promise<HomeData> => api<HomeData>('/home');

export interface NavInfo {
  categories: Category[];
  flash: { live: boolean; upcoming: boolean };
}

let navInfoPromise: Promise<NavInfo> | null = null;
/** Danh mục (kèm số sản phẩm đang bán) + trạng thái Flash Sale cho menu và chân trang — gọi 1 lần mỗi lượt tải trang. */
export function fetchNavInfo(): Promise<NavInfo> {
  if (!navInfoPromise) {
    navInfoPromise = api<{ categories: Category[]; flash?: { live: boolean; upcoming: boolean } }>('/categories')
      .then((data) => ({ categories: data.categories || [], flash: data.flash || { live: false, upcoming: false } }))
      .catch((error) => {
        navInfoPromise = null;
        throw error;
      });
  }
  return navInfoPromise;
}

export async function fetchCategories(): Promise<Category[]> {
  const data = await api<{ categories: Category[] }>('/categories');
  return data.categories || [];
}

export function buildProductQuery(query: ProductQuery): string {
  const search = new URLSearchParams();
  search.set('page', String(query.page));
  search.set('pageSize', String(query.pageSize || CATALOG_PAGE_SIZE));
  search.set('sort', query.sort || 'popular');
  if (query.category) search.set('category', query.category);
  if (query.q) search.set('q', query.q);
  if (query.flash) search.set('flash', '1');
  if (query.minPrice) search.set('minPrice', query.minPrice);
  if (query.maxPrice) search.set('maxPrice', query.maxPrice);
  return search.toString();
}

export const fetchProducts = (query: ProductQuery): Promise<ProductListResponse> =>
  api<ProductListResponse>('/products?' + buildProductQuery(query));

export const fetchProduct = (id: string): Promise<ProductDetailResponse> =>
  api<ProductDetailResponse>('/products/' + encodeURIComponent(id));

export const submitReview = (productId: string, body: { rating: number; content: string }): Promise<{ ok: boolean }> =>
  api<{ ok: boolean }>('/products/' + encodeURIComponent(productId) + '/reviews', { method: 'POST', body });
