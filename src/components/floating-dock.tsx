// Nút nổi trên mọi trang cửa hàng: góc phải dưới là chat Zalo + gọi hotline;
// góc trái dưới là nút "Mua gạo tặng bảo hiểm".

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
    <>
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
    </div>
    {/* Nút bảo hiểm nằm góc trái dưới, tách khỏi cụm liên hệ bên phải */}
    <InsuranceFab path={path} />
    </>
  );
}
