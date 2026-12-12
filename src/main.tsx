// Entry point (replaces src/app.js). Mounts the App Router layout into #root.

import { RootLayout } from './app/layout.tsx';
import { toast } from './features/toast/store.ts';

window.addEventListener('error', (event: any) => {
  toast('Có lỗi xảy ra: ' + (event.message || 'không xác định'), 'err');
});

const container = document.getElementById('root');

if (container) {
  ReactDOM.createRoot(container).render(<RootLayout />);
}
