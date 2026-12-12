// Entry của trang quản trị (/admin). Nạp bởi admin.html — trang bán hàng không tải file này.

import { setTokenStorageKey } from '../lib/api.ts';
import { toast } from '../features/toast/store.ts';
import { interceptLinks } from '../lib/router.ts';
import { AdminApp } from './app.tsx';

// Phiên đăng nhập quản trị lưu riêng, không dùng chung với phiên mua hàng.
setTokenStorageKey('vietcam.admin.token');

window.addEventListener('error', (event: any) => {
  toast('Có lỗi xảy ra: ' + (event.message || 'không xác định'), 'err');
});

// Link trong /admin chuyển trang không tải lại; link ra cửa hàng tải trang bình thường.
interceptLinks((path) => path === '/admin' || path.startsWith('/admin/'));

const container = document.getElementById('root');
if (container) ReactDOM.createRoot(container).render(<AdminApp />);
