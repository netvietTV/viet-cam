// Cụm nút nổi góc phải dưới trên mọi trang cửa hàng, từ trên xuống:
// nút lên đầu trang (hiện khi đã cuộn xuống), chat Zalo, gọi hotline, nút "Mua gạo tặng bảo hiểm" (thẻ quyền lợi mở phía trên).

import { ContactFabs } from './contact-fabs.tsx';
import { InsuranceFab } from './insurance-fab.tsx';

export function FloatingDock({ path }: { path: string }) {
  return (
    <div className="fab-dock">
      <ContactFabs />
      <InsuranceFab path={path} />
    </div>
  );
}
