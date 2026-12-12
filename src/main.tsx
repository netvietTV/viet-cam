// Entry của trang bán hàng. Trang quản trị là ứng dụng riêng: /admin (src/admin/main.tsx).

import { RootLayout } from './app/layout.tsx';
import { toast } from './features/toast/store.ts';
import { interceptLinks, migrateHashUrl } from './lib/router.ts';

window.addEventListener('error', (event: any) => {
  toast('Có lỗi xảy ra: ' + (event.message || 'không xác định'), 'err');
});

// Link cũ "/#/..." (đã chia sẻ, QR đã in) → đường dẫn mới; khu quản trị cũ → /admin.
migrateHashUrl();
if (location.pathname === '/quan-tri') {
  const module = new URLSearchParams(location.search).get('m');
  location.replace('/admin' + (module && module !== 'dashboard' ? '/' + module : ''));
}

// Link nội bộ chuyển trang không tải lại; link sang /admin tải trang quản trị bình thường.
interceptLinks((path) => path !== '/admin' && !path.startsWith('/admin/'));

const container = document.getElementById('root');

if (container) {
  ReactDOM.createRoot(container).render(<RootLayout />);
}
