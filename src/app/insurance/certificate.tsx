// /bao-hiem/giay-chung-nhan/:code — Giấy chứng nhận bảo hiểm "Bảo hiểm Sức khỏe toàn diện" của một suất,
// trình bày theo mẫu Bảo Minh Bến Nghé (Việt Cam là Bên mua bảo hiểm), điền thông tin người được bảo hiểm.
// Dữ liệu: GET /api/insurance/policies/:code/certificate — chỉ chủ suất xem được (có số CCCD đầy đủ).
// Trang hiển thị toàn màn hình (layout.tsx bỏ header/footer); nút "In / Lưu PDF" dùng hộp in của trình duyệt (khổ A4).
// Nút "Tải file Word": điền mẫu Word gốc của Bảo Minh (public/files/mau-giay-chung-nhan-bao-minh.docx) ngay trên
// trình duyệt — thông tin cá nhân không gửi thêm đi đâu.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { CertificateDocument } from '../../components/bao-minh-certificate-doc.tsx';
import { useStore } from '../../hooks/use-store.ts';
import { getSession, subscribeSession } from '../../features/auth/store.ts';
import { get, errorMessage } from '../../lib/api.ts';
import { downloadBmWord } from '../../lib/bao-minh-word.ts';
import { toast } from '../../features/toast/store.ts';
import { formatDate } from '../../lib/format.ts';
import { setSeo } from '../../lib/seo.ts';
import type { PageProps } from '../../types/index.ts';

interface Certificate {
  code: string;
  status: string;
  programName: string;
  insured: { name: string; dob: string; birthYear: number; idNumber: string; gender: string; relation: 'self' | 'relative'; phone: string; email: string };
  startAt: number;
  endAt: number;
  issuedAt: number;
}

const downloadWord = (c: Certificate): Promise<void> => downloadBmWord(c);

export default function CertificatePage({ params }: PageProps) {
  const code = String(params.code || '').toUpperCase();
  const session = useStore(subscribeSession, getSession);
  const [cert, setCert] = React.useState<Certificate | null>(null);
  const [error, setError] = React.useState('');
  const [wordBusy, setWordBusy] = React.useState(false);

  React.useEffect(() => {
    setSeo({ title: 'Giấy chứng nhận bảo hiểm ' + code, noindex: true });
  }, [code]);

  React.useEffect(() => {
    if (!session.loaded || !session.user) return;
    let alive = true;
    setError('');
    get<{ certificate: Certificate }>('/insurance/policies/' + encodeURIComponent(code) + '/certificate')
      .then((r) => { if (alive) setCert(r.certificate); })
      .catch((e) => { if (alive) setError(errorMessage(e)); });
    return () => { alive = false; };
  }, [code, session.loaded, session.user && session.user.id]);

  const next = '/bao-hiem/giay-chung-nhan/' + encodeURIComponent(code);
  const bar = (
    <div className="gcn-bar no-print">
      <a href="/tai-khoan#acc-insurance"><Icon name="arrow-left" size={16} /> Bảo hiểm của tôi</a>
      {cert ? (
        <span className="gcn-actions">
          <button
            type="button"
            className="btn btn-ghost"
            id="gcn-word"
            disabled={wordBusy}
            onClick={() => {
              setWordBusy(true);
              downloadWord(cert)
                .catch((e) => toast(errorMessage(e), 'err'))
                .finally(() => setWordBusy(false));
            }}
          >
            <Icon name="file-text" size={16} /> {wordBusy ? 'Đang tạo…' : 'Tải file Word'}
          </button>
          <button type="button" className="btn" id="gcn-print" onClick={() => window.print()}><Icon name="printer" size={16} /> In / Lưu PDF</button>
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
          <h1>Đăng nhập để xem giấy chứng nhận</h1>
          <p>Giấy chứng nhận có thông tin cá nhân của người được bảo hiểm nên chỉ chủ tài khoản đã kích hoạt suất này xem được.</p>
          <a className="btn" href={'/dang-nhap?next=' + encodeURIComponent(next)}>Đăng nhập</a>
        </section>
      </div>
    );
  }
  if (error) {
    return (
      <div className="gcn-wrap">
        {bar}
        <section className="card pad gcn-msg" id="gcn-error">
          <Icon name="alert-circle" size={28} />
          <h1>Chưa xem được giấy chứng nhận</h1>
          <p>{error}</p>
          <a className="btn btn-ghost" href="/tai-khoan#acc-insurance">Về Bảo hiểm của tôi</a>
        </section>
      </div>
    );
  }
  if (!cert) return <div className="gcn-wrap">{bar}<LoadingRow text="Đang tải giấy chứng nhận…" /></div>;

  return (
    <div className="gcn-wrap">
      {bar}
      {cert.status === 'expired' ? <p className="gcn-flag no-print">Suất bảo hiểm này đã hết thời hạn bảo hiểm ({formatDate(cert.endAt)}).</p> : null}
      <CertificateDocument cert={cert} />
    </div>
  );
}
