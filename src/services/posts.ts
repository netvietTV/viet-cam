// API bài viết công khai — /api/posts (server/routes/posts.js).

import { api } from '../lib/api.ts';
import type { PostCategory, PostDetailResponse, PostListResponse } from '../types/index.ts';

export interface PostQuery {
  page?: number;
  pageSize?: number;
  category?: string;
  tag?: string;
  q?: string;
}

export function fetchPosts(query: PostQuery = {}): Promise<PostListResponse> {
  const search = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== '' && value !== null) search.set(key, String(value));
  });
  const text = search.toString();
  return api<PostListResponse>('/posts' + (text ? '?' + text : ''));
}

export const fetchPost = (slug: string): Promise<PostDetailResponse> => api<PostDetailResponse>('/posts/' + encodeURIComponent(slug));

export const fetchPostCategories = (): Promise<{ categories: PostCategory[] }> => api<{ categories: PostCategory[] }>('/posts/categories');
