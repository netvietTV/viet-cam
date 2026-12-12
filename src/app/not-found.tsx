import { EmptyState } from '../components/empty-state.tsx';

export default function NotFoundPage() {
  return (
    <div className="container page">
      <div className="card">
        <EmptyState
          icon="compass"
          title="Không tìm thấy trang"
          sub="Đường dẫn bạn mở không tồn tại trên Việt Cam."
          action={
            <a className="btn" href="#/">
              Về trang chủ
            </a>
          }
        />
      </div>
    </div>
  );
}
