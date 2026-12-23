import { BRAND, LOGO_RATIO, LOGO_URL, MARK_RATIO, MARK_URL } from '../lib/brand.ts';

/**
 * Mark (kim cương vàng + toà nhà + ruộng lúa) — file cắt sẵn từ logo chính thức.
 * `tile` bọc mark trong ô trắng bo góc để dùng được trên nền tối (header, footer).
 */
export function BrandMark({ size = 34, tile = false }: { size?: number; tile?: boolean }) {
  const mark = (
    <span className="vc-mark" style={{ width: size }} aria-hidden="true">
      <img src={MARK_URL} alt="" width={MARK_RATIO.width} height={MARK_RATIO.height} />
    </span>
  );
  return tile ? <span className="vc-mark-tile">{mark}</span> : mark;
}

/** Mark + wordmark chữ + tagline: bản lockup gọn dùng trên nền tối. */
export function BrandLockup({
  size = 30,
  className = '',
  showTagline = true,
}: {
  size?: number;
  className?: string;
  showTagline?: boolean;
}) {
  return (
    <span className={'vc-lockup ' + className}>
      <BrandMark size={size} tile />
      <span className="vc-lockup-text">
        <span className="vc-wordmark">{BRAND.wordmark}</span>
        {showTagline ? <span className="vc-lockup-tag">{BRAND.tagline}</span> : null}
      </span>
    </span>
  );
}

/** Logo chính thức nguyên bản (mark + wordmark + tagline) — dùng trên nền sáng. */
export function BrandFull({ width = 200, className = '' }: { width?: number; className?: string }) {
  const height = Math.round((width * LOGO_RATIO.height) / LOGO_RATIO.width);
  return (
    <img
      className={'vc-full ' + className}
      src={LOGO_URL}
      alt={BRAND.wordmark + ' — ' + BRAND.tagline}
      width={width}
      height={height}
      style={{ width }}
    />
  );
}
