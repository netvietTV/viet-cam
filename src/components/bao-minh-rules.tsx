// Các khối nội dung Bảo hiểm Sức khỏe toàn diện (Bảo Minh) — dùng chung cho giấy chứng nhận và trang thể lệ.
// Nội dung lấy từ src/constants/bao-minh-certificate.ts (chép nguyên văn mẫu của Bảo Minh Bến Nghé).

import {
  BM_BENEFITS, BM_WAITING, BM_ELIGIBILITY, BM_TERM, BM_PREMIUM_TERM, BM_SCOPE_INTRO, BM_SCOPE, BM_SCOPE_NOTE,
  BM_SUMMARY_RULE, BM_EXCLUSIONS_INTRO, BM_EXCLUSIONS, BM_HONESTY, BM_DATA, BM_RULES_URL, BM_SUMMARY_NOTE,
} from '../constants/bao-minh-certificate.ts';

export function BmBenefitsTable() {
  return (
    <table className="bm-table">
      <thead><tr><th>QUYỀN LỢI BẢO HIỂM</th><th>SỐ TIỀN BẢO HIỂM</th></tr></thead>
      <tbody>{BM_BENEFITS.map((b) => <tr key={b.key}><td>{b.label}</td><td className="bm-num">{b.amount}</td></tr>)}</tbody>
    </table>
  );
}

export function BmWaitingTable() {
  return (
    <table className="bm-table">
      <thead><tr><th>Rủi ro được bảo hiểm</th><th>Thời gian chờ</th></tr></thead>
      <tbody>{BM_WAITING.map(([risk, wait]) => <tr key={risk}><td>{risk}</td><td>{wait}</td></tr>)}</tbody>
    </table>
  );
}

function Basis({ part }: { part: { h: string; list: string[] } }) {
  return (
    <div>
      <b>{part.h}</b>
      <ul>{part.list.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

/** Bảng "Phạm vi và quyền lợi bảo hiểm" chi tiết (quyền lợi A/B/C và cơ sở bồi thường). */
export function BmScopeTable() {
  return (
    <table className="bm-table bm-scope">
      <thead><tr><th>QUYỀN LỢI BẢO HIỂM</th><th colSpan={2}>CƠ SỞ BỒI THƯỜNG</th></tr></thead>
      {BM_SCOPE.map((group) => (
        <tbody key={group.title}>
          <tr className="bm-group"><th scope="rowgroup">{group.title}</th><td colSpan={2}>{group.limit}</td></tr>
          {group.rows.map((row) => (
            <tr key={row.risk}>
              <td>{row.risk}</td>
              {row.basis ? (
                <td colSpan={2}>{row.basis}</td>
              ) : (
                <>
                  <td>{row.low ? <Basis part={row.low} /> : null}</td>
                  <td>{row.high ? <Basis part={row.high} /> : null}</td>
                </>
              )}
            </tr>
          ))}
          {group.after ? <tr><td colSpan={3} className="bm-after">{group.after}</td></tr> : null}
        </tbody>
      ))}
    </table>
  );
}

/** Toàn bộ "Tóm tắt quy tắc Bảo hiểm Sức khỏe toàn diện" (mục I–VIII), như trang 3–5 của mẫu. */
export function BmSummary() {
  return (
    <div className="bm-summary">
      <ol className="bm-roman">
        <li>
          <h3>NGƯỜI ĐƯỢC BẢO HIỂM</h3>
          <ol>
            <li>{BM_ELIGIBILITY.who}</li>
            <li>
              {BM_ELIGIBILITY.intro}
              <ol className="bm-alpha">{BM_ELIGIBILITY.list.map((x) => <li key={x}>{x}</li>)}</ol>
            </li>
          </ol>
        </li>
        <li><h3>THỜI HẠN BẢO HIỂM</h3><p>{BM_TERM}</p></li>
        <li><h3>THỜI HẠN THANH TOÁN PHÍ BẢO HIỂM</h3><p>{BM_PREMIUM_TERM}</p></li>
        <li>
          <h3>PHẠM VI VÀ QUYỀN LỢI BẢO HIỂM</h3>
          <p>{BM_SCOPE_INTRO}</p>
          <div className="bm-scroll"><BmScopeTable /></div>
          <p>{BM_SCOPE_NOTE}</p>
        </li>
        <li><h3>QUY TẮC BẢO HIỂM</h3><p>{BM_SUMMARY_RULE}</p></li>
        <li>
          <h3>ĐIỀU KHOẢN LOẠI TRỪ TRÁCH NHIỆM BẢO HIỂM</h3>
          <p>{BM_EXCLUSIONS_INTRO}</p>
          <ol>
            {BM_EXCLUSIONS.map((x) => (typeof x === 'string' ? <li key={x}>{x}</li> : (
              <li key={x.text}>{x.text}<ul>{x.sub.map((s) => <li key={s}>{s}</li>)}</ul></li>
            )))}
          </ol>
        </li>
        <li><h3>NGHĨA VỤ KÊ KHAI TRUNG THỰC</h3><ol>{BM_HONESTY.map((x) => <li key={x}>{x}</li>)}</ol></li>
        <li>
          <h3>ĐIỀU KHOẢN BẢO VỆ DỮ LIỆU CÁ NHÂN</h3>
          <ol>
            <li>{BM_DATA.p1}</li>
            <li>{BM_DATA.p2}<ol className="bm-alpha">{BM_DATA.list.map((x) => <li key={x.slice(0, 40)}>{x}</li>)}</ol></li>
          </ol>
        </li>
      </ol>
      <p className="bm-note">
        <i>{BM_SUMMARY_NOTE} <a href={BM_RULES_URL} target="_blank" rel="noopener noreferrer">{BM_RULES_URL}</a>.</i>
      </p>
    </div>
  );
}
