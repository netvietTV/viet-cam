// Entry của trang quản trị (/admin). Nạp bởi admin.html — trang bán hàng không tải file này.

import { setAuthAudience } from '../lib/api.ts';
import { toast } from '../features/toast/store.ts';
import { interceptLinks } from '../lib/router.ts';
import { AdminApp } from './app.tsx';

// Phiên quản trị tách riêng khỏi phiên mua hàng (cookie refresh riêng, audience 'admin').
setAuthAudience('admin');

window.addEventListener('error', (event: any) => {
  toast('Có lỗi xảy ra: ' + (event.message || 'không xác định'), 'err');
});

// Link trong /admin chuyển trang không tải lại; link ra cửa hàng tải trang bình thường.
interceptLinks((path) => path === '/admin' || path.startsWith('/admin/'));

const container = document.getElementById('root');
if (container) ReactDOM.createRoot(container).render(<AdminApp />);
