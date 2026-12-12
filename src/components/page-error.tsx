import { EmptyState } from './empty-state.tsx';

export interface PageErrorProps {
  message: string;
  title?: string;
  action?: any;
  maxWidth?: number;
}

/** Same card the previous renderer showed when a route threw. */
export function PageError({ message, title = 'Không tải được nội dung', action, maxWidth = 560 }: PageErrorProps) {
  return (
    <div className="container page">
      <div className="card" style={{ maxWidth, margin: '32px auto' }}>
        <EmptyState
          icon="alert-triangle"
          title={title}
          sub={message}
          action={
            action || (
              <button className="btn btn-ghost" type="button" onClick={() => location.reload()}>
                Tải lại trang
              </button>
            )
          }
        />
      </div>
    </div>
  );
}
