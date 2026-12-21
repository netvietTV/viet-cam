// /bao-hiem/giay-chung-nhan/:code — Giấy chứng nhận bảo hiểm "Bảo hiểm Sức khỏe toàn diện" của một suất,
// trình bày theo mẫu Bảo Minh Bến Nghé (Việt Cam là Bên mua bảo hiểm), điền thông tin người được bảo hiểm.
// Dữ liệu: GET /api/insurance/policies/:code/certificate — chỉ chủ suất xem được (có số CCCD đầy đủ).
// Trang hiển thị toàn màn hình (layout.tsx bỏ header/footer); nút "In / Lưu PDF" dùng hộp in của trình duyệt (khổ A4).
// Nút "Tải file Word": điền mẫu Word gốc của Bảo Minh (public/files/mau-giay-chung-nhan-bao-minh.docx) ngay trên
// trình duyệt — thông tin cá nhân không gửi thêm đi đâu.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { BmBenefitsTable, BmSummary, BmWaitingTable } from '../../components/bao-minh-rules.tsx';
import {
  BM_BUYER, BM_CLAUSES, BM_INSURER, BM_INTRO, BM_RULE_DECISION, BM_WAITING_NOTE,
} from '../../constants/bao-minh-certificate.ts';
import { useStore } from '../../hooks/use-store.ts';
import { getSession, subscribeSession } from '../../features/auth/store.ts';
import { get, errorMessage } from '../../lib/api.ts';
import { escapeXml, fillDocxTemplate, saveBlob } from '../../lib/docx-fill.ts';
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

/** '1990-05-20' → '20/05/1990'; không có ngày sinh → năm sinh suy ra từ CCCD. */
function dobText(c: Certificate): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(c.insured.dob || '');
  if (m) return m[3] + '/' + m[2] + '/' + m[1];
  return c.insured.birthYear ? 'Năm ' + c.insured.birthYear : '—';
}

const WORD_TEMPLATE = '/files/mau-giay-chung-nhan-bao-minh.docx';

function relationText(c: Certificate): string {
  return c.insured.relation === 'relative' ? 'Người thân của khách hàng mua gạo Việt Cam' : 'Khách hàng mua gạo Việt Cam';
}

/** Giấy chứng nhận dạng Word: mẫu gốc Bảo Minh Bến Nghé + thông tin của suất, thêm dòng "Số: <mã suất>" dưới tiêu đề. */
async function downloadWord(c: Certificate): Promise<void> {
  const i = c.insured;
  const blob = await fillDocxTemplate(
    WORD_TEMPLATE,
    {
      'HoTenNĐBH': i.name.toUpperCase(),
      'NgaySinhNĐBH': dobText(c),
      'SoCCCD/HochieuNĐBH': i.idNumber || '',
      'GioiTinhBMBH': i.gender || '',
      'MoiquanhevoiBMBH': relationText(c),
      'DienThoaiNĐBH': i.phone || '',
      'EmailNĐBH': i.email || '',
      'NgayBatDauThoiHanBH': formatDate(c.startAt, true),
      'NgayKetThucThoiHanBH': formatDate(c.endAt, true),
      'NgayCap': formatDate(c.issuedAt),
    },
    (xml) => {
      const title = 'SỨC KHỎE TOÀN DIỆN</w:t></w:r></w:p>';
      const at = xml.indexOf(title);
      if (at < 0) return xml;
      const no = '<w:p><w:pPr><w:jc w:val="center"/></w:pPr>'
        + '<w:r><w:rPr><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr><w:t xml:space="preserve">Số: </w:t></w:r>'
        + '<w:r><w:rPr><w:b/><w:bCs/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr><w:t>' + escapeXml(c.code) + '</w:t></w:r></w:p>';
      return xml.slice(0, at + title.length) + no + xml.slice(at + title.length);
    },
  );
  saveBlob(blob, 'Giay-chung-nhan-bao-hiem-' + c.code + '.docx');
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="gcn-row">
      <span>{label}</span>
      {strong ? <b>{value || '—'}</b> : <span>{value || '—'}</span>}
    </div>
  );
}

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

  const insured = cert.insured;
  const relation = relationText(cert);
  let n = 7;
  return (
    <div className="gcn-wrap">
      {bar}
      {cert.status === 'expired' ? <p className="gcn-flag no-print">Suất bảo hiểm này đã hết thời hạn bảo hiểm ({formatDate(cert.endAt)}).</p> : null}
      <div id="gcn">
        <article className="gcn-page">
          <header className="gcn-head">
            <img src="/images/bao-minh/logo-gcn.jpg" alt="Bảo Minh" width={52} height={62} />
            <div>
              <h1>GIẤY CHỨNG NHẬN BẢO HIỂM<br />BẢO HIỂM SỨC KHỎE TOÀN DIỆN</h1>
              <p className="gcn-no">Số: <b>{cert.code}</b></p>
            </div>
          </header>
          <p className="gcn-intro">{BM_INTRO}</p>

          <h2><span>1.</span> CÔNG TY BẢO HIỂM</h2>
          <div className="gcn-grid">
            <Row label="Công Ty Bảo Hiểm:" value={BM_INSURER.name} strong />
            <Row label="Địa chỉ:" value={BM_INSURER.address} />
            <Row label="Mã số thuế:" value={BM_INSURER.taxCode} />
            <div className="gcn-row gcn-3">
              <span>Hotline:</span><span>{BM_INSURER.hotline}</span>
              <span>Điện thoại: {BM_INSURER.phone}</span>
              <span>Email: {BM_INSURER.email}</span>
            </div>
          </div>

          <h2><span>2.</span> BÊN MUA BẢO HIỂM</h2>
          <div className="gcn-grid">
            <Row label="Họ và tên:" value={BM_BUYER.name} strong />
            <Row label="Địa chỉ:" value={BM_BUYER.address} />
            <Row label="Mã số thuế:" value={BM_BUYER.taxCode} />
          </div>

          <h2><span>3.</span> NGƯỜI ĐƯỢC BẢO HIỂM</h2>
          <div className="gcn-grid" id="gcn-insured">
            <Row label="Họ và tên:" value={insured.name.toUpperCase()} strong />
            <div className="gcn-two">
              <Row label="Ngày sinh:" value={dobText(cert)} />
              <Row label="Số CCCD/Hộ chiếu:" value={insured.idNumber} />
              <Row label="Giới tính:" value={insured.gender} />
              <Row label="Mối quan hệ với BMBH:" value={relation} />
              <Row label="Số điện thoại:" value={insured.phone} />
              <Row label="Email:" value={insured.email} />
            </div>
          </div>

          <h2><span>4.</span> THỜI HẠN BẢO HIỂM</h2>
          <p className="gcn-p" id="gcn-term">Từ <b>{formatDate(cert.startAt, true)}</b> đến <b>{formatDate(cert.endAt, true)}</b></p>

          <h2><span>5.</span> SỐ TIỀN BẢO HIỂM</h2>
          <BmBenefitsTable />

          <h2><span>6.</span> QUY TẮC BẢO HIỂM</h2>
          <p className="gcn-p">{BM_RULE_DECISION}</p>

          <h2><span>7.</span> THỜI GIAN CHỜ</h2>
          <p className="gcn-p">{BM_WAITING_NOTE}</p>
          <BmWaitingTable />

          {BM_CLAUSES.map((c) => {
            n += 1;
            return (
              <section key={c.h} className="gcn-clause">
                <h2><span>{n + '.'}</span> {c.h}{c.inline ? <em>: {c.inline}</em> : null}</h2>
                {(c.p || []).map((p) => <p className="gcn-p" key={p.slice(0, 30)}>{p}</p>)}
                {c.list ? <ul className="gcn-p">{c.list.map((x) => <li key={x}>{x}</li>)}</ul> : null}
              </section>
            );
          })}

          <footer className="gcn-sign">
            <p>Ngày cấp: <b>{formatDate(cert.issuedAt)}</b></p>
            <p className="gcn-co">{BM_INSURER.name}</p>
          </footer>
        </article>

        <article className="gcn-page gcn-break">
          <h1 className="gcn-sum-title">TÓM TẮT QUY TẮC<br />BẢO HIỂM SỨC KHỎE TOÀN DIỆN</h1>
          <BmSummary />
        </article>
      </div>
    </div>
  );
}
