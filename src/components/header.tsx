import { Icon } from './icon.tsx';
import { useStore } from '../hooks/use-store.ts';
import { useLoad } from '../hooks/use-load.ts';
import { getSession, logout, subscribeSession } from '../features/auth/store.ts';
import { cartCount, subscribeCart } from '../features/cart/store.ts';
import { toast } from '../features/toast/store.ts';
import { api } from '../lib/api.ts';
import { initials, navigate, refreshApp } from '../lib/format.ts';
import { money } from '../lib/money.ts';
import { BRAND } from '../lib/brand.ts';
import { BrandLockup } from './brand-logo.tsx';
import type { Category, Product, ProductListResponse } from '../types/index.ts';

function navKey(path: string): string {
  if (path.indexOf('/danh-muc/') === 0) return 'cat:' + path.slice('/danh-muc/'.length);
  if (path === '/flash-sale') return 'flash';
  if (path.indexOf('/affiliate') === 0) return 'affiliate';
  if (path === '' || path === '/') return 'home';
  return '';
}

function TopbarAuth() {
  const session = useStore(subscribeSession, getSession);
  const user = session.user;

  const onLogout = (event: any) => {
    event.preventDefault();
    logout();
    toast('Đã đăng xuất', '');
    if (location.hash === '#/' || location.hash === '') refreshApp();
    else location.hash = '#/';
  };

  return (
    <div id="topbar-auth" className="topbar-user">
      {user ? (
        <>
          <span className="avatar">{initials(user.name)}</span>
          <a href="#/tai-khoan">{user.name}</a>
          <span className="topbar-divider"></span>
          <a href="#/don-hang">Đơn hàng</a>
          {session.isAdmin ? (
            <>
              <span className="topbar-divider"></span>
              <a href="#/quan-tri">Quản trị</a>
            </>
          ) : null}
          <span className="topbar-divider"></span>
          <a href="#/" onClick={onLogout}>
            Đăng xuất
          </a>
        </>
      ) : (
        <>
          <a href="#/dang-nhap">Đăng nhập</a>
          <span className="topbar-divider"></span>
          <a href="#/dang-nhap">Đăng ký</a>
        </>
      )}
    </div>
  );
}

function SearchBox() {
  const [term, setTerm] = React.useState('');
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
    navigate(query ? '#/tim-kiem?q=' + encodeURIComponent(query) : '#/');
  };

  const openSuggestion = (id: string) => {
    setOpen(false);
    setTerm('');
    navigate('#/san-pham/' + encodeURIComponent(id));
  };

  return (
    <div className="search-wrap" ref={wrap}>
      <form className="search-form" id="search-form" role="search" autoComplete="off" onSubmit={submit}>
        <input
          id="search-input"
          type="search"
          placeholder="Tìm sản phẩm, thương hiệu Việt Cam..."
          aria-label="Tìm kiếm sản phẩm"
          value={term}
          onChange={(event: any) => setTerm(event.target.value)}
          onFocus={() => {
            if (items && items.length) setOpen(true);
          }}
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
                  <span className="ss-price">{money(product.finalPrice)}</span>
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
        <a href="#/tim-kiem?q=ST25">gạo ST25</a>
        <a href="#/tim-kiem?q=g%E1%BA%A1o%20l%E1%BB%A9t">gạo lứt</a>
        <a href="#/tim-kiem?q=g%E1%BA%A1o%20n%E1%BA%BFp">gạo nếp</a>
        <a href="#/tim-kiem?q=Jasmine">gạo Jasmine</a>
        <a href="#/danh-muc/combo-tiet-kiem">combo tiết kiệm</a>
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

function CatNav({ path }: { path: string }) {
  const { data } = useLoad<Category[]>(() => api<{ categories: Category[] }>('/categories').then((result) => result.categories || []), []);

  const categories = data || [];
  const active = navKey(path);
  const links: NavLink[] = [
    { href: '#/', key: 'home', label: 'Trang chủ' },
    { href: '#/flash-sale', key: 'flash', label: 'Flash Sale', icon: 'zap', hot: true },
    ...categories.map((category) => ({
      href: '#/danh-muc/' + category.slug,
      key: 'cat:' + category.slug,
      label: category.name,
      icon: category.icon,
    })),
    { href: '#/affiliate', key: 'affiliate', label: 'KOC / Affiliate', icon: 'users' },
  ];

  return (
    <nav className="catnav" aria-label="Danh mục sản phẩm">
      <div className="catnav-scroll" id="catnav-scroll">
        {links.map((link) => {
          const className = [link.hot ? 'hot' : '', link.key === active ? 'active' : ''].filter(Boolean).join(' ');
          return (
            <a key={link.key} href={link.href} data-nav={link.key} className={className || undefined}>
              {link.icon ? <Icon name={link.icon} size={14} /> : null}
              {link.label}
            </a>
          );
        })}
      </div>
    </nav>
  );
}

function CartButton() {
  const count = useStore(subscribeCart, cartCount);
  return (
    <a className="cart-btn" href="#/gio-hang" aria-label="Giỏ hàng">
      <Icon name="shopping-cart" size={19} />
      <span className="label">Giỏ hàng</span>
      <span className="cart-count" id="cart-count">
        {count}
      </span>
    </a>
  );
}

export function Header({ path }: { path: string }) {
  return (
    <>
      <div className="topbar">
        <div className="container">
          <ul className="topbar-links">
            <li>
              <a href="#/affiliate">Kênh KOC &amp; Cộng tác viên</a>
            </li>
            <li>
              <a href="#/trang/ve-chung-toi">Về Việt Cam</a>
            </li>
            <li>
              <a href="#/trang/tro-giup">Trung tâm trợ giúp</a>
            </li>
            <li>
              <a href="#/trang/van-chuyen">Vận chuyển</a>
            </li>
          </ul>
          <div className="topbar-right">
            {BRAND.hotline ? (
              <a className="topbar-hot" href={'tel:' + BRAND.hotline.replace(/\s/g, '')}>
                <Icon name="phone-call" size={13} />
                <span className="text">{BRAND.hotline}</span>
              </a>
            ) : (
              <a className="topbar-hot" href="#/trang/lien-he">
                <Icon name="mail" size={13} />
                <span className="text">Liên hệ 8h–17h30</span>
              </a>
            )}
            <span className="topbar-divider"></span>
            <TopbarAuth />
          </div>
        </div>
      </div>

      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="#" aria-label={BRAND.wordmark + ' — về trang chủ'}>
            <BrandLockup size={30} />
          </a>

          <SearchBox />

          <div className="header-actions">
            <a className="icon-btn" href="#/tai-khoan" aria-label="Tài khoản của tôi">
              <Icon name="user" size={18} />
            </a>
            <CartButton />
          </div>
        </div>
      </header>

      <CatNav path={path} />
    </>
  );
}
