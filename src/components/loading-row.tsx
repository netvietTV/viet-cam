export interface LoadingRowProps {
  text?: string;
  /** 'dark' = đặt trên nền tối (trang /bao-hiem). */
  tone?: 'light' | 'dark';
}

/** Hạt gạo xoay quanh logo Việt Cam — dùng chung cho mọi trạng thái đang tải. */
export function Loader({ text = 'Đang tải…', tone = 'light' }: LoadingRowProps) {
  return (
    <div className={'loading-row vc-loader' + (tone === 'dark' ? ' dark' : '')} role="status" aria-live="polite">
      <div className="vc-loader-mark" aria-hidden="true">
        <span className="vc-loader-orbit">
          <i /><i /><i /><i /><i /><i /><i /><i />
        </span>
        <img src="/images/logo-mark.webp" alt="" width={46} height={46} />
      </div>
      <span className="vc-loader-text">{text}</span>
    </div>
  );
}

export function LoadingRow({ text = 'Đang tải…', tone = 'light' }: LoadingRowProps) {
  return (
    <div className="container page">
      <Loader text={text} tone={tone} />
    </div>
  );
}
