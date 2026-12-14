// Cụm nút nổi góc phải dưới mọi trang cửa hàng: chat Zalo, gọi hotline và nút "Mua gạo tặng bảo hiểm".
// Xếp dọc trong một khối cố định để các nút không chồng nhau khi một nút bị ẩn.

import { Icon } from './icon.tsx';
import { InsuranceFab } from './insurance-fab.tsx';
import { BRAND, HOTLINE_HREF, ZALO_HREF } from '../lib/brand.ts';

function ZaloMark() {
  return (
    <svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true">
      <text x="24" y="30" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontSize="16.5" fontWeight="800" fill="currentColor">Zalo</text>
    </svg>
  );
}

export function FloatingDock({ path }: { path: string }) {
  return (
    <div className="fab-dock">
      <div className="fab-contacts">
        {ZALO_HREF ? (
          <a className="fab-c fab-zalo" href={ZALO_HREF} target="_blank" rel="noopener" aria-label={'Chat Zalo với Việt Cam (' + BRAND.hotline + ')'}>
            <ZaloMark />
            <span className="fab-tip">Chat Zalo</span>
          </a>
        ) : null}
        <a className="fab-c fab-call" href={HOTLINE_HREF} aria-label={'Gọi hotline ' + BRAND.hotline}>
          <Icon name="phone-call" size={24} />
          <span className="fab-tip">Gọi {BRAND.hotline}</span>
        </a>
      </div>
      <InsuranceFab path={path} />
    </div>
  );
}
