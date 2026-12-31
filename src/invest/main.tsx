// Entry website Việt Cam Đầu Tư. Nạp bởi invest.html (server/invest-page.js chọn trang theo tên miền).
import { interceptLinks } from '../lib/router.ts';
import { BASE, InvestApp } from './app.tsx';
import { SHOP } from './parts.tsx';

interceptLinks((path) => (BASE ? path === BASE || path.startsWith(BASE + '/') : true));

// Link rất cũ của web gạo dạng vietcam360.vn/#/… — máy chủ không thấy phần sau dấu #.
if (!BASE && location.hash.startsWith('#/')) location.replace(SHOP + location.hash.slice(1));

const container = document.getElementById('root');
if (container) ReactDOM.createRoot(container).render(<InvestApp />);
