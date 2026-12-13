// Thẻ bài viết dùng chung: trang Tin tức, bài liên quan, khối "Bài viết mới" ở trang chủ.

import { Icon } from '../../components/icon.tsx';
import type { PostCard } from '../../types/index.ts';

export function postDate(seconds: number | null): string {
  if (!seconds) return '';
  const date = new Date(seconds * 1000);
  return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/**
 * Ảnh bìa tự chọn cách hiển thị theo tỉ lệ thật của ảnh:
 * - Ảnh chụp thật (đồng lúa, bữa cơm…) → phủ kín khung.
 * - Ảnh sản phẩm nền trắng (túi gạo) → hiện trọn túi trên nền kem thương hiệu, nền trắng hoà vào nền.
 */
/** Ảnh sản phẩm chụp nền trắng: 4 góc ảnh gần như trắng. Ảnh chụp thật (đồng lúa, bữa cơm…) thì không. */
function hasWhiteBackdrop(img: HTMLImageElement): boolean {
  try {
    const size = 24;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.drawImage(img, 0, 0, size, size);
    const corners = [[0, 0], [size - 1, 0], [0, size - 1], [size - 1, size - 1]];
    return corners.every(([x, y]) => {
      const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
      return r > 235 && g > 235 && b > 235;
    });
  } catch (error) {
    return false; // ảnh khác tên miền không đọc được điểm ảnh → coi như ảnh chụp, phủ kín khung
  }
}

export function CoverFrame({ src, alt, className, eager = false }: { src: string; alt: string; className: string; eager?: boolean }) {
  const [mode, setMode] = React.useState<'' | 'photo' | 'product'>('');
  const onLoad = (event: any) => {
    const img = event.currentTarget as HTMLImageElement;
    setMode(hasWhiteBackdrop(img) ? 'product' : 'photo');
  };
  return (
    <div className={className + (mode ? ' is-' + mode : '')}>
      <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} onLoad={onLoad} />
    </div>
  );
}

/** Ảnh đại diện; bài chưa có ảnh → khung màu thương hiệu kèm biểu tượng (không để ô trống). */
export function PostCover({ post, eager = false }: { post: PostCard; eager?: boolean }) {
  if (post.cover) {
    return (
      <CoverFrame className="post-cover" src={post.cover} alt={post.coverAlt || post.title} eager={eager} />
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

/** Bài dạng hàng ngang gọn: ảnh nhỏ bên trái + chuyên mục, tiêu đề, ngày (cột "Mới cập nhật"). */
export function PostListItem({ post }: { post: PostCard }) {
  return (
    <article className="post-row">
      <a href={'/tin-tuc/' + post.slug} className="post-row-thumb" aria-label={post.title} tabIndex={-1}>
        <PostCover post={post} />
      </a>
      <div className="post-row-body">
        {post.categoryName ? (
          <a className="blog-cat" href={'/tin-tuc/chuyen-muc/' + post.category}>
            {post.categoryName}
          </a>
        ) : null}
        <h3>
          <a href={'/tin-tuc/' + post.slug}>{post.title}</a>
        </h3>
        <span className="blog-meta">
          <Icon name="calendar" size={12} /> {postDate(post.publishedAt)} <span aria-hidden="true">·</span> {post.readingMinutes} phút đọc
        </span>
      </div>
    </article>
  );
}
