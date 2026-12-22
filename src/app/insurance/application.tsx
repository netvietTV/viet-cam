// /bao-hiem/ban-yeu-cau/:code — Bản yêu cầu bảo hiểm (mẫu IE_1 của Bảo Minh) khách đã ký khi đăng ký bằng QR bao bì.
// Dữ liệu: GET /api/insurance/policies/:code/application — chỉ chính tài khoản đã đăng ký xem được (có số CCCD đầy đủ).
// Trình duyệt điền lại mẫu Word (public/files/ban-yeu-cau-bao-hiem-bao-minh.docx), hiển thị ngay trên trang và cho tải về.
// Trang toàn màn hình như giấy chứng nhận (layout.tsx bỏ header/footer).

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { DocxViewer } from '../../components/docx-viewer.tsx';
import { useStore } from '../../hooks/use-store.ts';
import { getSession, subscribeSession } from '../../features/auth/store.ts';
import { get, errorMessage } from '../../lib/api.ts';
import { fillStoredApplicationDocx, type StoredApplicationLike } from '../../lib/bao-minh-application.ts';
import { saveBlob } from '../../lib/docx-fill.ts';
import { setSeo } from '../../lib/seo.ts';
import type { PageProps } from '../../types/index.ts';

interface StoredApplicationResponse {
  code: string;
  status: string;
  programName: string;
  durationDays: number;
  startAt: number;
  signedAt: number;
  data: StoredApplicationLike;
}

export default function ApplicationPage({ params }: PageProps) {
  const code = String(params.code || '').toUpperCase();
  const session = useStore(subscribeSession, getSession);
  const [blob, setBlob] = React.useState<Blob | null>(null);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    setSeo({ title: 'Bản yêu cầu bảo hiểm ' + code, noindex: true });
  }, [code]);

  React.useEffect(() => {
    if (!session.loaded || !session.user) return;
    let alive = true;
    setError('');
    setBlob(null);
    get<{ application: StoredApplicationResponse }>('/insurance/policies/' + encodeURIComponent(code) + '/application')
      .then((r) => fillStoredApplicationDocx(r.application.data, {
        code: r.application.code,
        durationDays: r.application.durationDays,
        startAt: r.application.startAt,
        signedAt: r.application.signedAt,
      }))
      .then((b) => { if (alive) setBlob(b); })
      .catch((e) => { if (alive) setError(errorMessage(e)); });
    return () => { alive = false; };
  }, [code, session.loaded, session.user && session.user.id]);

  const next = '/bao-hiem/ban-yeu-cau/' + encodeURIComponent(code);
  const bar = (
    <div className="gcn-bar no-print">
      <a href="/tai-khoan?muc=bao-hiem"><Icon name="arrow-left" size={16} /> Bảo hiểm của tôi</a>
      {blob ? (
        <span className="gcn-actions">
          <a className="btn btn-ghost" href={'/bao-hiem/giay-chung-nhan/' + encodeURIComponent(code)} id="app-doc-cert">
            <Icon name="file-badge" size={16} /> Giấy chứng nhận
          </a>
          <button type="button" className="btn" id="app-doc-word" onClick={() => saveBlob(blob, 'Ban-yeu-cau-bao-hiem-' + code + '.docx')}>
            <Icon name="download" size={16} /> Tải file Word
          </button>
        </span>
      ) : null}
    </div>
  );

  if (!session.loaded) return <div className="gcn-wrap">{bar}<LoadingRow text="Đang kiểm tra đăng nhập…" /></div>;
  if (!session.user) {
    return (
      <div className="gcn-wrap">
        {bar}
        <section className="card pad gcn-msg">
          <Icon name="lock-keyhole" size={28} />
          <h1>Đăng nhập để xem Bản yêu cầu bảo hiểm</h1>
          <p>Bản yêu cầu có thông tin cá nhân nên chỉ tài khoản đã đăng ký suất này xem được.</p>
          <a className="btn" href={'/dang-nhap?next=' + encodeURIComponent(next)}>Đăng nhập</a>
        </section>
      </div>
    );
  }
  if (error) {
    return (
      <div className="gcn-wrap">
        {bar}
        <section className="card pad gcn-msg" id="app-doc-error">
          <Icon name="alert-circle" size={28} />
          <h1>Chưa xem được Bản yêu cầu bảo hiểm</h1>
          <p>{error}</p>
          <a className="btn btn-ghost" href="/tai-khoan?muc=bao-hiem">Về Bảo hiểm của tôi</a>
        </section>
      </div>
    );
  }
  if (!blob) return <div className="gcn-wrap">{bar}<LoadingRow text="Đang tạo Bản yêu cầu bảo hiểm…" /></div>;

  return (
    <div className="gcn-wrap">
      {bar}
      <DocxViewer blob={blob} id="app-doc" />
    </div>
  );
}
