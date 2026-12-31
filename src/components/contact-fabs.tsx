// Nút nổi lên đầu trang, chat Zalo, gọi hotline: dùng chung cho cửa hàng (floating-dock.tsx) và website đầu tư.
import { Icon } from './icon.tsx';
import { BRAND, ZALO_HREF } from '../lib/brand.ts';

function ZaloMark() {
  return (
    <svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true">
      <text x="24" y="30" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontSize="16.5" fontWeight="800" fill="currentColor">Zalo</text>
    </svg>
  );
}

/** Nút "Lên đầu trang": chỉ hiện khi khách đã cuộn xuống quá 500px. */
function BackToTop() {
  const [show, setShow] = React.useState(false);
  React.useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setShow(window.scrollY > 500));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);
  const toTop = () => {
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  };
  return (
    <button
      type="button"
      className={'fab-top' + (show ? ' show' : '')}
      onClick={toTop}
      aria-label="Lên đầu trang"
      tabIndex={show ? 0 : -1}
      aria-hidden={!show}
    >
      <Icon name="arrow-up" size={20} />
      <span className="fab-tip">Lên đầu trang</span>
    </button>
  );
}

export function ContactFabs({ phone = BRAND.hotline }: { phone?: string }) {
  return (
    <div className="fab-contacts">
      <BackToTop />
      {ZALO_HREF ? (
        <a className="fab-c fab-zalo" href={ZALO_HREF} target="_blank" rel="noopener" aria-label={'Chat Zalo với Việt Cam (' + BRAND.hotline + ')'}>
          <ZaloMark />
          <span className="fab-tip">Chat Zalo</span>
        </a>
      ) : null}
      <a className="fab-c fab-call" href={'tel:' + phone.replace(/[^\d+]/g, '')} aria-label={'Gọi hotline ' + phone}>
        <Icon name="phone-call" size={24} />
        <span className="fab-tip">Gọi {phone}</span>
      </a>
    </div>
  );
}
