// Thẻ bài viết dùng chung: trang Tin tức, bài liên quan, khối "Bài viết mới" ở trang chủ.

import { Icon } from '../../components/icon.tsx';
import type { PostCard } from '../../types/index.ts';

export function postDate(seconds: number | null): string {
  if (!seconds) return '';
  const date = new Date(seconds * 1000);
  return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Ảnh đại diện; bài chưa có ảnh → khung màu thương hiệu kèm biểu tượng (không để ô trống). */
export function PostCover({ post, eager = false }: { post: PostCard; eager?: boolean }) {
  if (post.cover) {
    return (
      <div className="post-cover">
        <img src={post.cover} alt={post.coverAlt || post.title} loading={eager ? 'eager' : 'lazy'} />
      </div>
    );
  }
  return (
    <div className="post-cover post-cover-empty" aria-hidden="true">
      <Icon name="wheat" size={34} />
    </div>
  );
}

export function PostCardView({ post }: { post: PostCard }) {
  return (
    <article className="post-card card">
      <a href={'/tin-tuc/' + post.slug} className="post-card-link" aria-label={post.title}>
        <PostCover post={post} />
      </a>
      <div className="post-card-body">
        {post.categoryName ? (
          <a className="blog-cat" href={'/tin-tuc/chuyen-muc/' + post.category}>
            {post.categoryName}
          </a>
        ) : null}
        <h3>
          <a href={'/tin-tuc/' + post.slug}>{post.title}</a>
        </h3>
        <p>{post.excerpt}</p>
        <span className="blog-meta">
          <Icon name="calendar" size={13} /> {postDate(post.publishedAt)} <span aria-hidden="true">·</span>{' '}
          <Icon name="clock" size={13} /> {post.readingMinutes} phút đọc
        </span>
      </div>
    </article>
  );
}
