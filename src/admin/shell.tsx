// Khung trang quản trị — sidebar 14 phân hệ + topbar. Mỗi phân hệ có đường dẫn riêng
// (/admin, /admin/san-pham, /admin/don-hang?status=pending…) để deep-link được.
// Nội dung từng phân hệ nằm ở src/features/admin/*.

import { Icon } from '../components/icon.tsx';
import { BrandMark } from '../components/brand-logo.tsx';
import { logout } from '../features/auth/store.ts';
import { BRAND } from '../lib/brand.ts';
import { navigate } from '../lib/router.ts';
import { DashboardModule } from '../features/admin/dashboard.tsx';
import { ProductsModule } from '../features/admin/products.tsx';
import { InventoryModule } from '../features/admin/inventory.tsx';
import { OrdersModule } from '../features/admin/orders.tsx';
import { CustomersModule } from '../features/admin/customers.tsx';
import { ShippingModule } from '../features/admin/shipping.tsx';
import { MarketingModule } from '../features/admin/marketing.tsx';
import { ContentModule } from '../features/admin/content.tsx';
import { AgentsModule } from '../features/admin/agents.tsx';
import { ProgramsModule } from '../features/admin/programs.tsx';
import { QrModule } from '../features/admin/qr.tsx';
import { PremiumsModule } from '../features/admin/premiums.tsx';
import { ReconciliationModule } from '../features/admin/reconciliation.tsx';
import { ReportsModule } from '../features/admin/reports.tsx';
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
    render: (query) => <OrdersModule initialStatus={query.status || ''} />,
  },
  { key: 'khach-hang', label: 'Khách hàng', icon: 'users', group: 'Bán hàng', render: () => <CustomersModule /> },
  { key: 'van-chuyen', label: 'Vận chuyển', icon: 'truck', group: 'Bán hàng', render: () => <ShippingModule /> },
  { key: 'marketing', label: 'Marketing', icon: 'megaphone', group: 'Tăng trưởng', render: () => <MarketingModule /> },
  { key: 'noi-dung', label: 'Nội dung', icon: 'file-text', group: 'Tăng trưởng', render: () => <ContentModule /> },
  { key: 'dai-ly', label: 'Đại lý & KOC', icon: 'handshake', group: 'Tăng trưởng', render: () => <AgentsModule /> },
  { key: 'chuong-trinh', label: 'Chương trình bảo hiểm', icon: 'shield', group: 'Bảo hiểm', render: () => <ProgramsModule /> },
  { key: 'qr', label: 'QR & suất bảo hiểm', icon: 'qr-code', group: 'Bảo hiểm', render: () => <QrModule /> },
  { key: 'phi-bao-hiem', label: 'Phí bảo hiểm', icon: 'receipt', group: 'Bảo hiểm', render: () => <PremiumsModule /> },
  { key: 'doi-soat', label: 'Đối soát', icon: 'scale', group: 'Tài chính', render: () => <ReconciliationModule /> },
  { key: 'bao-cao', label: 'Báo cáo', icon: 'table', group: 'Tài chính', render: () => <ReportsModule /> },
];

const GROUPS = ['Tổng quan', 'Bán hàng', 'Tăng trưởng', 'Bảo hiểm', 'Tài chính'];

export function moduleHref(key: string): string {
  return key === 'dashboard' ? '/admin' : '/admin/' + key;
}

export function isModuleKey(key: string): boolean {
  return MODULES.some((module) => module.key === key);
}

interface ShellProps {
  moduleKey: string;
  query: Record<string, string>;
  user: PublicUser | null;
}

export function AdminShell({ moduleKey, query, user }: ShellProps) {
  const currentKey = isModuleKey(moduleKey) ? moduleKey : 'dashboard';
  const current = MODULES.find((module) => module.key === currentKey) || MODULES[0];

  const onLogout = () => {
    logout();
    navigate('/admin/login');
  };

  return (
    <div className="adm-shell">
      <aside className="adm-side">
        <div className="adm-brand">
          <BrandMark size={30} tile />
          <div>
            <b>{BRAND.name}</b>
            <span>Admin console</span>
          </div>
        </div>

        <div className="adm-nav-wrap">
          {GROUPS.map((group) => {
            const items = MODULES.filter((module) => module.group === group);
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

      <div className="adm-main">
        <header className="adm-top">
          <div>
            <h1>{current.label}</h1>
            <div className="crumb">
              {'Quản trị · ' + current.group + ' · ' + (user ? user.email : 'quản trị viên')}
            </div>
          </div>
          <div className="adm-toolbar">
            <a className="btn btn-ghost btn-sm" href="/" target="_blank" rel="noopener">
              <Icon name="external-link" size={14} /> Cửa hàng
            </a>
          </div>
        </header>

        <div className="adm-body" id={'view-' + current.key}>
          {current.render(query)}
        </div>
      </div>
    </div>
  );
}
