import { fetchNavInfo } from '../services/catalog.ts';
import type { NavInfo } from '../services/catalog.ts';
import { Icon } from './icon.tsx';
import { shortVnd, useCreditInsurance } from './credit-insurance.tsx';
import { useStore } from '../hooks/use-store.ts';
import { useLoad } from '../hooks/use-load.ts';
import { getSession, logout, subscribeSession } from '../features/auth/store.ts';
import { cartCount, subscribeCart } from '../features/cart/store.ts';
import { toast } from '../features/toast/store.ts';
import { api } from '../lib/api.ts';
import { navigate, refreshApp } from '../lib/format.ts';
import { ContactPrice } from '../features/pricing/wholesale.tsx';
import { UserAvatar } from './avatar.tsx';
import { money } from '../lib/money.ts';
import { BRAND } from '../lib/brand.ts';
import { BrandLockup } from './brand-logo.tsx';
import type { Category, Product, ProductListResponse } from '../types/index.ts';

function navKey(path: string): string {
  if (path.indexOf('/danh-muc/') === 0) return 'cat:' + path.slice('/danh-muc/'.length);
  if (path === '/flash-sale') return 'flash';
  if (path.indexOf('/affiliate') === 0) return 'affiliate';
  if (path.indexOf('/tin-tuc') === 0) return 'news';
  if (path.indexOf('/dai-ly') === 0 || path.indexOf('/dang-ky-dai-ly') === 0 || path.indexOf('/yeu-cau-bao-gia') === 0 || path.indexOf('/dang-ky-cong-no') === 0 || path.indexOf('/bao-gia') === 0) return 'dealers';
  if (path === '' || path === '/') return 'home';
  return '';
}

/** Menu tài khoản trên header (cạnh giỏ hàng): avatar + tên, mở danh sách lối tắt. Chưa đăng nhập → nút Đăng nhập. */
function AccountMenu({ path }: { path: string }) {
  const session = useStore(subscribeSession, getSession);
  const user = session.user;
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => setOpen(false), [path]);
  React.useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!user) {
    return (
      <a className="acct-btn" id="acct-login" href="/dang-nhap">
        <span className="acct-ico"><Icon name="circle-user-round" size={24} /></span>
        <span className="acct-text"><small>Đăng nhập</small><b>Tài khoản</b></span>
      </a>
    );
  }

  const onLogout = () => {
    setOpen(false);
    logout();
    toast('Đã đăng xuất', '');
    navigate('/');
  };
  const first = (user.name || '').trim().split(/\s+/).pop() || user.name;
  const links: { href: string; label: string; icon: string }[] = [
    { href: '/tai-khoan', label: 'Tài khoản của tôi', icon: 'user-round' },
    { href: '/don-hang', label: 'Đơn hàng của tôi', icon: 'package' },
    { href: '/bao-gia', label: 'Báo giá của tôi', icon: 'file-text' },
    { href: '/dang-ky-cong-no', label: 'Mua hàng công nợ', icon: 'wallet' },
  ];
  if (session.isAdmin || session.isStaff) links.push({ href: '/admin', label: 'Trang quản trị', icon: 'layout-dashboard' });

  return (
    <div className="acct" ref={ref} id="topbar-auth">
      <button
        type="button"
        className="acct-btn"
        id="acct-btn"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="acct-menu"
        onClick={() => setOpen((value) => !value)}
      >
        <UserAvatar user={user} size={34} className="acct-av" />
        <span className="acct-text"><small>Xin chào,</small><b title={user.name}>{first}</b></span>
        <Icon name="chevron-down" size={15} className={'acct-caret' + (open ? ' up' : '')} />
      </button>
      <div className="acct-menu" id="acct-menu" hidden={!open}>
        <a className="acct-head" href="/tai-khoan">
          <UserAvatar user={user} size={42} />
          <span><b>{user.name}</b><small>{user.email}</small></span>
        </a>
        {links.map((link) => (
          <a key={link.href} href={link.href}>
            <Icon name={link.icon} size={16} />
            {link.label}
          </a>
        ))}
        <button type="button" className="acct-out" id="acct-logout" onClick={onLogout}>
          <Icon name="log-out" size={16} />
          Đăng xuất
        </button>
      </div>
    </div>
  );
}

/** Từ khóa gợi ý chạy trong ô tìm kiếm (tên dòng gạo đang bán). */
const SEARCH_HINTS = ['Gạo ST25', 'Gạo Nàng Hoa 9', 'Gạo lứt Jasmine', 'Gạo Tím Than', 'Gạo nếp', 'Tấm thơm', 'Gạo Japonica', 'Gạo ST24'];
const SEARCH_PLACEHOLDER = 'Tìm sản phẩm, thương hiệu Việt Cam...';

/** Placeholder tự gõ – xóa lần lượt từng từ khóa; dừng khi ô đang được dùng. */
function useTypingHint(paused: boolean): string {
  const [text, setText] = React.useState('');
  React.useEffect(() => {
    if (paused) { setText(''); return; }
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let word = 0;
    let len = 0;
    let deleting = false;
    let timer: any = 0;
    const tick = () => {
      if (document.hidden) { timer = setTimeout(tick, 1000); return; }
      const target = SEARCH_HINTS[word];
      if (reduce) {
        setText(target);
        word = (word + 1) % SEARCH_HINTS.length;
        timer = setTimeout(tick, 3000);
        return;
      }
      if (!deleting) {
        len += 1;
        setText(target.slice(0, len));
        if (len >= target.length) { deleting = true; timer = setTimeout(tick, 1600); return; }
        timer = setTimeout(tick, 85);
      } else {
        len -= 1;
        setText(target.slice(0, len));
        if (len <= 0) { deleting = false; word = (word + 1) % SEARCH_HINTS.length; timer = setTimeout(tick, 400); return; }
        timer = setTimeout(tick, 40);
      }
    };
    timer = setTimeout(tick, 1200);
    return () => clearTimeout(timer);
  }, [paused]);
  return text;
}

function SearchBox() {
  const [term, setTerm] = React.useState('');
  const [focused, setFocused] = React.useState(false);
  const hint = useTypingHint(focused || term.length > 0);
  const [items, setItems] = React.useState<Product[] | null>(null);
  const [open, setOpen] = React.useState(false);
  const wrap = React.useRef<any>(null);

  React.useEffect(() => {
    const query = term.trim();
    if (query.length < 2) {
      setItems(null);
      setOpen(false);
      return;
    }
    const handle = setTimeout(async () => {
      try {
        const data = await api<ProductListResponse>('/products?q=' + encodeURIComponent(query) + '&pageSize=5');
        setItems(data.items || []);
        setOpen(true);
      } catch (_) {
        setOpen(false);
      }
    }, 260);
    return () => clearTimeout(handle);
  }, [term]);

  React.useEffect(() => {
    const onDocumentClick = (event: any) => {
      if (!wrap.current || !wrap.current.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event: any) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onDocumentClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const submit = (event: any) => {
    event.preventDefault();
    const query = term.trim();
    setOpen(false);
    navigate(query ? '/tim-kiem?q=' + encodeURIComponent(query) : '/');
  };

  const openSuggestion = (id: string) => {
    setOpen(false);
    setTerm('');
    navigate('/san-pham/' + encodeURIComponent(id));
  };

  return (
    <div className="search-wrap" ref={wrap}>
      <form className="search-form" id="search-form" role="search" autoComplete="off" onSubmit={submit}>
        <input
          id="search-input"
          type="search"
          placeholder={hint || SEARCH_PLACEHOLDER}
          aria-label="Tìm kiếm sản phẩm"
          value={term}
          onChange={(event: any) => setTerm(event.target.value)}
          onFocus={() => {
            setFocused(true);
            if (items && items.length) setOpen(true);
          }}
          onBlur={() => setFocused(false)}
        />
        <button type="submit" aria-label="Tìm kiếm">
          <Icon name="search" size={19} />
        </button>
      </form>
      <div className={'search-suggest' + (open ? ' open' : '')} id="search-suggest">
        {open && items
          ? items.length
            ? items.map((product) => (
                <button key={product.id} type="button" onClick={() => openSuggestion(product.id)}>
                  <img src={product.thumb} alt="" width={38} height={38} loading="lazy" />
                  <span>{product.name}</span>
                  <span className="ss-price">{product.contactPrice ? <ContactPrice id={product.id} /> : money(product.finalPrice)}</span>
                </button>
              ))
            : (
                <div style={{ padding: 14 }} className="tiny muted">
                  Không tìm thấy sản phẩm phù hợp
                </div>
              )
          : null}
      </div>
      <div className="search-hints">
        {/* Chỉ gợi ý từ khoá có sản phẩm thật — tránh dẫn khách tới trang "không tìm thấy" */}
        <a href="/tim-kiem?q=ST25">Gạo ST25</a>
        <a href="/tim-kiem?q=N%C3%A0ng%20Hoa">Nàng Hoa 9</a>
        <a href="/tim-kiem?q=T%C3%ADm%20Than">Gạo Tím Than</a>
        <a href="/bao-hiem">Mua gạo tặng bảo hiểm</a>
      </div>
    </div>
  );
}

interface NavLink {
  href: string;
  key: string;
  label: string;
  icon?: string;
  hot?: boolean;
}

const MOBILE_NAV = '(max-width: 860px)';

/**
 * Menu danh mục.
 * - Máy tính: hiện các mục vừa đủ một hàng, phần còn lại gom vào "Xem thêm ▾" (đo độ rộng thật của
 *   từng mục trong một hàng ẩn, tính lại khi đổi kích thước cửa sổ / tải xong font).
 * - Điện thoại: một hàng vuốt ngang, có vệt mờ ở mép và tự cuộn tới mục đang xem.
 * - Nhóm "Tin tức / Đại lý" (không phải danh mục sản phẩm) luôn ghim ở bên phải, ngăn bằng vạch,
 *   không bao giờ bị gom vào "Xem thêm".
 */
const ASIDE_LINKS: NavLink[] = [
  { href: '/tin-tuc', key: 'news', label: 'Tin tức', icon: 'newspaper' },
];

/** Menu "Đại lý ▾": hệ thống đại lý, đăng ký hợp tác, mua sỉ / báo giá. Liên kết luôn có trong DOM (ẩn bằng
 *  thuộc tính hidden) để công cụ tìm kiếm vẫn thấy khi trang đã chạy JavaScript. */
const PARTNER_MENU: { href: string; label: string; icon: string; hint: string; auth?: boolean }[] = [
  { href: '/dai-ly', label: 'Hệ thống đại lý', icon: 'map-pinned', hint: 'Tìm điểm bán gạo Việt Cam gần bạn' },
  { href: '/dang-ky-dai-ly', label: 'Đăng ký đại lý, nhà phân phối', icon: 'handshake', hint: 'Gửi hồ sơ hợp tác trực tuyến' },
  { href: '/yeu-cau-bao-gia', label: 'Mua sỉ – Yêu cầu báo giá', icon: 'file-text', hint: 'Báo giá cho đơn số lượng lớn' },
  { href: '/dang-ky-cong-no', label: 'Đăng ký mua hàng công nợ', icon: 'wallet', hint: 'Hồ sơ xét duyệt hạn mức, thời hạn thanh toán' },
  { href: '/bao-gia', label: 'Báo giá của tôi', icon: 'inbox', hint: 'Xem và xác nhận báo giá', auth: true },
];

function PartnerMenu({ path, active }: { path: string; active: boolean }) {
  const session = useStore(subscribeSession, getSession);
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => setOpen(false), [path]);
  React.useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  // Quyền lợi bảo hiểm theo hạn mức công nợ: chỉ tải khi mở menu lần đầu.
  const [seen, setSeen] = React.useState(false);
  React.useEffect(() => { if (open) setSeen(true); }, [open]);
  const insurance = useCreditInsurance(seen);
  const items = PARTNER_MENU.filter((item) => !item.auth || session.user);
  const clean = path.replace(/\/+$/, '') || '/';
  return (
    <div className="catnav-more catnav-partner" ref={ref}>
      <button
        type="button"
        id="catnav-partner-btn"
        className={active ? 'active' : undefined}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="catnav-partner-menu"
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="store" size={14} />
        <span>Đại lý</span>
        <Icon name="chevron-down" size={14} className={'catnav-caret' + (open ? ' up' : '')} />
      </button>
      <div className="catnav-menu catnav-partner-menu" id="catnav-partner-menu" hidden={!open}>
        {items.map((item) => (
          <a key={item.href} href={item.href} className={clean === item.href || clean.indexOf(item.href + '/') === 0 ? 'active' : undefined}>
            <Icon name={item.icon} size={16} />
            <span>
              <b>{item.label}</b>
              {item.href === '/dang-ky-cong-no' && insurance ? (
                <small className="catnav-ins">
                  <em><Icon name="shield-check" size={12} /> {'Bảo hiểm đến ' + shortVnd(insurance.topAmount)}</em>
                  {'Hạn mức duyệt từ ' + shortVnd(insurance.minLimit)}
                </small>
              ) : <small>{item.hint}</small>}
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}

function CatNav({ path }: { path: string }) {
  const { data: nav } = useLoad<NavInfo>(() => fetchNavInfo(), []);
  const data = nav ? nav.categories || [] : null;

  const active = navKey(path);
  // Chỉ hiện danh mục đang có sản phẩm (vẫn giữ danh mục khách đang xem để không mất vệt "đang chọn").
  const categories = (data || []).filter((c) => c.slug !== 'all' && ((c.productCount || 0) > 0 || active === 'cat:' + c.slug));
  // Mục Flash Sale chỉ hiện khi có chương trình đang chạy hoặc sắp diễn ra (hoặc khách đang ở trang Flash Sale).
  const showFlash = !!(nav && nav.flash && (nav.flash.live || nav.flash.upcoming)) || active === 'flash';
  const links: NavLink[] = [
    { href: '/', key: 'home', label: 'Trang chủ' },
    { href: '/danh-muc/all', key: 'cat:all', label: 'Tất cả sản phẩm', icon: 'layout-grid' },
    ...(showFlash ? [{ href: '/flash-sale', key: 'flash', label: 'Flash Sale', icon: 'zap', hot: true }] : []),
    ...categories.map((category) => ({
      href: '/danh-muc/' + category.slug,
      key: 'cat:' + category.slug,
      label: category.name,
      icon: category.icon,
    })),
    { href: '/affiliate', key: 'affiliate', label: 'KOC / Affiliate', icon: 'users' },
  ];

  const innerRef = React.useRef<HTMLDivElement | null>(null);
  const mainRef = React.useRef<HTMLDivElement | null>(null);
  const measureRef = React.useRef<HTMLDivElement | null>(null);
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const moreRef = React.useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = React.useState(links.length);
  const [moreOpen, setMoreOpen] = React.useState(false);
  const [edges, setEdges] = React.useState({ left: false, right: false });

  const recompute = React.useCallback(() => {
    const main = mainRef.current;
    const measure = measureRef.current;
    if (!main || !measure) return;
    if (window.matchMedia(MOBILE_NAV).matches) {
      setVisible(links.length);
      return;
    }
    const items = Array.from(measure.children) as HTMLElement[];
    const moreWidth = items.length ? items[items.length - 1].offsetWidth : 0; // phần tử cuối = nút "Xem thêm"
    const widths = items.slice(0, -1).map((item) => item.offsetWidth + 4); // + gap
    const available = main.clientWidth;
    const total = widths.reduce((sum, width) => sum + width, 0);
    if (total <= available) {
      setVisible(links.length);
      return;
    }
    let used = moreWidth;
    let count = 0;
    while (count < widths.length && used + widths[count] <= available) used += widths[count++];
    setVisible(Math.max(1, count));
  }, [links.length]);

  React.useLayoutEffect(() => {
    recompute();
  }, [recompute, data]);

  React.useEffect(() => {
    const inner = mainRef.current;
    if (!inner) return;
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => recompute()) : null;
    if (observer) observer.observe(inner);
    window.addEventListener('resize', recompute);
    if ((document as any).fonts && (document as any).fonts.ready) (document as any).fonts.ready.then(recompute);
    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener('resize', recompute);
    };
  }, [recompute]);

  // Điện thoại: vệt mờ ở mép còn nội dung + cuộn mục đang xem vào giữa.
  const updateEdges = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }, []);

  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const current = el.querySelector('a.active') as HTMLElement | null;
    if (current && el.scrollWidth > el.clientWidth) {
      el.scrollTo({ left: current.offsetLeft - (el.clientWidth - current.offsetWidth) / 2, behavior: 'smooth' });
    }
    updateEdges();
  }, [active, visible, data, updateEdges]);

  React.useEffect(() => setMoreOpen(false), [path]);

  React.useEffect(() => {
    if (!moreOpen) return;
    const onDown = (event: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) setMoreOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreOpen]);

  const renderLink = (link: NavLink, extra = '') => {
    const className = [link.hot ? 'hot' : '', link.key === active ? 'active' : '', extra].filter(Boolean).join(' ');
    return (
      <a key={link.key} href={link.href} data-nav={link.key} className={className || undefined}>
        {link.icon ? <Icon name={link.icon} size={14} /> : null}
        {link.label}
      </a>
    );
  };

  const shown = links.slice(0, visible);
  const hidden = links.slice(visible);
  const hiddenActive = hidden.some((link) => link.key === active);

  return (
    <nav className="catnav" aria-label="Menu chính">
      <div className="catnav-inner" ref={innerRef}>
       <div className={'catnav-main' + (edges.left ? ' fade-l' : '') + (edges.right ? ' fade-r' : '')} ref={mainRef}>
        <div className="catnav-scroll" id="catnav-scroll" ref={scrollRef} onScroll={updateEdges}>
          {shown.map((link) => renderLink(link))}
        </div>
        {hidden.length ? (
          <div className="catnav-more" ref={moreRef}>
            <button
              type="button"
              id="catnav-more-btn"
              className={hiddenActive ? 'active' : undefined}
              aria-haspopup="true"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((value) => !value)}
            >
              <Icon name="layout-grid" size={14} />
              Xem thêm
              <Icon name="chevron-down" size={14} className={'catnav-caret' + (moreOpen ? ' up' : '')} />
            </button>
            {moreOpen ? <div className="catnav-menu" role="menu">{hidden.map((link) => renderLink(link))}</div> : null}
          </div>
        ) : null}
        <div className="catnav-measure" ref={measureRef} aria-hidden="true">
          {links.map((link) => renderLink(link))}
          <button type="button" tabIndex={-1}>
            <Icon name="layout-grid" size={14} />
            Xem thêm
            <Icon name="chevron-down" size={14} />
          </button>
        </div>
       </div>
        <div className="catnav-aside">
          {ASIDE_LINKS.map((link) => renderLink(link))}
          <PartnerMenu path={path} active={active === 'dealers'} />
        </div>
      </div>
    </nav>
  );
}

function CartButton() {
  const count = useStore(subscribeCart, cartCount);
  return (
    <a className="cart-btn" href="/gio-hang" aria-label={'Giỏ hàng, ' + count + ' sản phẩm'}>
      <span className="cart-ico">
        <Icon name="shopping-cart" size={22} />
        <span key={count} className={'cart-count' + (count ? '' : ' is-zero')} id="cart-count" aria-hidden="true">
          {count > 99 ? '99+' : count}
        </span>
      </span>
      <span className="label">Giỏ hàng</span>
    </a>
  );
}

export function Header({ path }: { path: string }) {
  return (
    <>
      <div className="topbar">
        <div className="container">
          <div className="topbar-left">
            {BRAND.hotline ? (
              <a className="topbar-hot" href={'tel:' + BRAND.hotline.replace(/\s/g, '')}>
                <Icon name="phone-call" size={13} />
                <span>{'Hotline ' + BRAND.hotline}</span>
              </a>
            ) : (
              <a className="topbar-hot" href="/lien-he">
                <Icon name="mail" size={13} />
                <span>Liên hệ</span>
              </a>
            )}
            <a className="topbar-help" href="/tro-giup">
              <Icon name="circle-help" size={13} />
              <span>Trợ giúp</span>
            </a>
          </div>
          <ul className="topbar-links">
            <li><a href="/yeu-cau-bao-gia">Mua sỉ – Báo giá</a></li>
            <li><a href="/dang-ky-dai-ly">Đăng ký đại lý</a></li>
            <li className="tb-md"><a href="/affiliate">KOC &amp; Cộng tác viên</a></li>
            <li className="tb-md"><a href="/gioi-thieu">Về Việt Cam</a></li>
          </ul>
        </div>
      </div>

      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="/" aria-label={BRAND.wordmark + ' — về trang chủ'}>
            <BrandLockup size={30} />
          </a>

          <SearchBox />

          <div className="header-actions">
            <AccountMenu path={path} />
            <CartButton />
          </div>
        </div>
      </header>

      {/* Trang Tài khoản đã có menu riêng bên trái → không hiện thanh danh mục cho gọn. */}
      {path === '/tai-khoan' || path.indexOf('/tai-khoan/') === 0 ? null : <CatNav path={path} />}
    </>
  );
}
