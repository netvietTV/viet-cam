// Giấy tờ công khai: danh sách có ảnh thật + khung xem từng trang (dialog gốc của trình duyệt: Esc đóng, giữ tiêu điểm).
import { Icon } from '../components/icon.tsx';
import { DOC_GROUP_LABELS, type InvestDoc } from '../services/invest.ts';

const dmy = (iso: string) => iso.split('-').reverse().join('/');
/** Ảnh nhỏ có sẵn cho giấy tờ của web gạo; ảnh tải lên từ admin dùng luôn ảnh gốc. */
const thumb = (src: string) => src.replace(/^(\/images\/chung-nhan\/.+?)\.jpg$/, '$1-thumb.jpg');

export function DocCard({ doc, onOpen }: { doc: InvestDoc; onOpen: (doc: InvestDoc) => void }) {
  return (
    <li>
      <button className="iv-doc" type="button" onClick={() => onOpen(doc)}>
        <span className="iv-doc-img"><img src={thumb(doc.pages[0])} alt="" loading="lazy" /></span>
        <span className="iv-doc-text">
          {doc.kind ? <span className="iv-doc-kind">{doc.kind}</span> : null}
          <b>{doc.title}</b>
          {doc.issuer ? <span>{doc.issuer}</span> : null}
          <span className="iv-doc-open">Xem bản scan{doc.pages.length > 1 ? ' (' + doc.pages.length + ' trang)' : ''}</span>
        </span>
      </button>
    </li>
  );
}

export function DocList({ docs, onOpen }: { docs: InvestDoc[]; onOpen: (doc: InvestDoc) => void }) {
  const groups = Object.keys(DOC_GROUP_LABELS).filter((key) => docs.some((d) => d.category === key));
  const [group, setGroup] = React.useState('');
  return (
    <>
      {groups.length > 1 ? (
        <div className="iv-filter" role="group" aria-label="Lọc giấy tờ">
          {['', ...groups].map((key) => <button type="button" key={key} aria-pressed={group === key} onClick={() => setGroup(key)}>{key ? DOC_GROUP_LABELS[key] : 'Tất cả'}</button>)}
        </div>
      ) : null}
      <ul className="iv-docs">{docs.filter((d) => !group || d.category === group).map((d) => <DocCard doc={d} onOpen={onOpen} key={d.id} />)}</ul>
    </>
  );
}

export function DocViewer({ doc, onClose }: { doc: InvestDoc; onClose: () => void }) {
  const ref = React.useRef<any>(null);
  const [page, setPage] = React.useState(0);
  const last = doc.pages.length - 1;
  const go = (step: number) => setPage((p) => Math.max(0, Math.min(last, p + step)));
  React.useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);
  React.useEffect(() => { ref.current?.querySelector('.iv-view-page')?.scrollTo(0, 0); }, [page]);
  return (
    <dialog className="iv-view" ref={ref} aria-label={doc.title} onClose={onClose}
      onClick={(e: any) => { if (e.target === ref.current) ref.current.close(); }}
      onKeyDown={(e: any) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); }}>
      <div className="iv-view-in">
        <div className="iv-view-page" tabIndex={0}><img src={doc.pages[page]} alt={doc.title + ', trang ' + (page + 1)} /></div>
        <div className="iv-view-info">
          <button className="iv-view-x" type="button" aria-label="Đóng" onClick={() => ref.current.close()}><Icon name="x" size={22} /></button>
          {doc.kind ? <p className="iv-doc-kind">{doc.kind}</p> : null}
          <h2>{doc.title}</h2>
          {doc.summary ? <p>{doc.summary}</p> : null}
          <dl>
            {doc.issuer ? <div><dt>Nơi cấp</dt><dd>{doc.issuer}</dd></div> : null}
            {doc.issuedOn ? <div><dt>Ngày cấp</dt><dd>{dmy(doc.issuedOn)}</dd></div> : null}
          </dl>
          {last > 0 ? (
            <div className="iv-view-nav">
              <button type="button" aria-label="Trang trước" disabled={page === 0} onClick={() => go(-1)}><Icon name="arrow-left" size={20} /></button>
              <span aria-live="polite">Trang {page + 1}/{last + 1}</span>
              <button type="button" aria-label="Trang sau" disabled={page === last} onClick={() => go(1)}><Icon name="arrow-right" size={20} /></button>
            </div>
          ) : null}
          <a className="iv-more" href={doc.pages[page]} target="_blank" rel="noopener">Mở ảnh gốc <Icon name="arrow-up-right" size={16} /></a>
        </div>
      </div>
    </dialog>
  );
}
