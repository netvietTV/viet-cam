// Nội dung Giấy chứng nhận bảo hiểm Bảo Minh (mẫu Bảo Minh Bến Nghé) của một suất — dùng chung cho trang khách
// (/bao-hiem/giay-chung-nhan/:code) và trang admin "Đăng ký bảo hiểm". Kiểu in A4: styles/pages.css (.gcn-*).

import { BmBenefitsTable, BmSummary, BmWaitingTable } from './bao-minh-rules.tsx';
import {
  BM_BUYER, BM_CLAUSES, BM_INSURER, BM_INTRO, BM_RULE_DECISION, BM_WAITING_NOTE,
} from '../constants/bao-minh-certificate.ts';
import { bmDobText, bmRelationText, type BmCertificateData } from '../lib/bao-minh-word.ts';
import { formatDate } from '../lib/format.ts';

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="gcn-row">
      <span>{label}</span>
      {strong ? <b>{value || '—'}</b> : <span>{value || '—'}</span>}
    </div>
  );
}

export function CertificateDocument({ cert }: { cert: BmCertificateData }) {
  const insured = cert.insured;
  const relation = insured.relationText || bmRelationText(insured.relation);
  const dobText = bmDobText(cert);
  let n = 7;
  return (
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
            <Row label="Ngày sinh:" value={dobText} />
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
  );
}
