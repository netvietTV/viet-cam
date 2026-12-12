export interface LoadingRowProps {
  text?: string;
}

export function LoadingRow({ text = 'Đang tải…' }: LoadingRowProps) {
  return (
    <div className="container page">
      <div className="loading-row">
        <div className="spinner"></div>
        {text}
      </div>
    </div>
  );
}
