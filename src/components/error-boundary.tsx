// Bắt lỗi render của một trang và hiện thông báo thay vì trắng màn hình.

import { PageError } from './page-error.tsx';

export class ErrorBoundary extends React.Component {
  constructor(props: any) {
    super(props);
    (this as any).state = { error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { error };
  }

  componentDidCatch(error: any) {
    console.error('[vietcam] render error: ' + String((error && error.message) || error));
  }

  render() {
    const state = (this as any).state;
    if (state && state.error) {
      return <PageError message={(state.error && state.error.message) || 'Vui lòng thử lại.'} />;
    }
    return (this as any).props.children;
  }
}
