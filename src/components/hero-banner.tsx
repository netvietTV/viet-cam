// Banner trang chủ: slide lớn (ảnh nền phủ kín khung, chữ trên lớp phủ tối) + 2 thẻ nhỏ bên phải.
// Dùng chung cho trang chủ và phần xem trước ở /admin/banner, để admin thấy đúng như khách thấy.

import { Icon } from './icon.tsx';
import { HERO_INTERVAL_MS, HERO_SLIDES } from '../constants/home-content.ts';
import type { Banner } from '../types/index.ts';

/** Banner mặc định khi API chưa có dữ liệu (bản cũ / lỗi mạng) — giữ trang chủ không trống. */
export const FALLBACK_HERO: Banner[] = HERO_SLIDES.map((slide, index) => ({
  id: 'fallback-' + index,
  placement: 'hero',
  eyebrow: slide.eyebrow,
  title: slide.title,
  sub: slide.sub,
  image: slide.image,
  tone: 'red',
  icon: '',
  cta: slide.cta.map((cta) => ({ label: cta.label, href: cta.href })),
}));

export const FALLBACK_SIDE: Banner[] = [
  { id: 'fallback-side-1', placement: 'side', eyebrow: '', title: 'Flash Sale mỗi ngày', sub: 'Giảm tới 62% — số lượng có hạn', image: '', tone: 'red', icon: 'zap', cta: [{ label: 'Săn ngay', href: '/flash-sale' }] },
  { id: 'fallback-side-2', placement: 'side', eyebrow: '', title: 'KOC & Cộng tác viên', sub: 'Hoa hồng tới 12% mỗi đơn hàng', image: '', tone: 'green', icon: 'trending-up', cta: [{ label: 'Tham gia miễn phí', href: '/affiliate' }] },
];

interface HeroBannerProps {
  hero: Banner[];
  side: Banner[];
  /** Xem trước trong admin: không tự chuyển slide, chặn bấm link. */
  preview?: boolean;
  /** Slide đang mở (xem trước một slide cụ thể). */
  activeIndex?: number;
}

function reducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (_) {
    return false;
  }
}

export function HeroBanner({ hero, side, preview = false, activeIndex }: HeroBannerProps) {
  const slides = hero.length ? hero : FALLBACK_HERO;
  const [slide, setSlide] = React.useState(0);
  const [paused, setPaused] = React.useState(false);
  const [cycle, setCycle] = React.useState(0);
  const current = activeIndex !== undefined ? Math.min(activeIndex, slides.length - 1) : Math.min(slide, slides.length - 1);

  React.useEffect(() => {
    if (preview || paused || slides.length < 2 || reducedMotion()) return undefined;
    const timer = setInterval(() => setSlide((index) => (index + 1) % slides.length), HERO_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [preview, paused, slides.length, cycle]);

  const go = (index: number) => {
    setSlide((index + slides.length) % slides.length);
    setCycle((value) => value + 1);
  };

  const block = preview ? (event: any) => event.preventDefault() : undefined;

  return (
    <div className={'hero-grid' + (side.length ? '' : ' no-side')}>
      <div
        className="hero-main"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
        aria-roledescription="carousel"
      >
        {slides.map((item, index) => (
          <div
            key={item.id}
            className={'hero-slide' + (index === current ? ' active' : '') + (item.image ? '' : ' no-image')}
            data-slide={index}
            aria-hidden={index === current ? undefined : true}
          >
            {item.image ? <img className="hero-bg" src={item.image} alt="" loading={index === 0 ? 'eager' : 'lazy'} /> : null}
            <div className="hero-copy">
              {item.eyebrow ? (
                <span className="hero-eyebrow">
                  <span className="dot"></span>
                  {item.eyebrow}
                </span>
              ) : null}
              {index === 0 ? <h1 className="hero-title">{item.title}</h1> : <h2 className="hero-title">{item.title}</h2>}
              {item.sub ? <p className="hero-sub">{item.sub}</p> : null}
              {item.cta.length ? (
                <div className="hero-cta">
                  {item.cta.map((cta, ctaIndex) => (
                    <a
                      key={cta.label + ctaIndex}
                      className={ctaIndex === 0 ? 'btn' : 'btn hero-btn-outline'}
                      href={cta.href}
                      tabIndex={index === current ? undefined : -1}
                      onClick={block}
                    >
                      {cta.label}
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ))}
        {slides.length > 1 ? (
          <>
            <button type="button" className="hero-arrow prev" aria-label="Banner trước" onClick={() => go(current - 1)}>
              <Icon name="chevron-left" size={20} />
            </button>
            <button type="button" className="hero-arrow next" aria-label="Banner sau" onClick={() => go(current + 1)}>
              <Icon name="chevron-right" size={20} />
            </button>
            <div className="hero-dots">
              {slides.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  data-dot={index}
                  className={index === current ? 'active' : undefined}
                  aria-label={'Banner ' + (index + 1)}
                  onClick={() => go(index)}
                ></button>
              ))}
            </div>
          </>
        ) : null}
      </div>
      {side.length ? (
        <div className="hero-side">
          {side.map((card) => {
            const link = card.cta[0];
            return (
              <a key={card.id} className={'side-card ' + (card.tone || 'red')} href={link ? link.href : '#'} onClick={block}>
                {card.image ? <img className="side-bg" src={card.image} alt="" loading="lazy" /> : null}
                <h3>{card.title}</h3>
                {card.sub ? <p>{card.sub}</p> : null}
                {link ? (
                  <span className="go">
                    {link.label} <Icon name="arrow-right" size={14} />
                  </span>
                ) : null}
                {card.icon ? <Icon name={card.icon} size={84} className="side-ico" /> : null}
              </a>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
