// Khung trang quản trị — sidebar các phân hệ (lọc theo quyền của chức vụ) + topbar. Mỗi phân hệ có đường dẫn riêng
// (/admin, /admin/san-pham, /admin/don-hang?status=pending…) để deep-link được.
// Nội dung từng phân hệ nằm ở src/features/admin/*.

import { Icon } from '../components/icon.tsx';
import { BrandMark } from '../components/brand-logo.tsx';
import { AvatarEditor, UserAvatar } from '../components/avatar.tsx';
import { logout } from '../features/auth/store.ts';
import { BRAND } from '../lib/brand.ts';
import { navigate } from '../lib/router.ts';
import { NotificationBell } from './notifications.tsx';
import { DashboardModule } from '../features/admin/dashboard.tsx';
import { ProductsModule } from '../features/admin/products.tsx';
import { InventoryModule } from '../features/admin/inventory.tsx';
import { OrdersModule } from '../features/admin/orders.tsx';
import { CustomersModule } from '../features/admin/customers.tsx';
import { PartnersModule } from '../features/admin/partners.tsx';
import { PricingModule } from '../features/admin/pricing.tsx';
import { QuotationsModule } from '../features/admin/quotations.tsx';
import { CreditModule } from '../features/admin/credit.tsx';
import { PaymentSettingsModule } from '../features/admin/payments.tsx';
import { IntegrationsModule } from '../features/admin/integrations.tsx';
import { ShippingModule } from '../features/admin/shipping.tsx';
import { MarketingModule } from '../features/admin/marketing.tsx';
import { ContentModule } from '../features/admin/content.tsx';
import { PostsModule } from '../features/admin/posts.tsx';
import { QrToolModule } from '../features/admin/qr-tool.tsx';
import { AgentsModule } from '../features/admin/agents.tsx';
import { FlashSalesModule } from '../features/admin/flash-sales.tsx';
import { InsuranceRegistrationsModule } from '../features/admin/insurance-registrations.tsx';
import { ReconciliationModule } from '../features/admin/reconciliation.tsx';
import { ReportsModule } from '../features/admin/reports.tsx';
import { StaffModule } from '../features/admin/staff.tsx';
import { RolesModule } from '../features/admin/roles.tsx';
import { BannersModule } from '../features/admin/banners.tsx';
import { AuditModule } from '../features/admin/audit.tsx';
import { AssetsModule } from '../features/admin/assets.tsx';
import { InvestModule } from '../features/admin/invest.tsx';
import { BackupModule } from '../features/admin/backup.tsx';
import { getSession } from '../features/auth/store.ts';
import { canRead, permissionOf } from './perms.ts';
import type { PublicUser } from '../types/index.ts';

interface ModuleDef {
  key: string;
  label: string;
  icon: string;
  group: string;
  render: (query: Record<string, string>) => any;
}

const MODULES: ModuleDef[] = [
  { key: 'dashboard', label: 'Tổng quan', icon: 'layout-grid', group: 'Tổng quan', render: () => <DashboardModule /> },
  { key: 'san-pham', label: 'Sản phẩm', icon: 'package', group: 'Bán hàng', render: () => <ProductsModule /> },
  { key: 'ton-kho', label: 'Tồn kho', icon: 'warehouse', group: 'Bán hàng', render: () => <InventoryModule /> },
  {
    key: 'don-hang',
    label: 'Đơn hàng',
    icon: 'shopping-cart',
    group: 'Bán hàng',
    render: (query) => <OrdersModule initialStatus={query.status || ''} initialQuery={(query.q || '').slice(0, 60)} />,
  },
  { key: 'bao-gia', label: 'Yêu cầu báo giá', icon: 'file-signature', group: 'Bán hàng', render: () => <QuotationsModule /> },
  { key: 'cong-no', label: 'Công nợ', icon: 'wallet', group: 'Bán hàng', render: () => <CreditModule /> },
  { key: 'khach-hang', label: 'Khách hàng', icon: 'users', group: 'Bán hàng', render: () => <CustomersModule /> },
  { key: 'van-chuyen', label: 'Vận chuyển', icon: 'truck', group: 'Bán hàng', render: () => <ShippingModule /> },
  { key: 'marketing', label: 'Marketing', icon: 'megaphone', group: 'Tăng trưởng', render: () => <MarketingModule /> },
  { key: 'flash-sale', label: 'Flash Sale', icon: 'zap', group: 'Tăng trưởng', render: () => <FlashSalesModule /> },
  { key: 'banner', label: 'Banner trang chủ', icon: 'gallery-horizontal', group: 'Tăng trưởng', render: () => <BannersModule /> },
  { key: 'bai-viet', label: 'Bài viết', icon: 'newspaper', group: 'Tăng trưởng', render: () => <PostsModule /> },
  { key: 'tao-qr', label: 'Tạo mã QR', icon: 'scan-qr-code', group: 'Tăng trưởng', render: () => <QrToolModule /> },
  { key: 'noi-dung', label: 'Trang thông tin', icon: 'file-text', group: 'Tăng trưởng', render: () => <ContentModule /> },
  { key: 'dai-ly', label: 'Đại lý & KOC', icon: 'handshake', group: 'Tăng trưởng', render: () => <AgentsModule /> },
  { key: 'doi-tac', label: 'Hồ sơ đối tác', icon: 'file-check', group: 'Tăng trưởng', render: () => <PartnersModule /> },
  { key: 'bang-gia', label: 'Bảng giá sỉ', icon: 'tags', group: 'Tăng trưởng', render: () => <PricingModule /> },
  {
    key: 'bao-hiem',
    label: 'Đăng ký bảo hiểm',
    icon: 'shield-check',
    group: 'Bảo hiểm',
    render: (query) => <InsuranceRegistrationsModule initialQuery={(query.q || '').slice(0, 60)} />,
  },
  { key: 'doi-soat', label: 'Đối soát', icon: 'scale', group: 'Tài chính', render: () => <ReconciliationModule /> },
  { key: 'bao-cao', label: 'Báo cáo', icon: 'table', group: 'Tài chính', render: () => <ReportsModule /> },
  { key: 'dau-tu', label: 'Website đầu tư', icon: 'building-2', group: 'Đầu tư', render: (query) => <InvestModule initialTab={query.tab || ''} /> },
  { key: 'ho-so-tai-san', label: 'Hồ sơ tài sản & đầu tư', icon: 'folder-lock', group: 'Nội bộ', render: () => <AssetsModule /> },
  { key: 'nhan-vien', label: 'Nhân viên', icon: 'users-round', group: 'Hệ thống', render: () => <StaffModule /> },
  { key: 'phan-quyen', label: 'Vai trò & phân quyền', icon: 'key-round', group: 'Hệ thống', render: () => <RolesModule /> },
  { key: 'nhat-ky', label: 'Nhật ký thao tác', icon: 'scroll-text', group: 'Hệ thống', render: () => <AuditModule /> },
  { key: 'thanh-toan', label: 'Thanh toán', icon: 'landmark', group: 'Cài đặt', render: () => <PaymentSettingsModule /> },
  { key: 'tich-hop', label: 'Tích hợp API', icon: 'plug', group: 'Cài đặt', render: () => <IntegrationsModule /> },
  { key: 'sao-luu', label: 'Sao lưu dữ liệu', icon: 'database-backup', group: 'Hệ thống', render: () => <BackupModule /> },
];

const GROUPS = ['Tổng quan', 'Bán hàng', 'Tăng trưởng', 'Bảo hiểm', 'Tài chính', 'Đầu tư', 'Nội bộ', 'Hệ thống', 'Cài đặt'];

export function moduleHref(key: string): string {
  return key === 'dashboard' ? '/admin' : '/admin/' + key;
}

const LEGACY_KEYS: Record<string, string> = { 'chuong-trinh': 'bao-hiem', qr: 'bao-hiem', 'phi-bao-hiem': 'bao-hiem' };

export function isModuleKey(key: string): boolean {
  return MODULES.some((module) => module.key === key);
}

interface ShellProps {
  moduleKey: string;
  query: Record<string, string>;
  user: PublicUser | null;
}

/** Vị trí cuộn của menu trái — giữ qua các lần đổi phân hệ (khung được dựng lại mỗi lần điều hướng). */
let navScrollTop = 0;

/** Các mục trên thanh tab dưới đáy (điện thoại) — lấy theo thứ tự này, bỏ mục không có quyền xem. */
const TAB_KEYS = ['dashboard', 'don-hang', 'san-pham', 'khach-hang', 'bao-gia', 'bao-cao'];

/**
 * Trên điện thoại, bảng dữ liệu hiện thành từng thẻ: mỗi ô cần biết tên cột của nó.
 * Gắn data-label = tiêu đề cột cho mọi ô (kể cả dòng thêm sau khi tải thêm / lọc). Bảng có class tbl-keep giữ dạng bảng.
 */
function labelTableCells(root: HTMLElement) {
  root.querySelectorAll('table.tbl:not(.tbl-keep)').forEach((table: any) => {
    const headRow = table.querySelector(':scope > thead > tr:last-child');
    if (!headRow) return;
    const heads = Array.from(headRow.children).map((th: any) => (th.textContent || '').trim());
    table.querySelectorAll(':scope > tbody > tr').forEach((tr: any) => {
      let index = 0;
      for (const td of Array.from(tr.children) as any[]) {
        const span = td.colSpan || 1;
        const label = span > 1 ? '' : heads[index] || '';
        if (td.getAttribute('data-label') !== label) td.setAttribute('data-label', label);
        index += span;
      }
    });
  });
}

export function AdminShell({ moduleKey, query, user }: ShellProps) {
  // Chỉ hiện phân hệ mà chức vụ được xem. Mở thẳng link của phân hệ không có quyền → báo rõ.
  const visible = MODULES.filter((module) => canRead(module.key));
  // Link cũ của 3 mục bảo hiểm đã gộp (thông báo, bookmark) → mục "Đăng ký bảo hiểm".
  const mappedKey = LEGACY_KEYS[moduleKey] || moduleKey;
  const requestedKey = isModuleKey(mappedKey) ? mappedKey : 'dashboard';
  const allowed = canRead(requestedKey);
  const current = (allowed ? MODULES.find((module) => module.key === requestedKey) : null) || visible[0] || MODULES[0];
  const currentKey = current.key;
  const readOnly = allowed && permissionOf(currentKey) === 'r';
  const roleLabel = getSession().roleLabel || '';
  const [editAvatar, setEditAvatar] = React.useState(false);
  const navRef = React.useRef<HTMLDivElement | null>(null);
  const bodyRef = React.useRef<HTMLDivElement | null>(null);
  const [menuOpen, setMenuOpen] = React.useState(false);

  // Ngăn kéo menu (điện thoại): đóng khi đổi phân hệ, bấm Esc; khoá cuộn trang phía sau khi đang mở.
  React.useEffect(() => { setMenuOpen(false); }, [currentKey]);
  React.useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('adm-lock');
    return () => { document.removeEventListener('keydown', onKey); document.body.classList.remove('adm-lock'); };
  }, [menuOpen]);

  // Gắn tên cột cho các ô bảng (dạng thẻ trên điện thoại), theo dõi cả các dòng được vẽ thêm.
  React.useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    let frame = 0;
    const run = () => { frame = 0; labelTableCells(body); };
    run();
    const observer = new MutationObserver(() => { if (!frame) frame = requestAnimationFrame(run); });
    observer.observe(body, { childList: true, subtree: true });
    return () => { observer.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, [currentKey]);

  const tabs = TAB_KEYS.map((key) => visible.find((module) => module.key === key)).filter(Boolean).slice(0, 4) as ModuleDef[];
  const tabActive = tabs.some((module) => module.key === currentKey);

  // Khôi phục vị trí cuộn menu, rồi chỉ cuộn thêm nếu mục đang chọn bị khuất.
  React.useLayoutEffect(() => {
    const wrap = navRef.current;
    if (!wrap) return;
    wrap.scrollTop = navScrollTop;
    const active = wrap.querySelector('a.active') as HTMLElement | null;
    if (active) {
      const top = active.offsetTop - wrap.offsetTop;
      if (top < wrap.scrollTop || top + active.offsetHeight > wrap.scrollTop + wrap.clientHeight) {
        wrap.scrollTop = Math.max(0, top - wrap.clientHeight / 2);
        navScrollTop = wrap.scrollTop;
      }
    }
  }, [currentKey]);

  const onLogout = () => {
    logout();
    navigate('/admin/login');
  };

  return (
    <div className={'adm-shell' + (menuOpen ? ' menu-open' : '')}>
      <aside className="adm-side" id="adm-side" aria-label="Menu quản trị">
        <div className="adm-brand">
          <BrandMark size={30} tile />
          <div>
            <b>{BRAND.name}</b>
            <span>Admin console</span>
          </div>
          <button type="button" className="adm-side-close" aria-label="Đóng menu" onClick={() => setMenuOpen(false)}>
            <Icon name="x" size={18} />
          </button>
        </div>

        <div className="adm-nav-wrap" ref={navRef} onScroll={(event: any) => { navScrollTop = event.currentTarget.scrollTop; }}>
          {GROUPS.map((group) => {
            const items = visible.filter((module) => module.group === group);
            if (!items.length) return null;
            return (
              <React.Fragment key={group}>
                <div className="adm-nav-label">{group}</div>
                <nav className="adm-nav">
                  {items.map((module) => (
                    <a
                      key={module.key}
                      id={'nav-' + module.key}
                      href={moduleHref(module.key)}
                      className={module.key === currentKey ? 'active' : undefined}
                    >
                      <Icon name={module.icon} size={15} />
                      {module.label}
                    </a>
                  ))}
                </nav>
              </React.Fragment>
            );
          })}
        </div>

        <div className="adm-side-foot">
          <a href="/" target="_blank" rel="noopener">
            <Icon name="store" size={15} /> Xem cửa hàng
          </a>
          <button type="button" id="admin-logout" onClick={onLogout}>
            <Icon name="log-out" size={15} /> Đăng xuất
          </button>
        </div>
      </aside>
      <div className="adm-scrim" aria-hidden="true" onClick={() => setMenuOpen(false)} />

      <div className="adm-main">
        <header className="adm-top">
          <div className="adm-top-title">
            <button
              type="button"
              className="adm-menu-btn"
              id="adm-menu-btn"
              aria-label="Mở menu"
              aria-controls="adm-side"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <Icon name="menu" size={20} />
            </button>
            <div>
            <h1>{current.label}</h1>
            <div className="crumb">
              {'Quản trị · ' + current.group + ' · ' + (user ? user.email : 'quản trị viên') + (roleLabel ? ' (' + roleLabel + ')' : '')}
            </div>
            </div>
          </div>
          <div className="adm-toolbar">
            <a className="btn btn-ghost btn-sm adm-top-store" href="/" target="_blank" rel="noopener">
              <Icon name="external-link" size={14} /> Cửa hàng
            </a>
            <NotificationBell />
            {user ? (
              <button type="button" className="adm-me" id="adm-me" onClick={() => setEditAvatar(true)} title="Đổi ảnh đại diện">
                <UserAvatar user={user} size={34} />
                <span><b>{user.name}</b><small>{roleLabel || 'Quản trị'}</small></span>
              </button>
            ) : null}
          </div>
        </header>

        <div className={'adm-body' + (readOnly ? ' adm-ro' : '')} id={'view-' + current.key} ref={bodyRef}>
          {!allowed ? (
            <div className="adm-readonly" role="alert" id="adm-denied">
              <Icon name="lock" size={14} /> Tài khoản của bạn không có quyền truy cập mục này. Đang hiển thị “{current.label}”.
            </div>
          ) : readOnly ? (
            <div className="adm-readonly" id="adm-readonly">
              <Icon name="eye" size={14} /> Chế độ chỉ xem — chức vụ của bạn không được thay đổi dữ liệu ở mục này.
            </div>
          ) : null}
          {!visible.length ? (
            <p>Tài khoản chưa được cấp quyền nào. Vui lòng liên hệ quản trị viên.</p>
          ) : (
            current.render(query)
          )}
        </div>
      </div>
      {tabs.length ? (
        <nav className="adm-tabbar" aria-label="Mục chính">
          {tabs.map((module) => (
            <a key={module.key} href={moduleHref(module.key)} className={module.key === currentKey ? 'active' : undefined}>
              <Icon name={module.icon} size={20} />
              <span>{module.key === 'dashboard' ? 'Tổng quan' : module.label}</span>
            </a>
          ))}
          <button type="button" className={!tabActive ? 'active' : undefined} onClick={() => setMenuOpen(true)} aria-controls="adm-side" aria-expanded={menuOpen}>
            <Icon name="menu" size={20} />
            <span>{!tabActive ? current.label : 'Menu'}</span>
          </button>
        </nav>
      ) : null}
      {editAvatar && user ? <AvatarEditor user={user} onClose={() => setEditAvatar(false)} /> : null}
    </div>
  );
}
