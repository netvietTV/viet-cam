// Phân hệ 8 — Nội dung: trang thông tin / banner / FAQ và trạng thái xuất bản.

import { infoPath } from '../../constants/info-content.js';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { fetchContent, updateContent } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { CONTENT_TYPE } from './labels.ts';
import { Chip, EmptyRow, ExportBar, Kpi, Modal, ModuleHead } from './ui.tsx';
import type { ContentEntry, ContentResponse } from '../../types/admin.ts';

function ContentForm({ entry, onClose, onSaved }: { entry: ContentEntry; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = React.useState({
    title: entry.title,
    status: entry.status,
    summary: entry.summary,
    body: entry.body,
  });
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    setError('');
    setSaving(true);
    try {
      await updateContent(entry.id, {
        title: form.title.trim(),
        status: form.status,
        summary: form.summary.trim(),
        body: form.body.trim(),
      });
      toast('Đã lưu nội dung', 'ok');
      onSaved();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <Modal
      title={'Sửa nội dung — ' + entry.slug}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
          <button className="btn" type="button" id="content-save" disabled={saving} onClick={save}>
            {saving ? 'Đang lưu…' : 'Lưu nội dung'}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="ct-title">Tiêu đề</label>
        <input className="input" id="ct-title" value={form.title} onChange={(event: any) => setForm((current) => ({ ...current, title: event.target.value }))} />
      </div>
      <div className="field">
        <label htmlFor="ct-status">Trạng thái</label>
        <select className="select" id="ct-status" value={form.status} onChange={(event: any) => setForm((current) => ({ ...current, status: event.target.value }))}>
          <option value="published">Đang hiển thị</option>
          <option value="draft">Bản nháp (ẩn)</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="ct-summary">Mô tả ngắn</label>
        <input className="input" id="ct-summary" value={form.summary} onChange={(event: any) => setForm((current) => ({ ...current, summary: event.target.value }))} />
      </div>
      <div className="field">
        <label htmlFor="ct-body">Nội dung</label>
        <textarea className="textarea" id="ct-body" style={{ minHeight: 150 }} value={form.body} onChange={(event: any) => setForm((current) => ({ ...current, body: event.target.value }))} />
      </div>
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  );
}

export function ContentModule() {
  const [editing, setEditing] = React.useState<ContentEntry | null>(null);
  const { data, error, loading, reload } = useLoad<ContentResponse>(() => fetchContent(), []);

  if (loading && !data) return <LoadingRow text="Đang tải nội dung…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const entries = data.entries || [];

  return (
    <>
      <ModuleHead title="Nội dung" sub="Trang thông tin, banner và chính sách hiển thị trên website bán hàng.">
        <ExportBar
          filename="vietcam-noi-dung"
          title="Danh sách nội dung"
          columns={[
            { key: 'title', label: 'Tiêu đề' },
            { key: 'slug', label: 'Đường dẫn' },
            { key: 'type', label: 'Loại' },
            { key: 'status', label: 'Trạng thái' },
            { key: 'updatedAt', label: 'Cập nhật' },
          ]}
          rows={entries.map((entry) => ({
            title: entry.title,
            slug: infoPath(entry.slug),
            type: CONTENT_TYPE[entry.type] || entry.type,
            status: entry.status === 'published' ? 'Đang hiển thị' : 'Bản nháp',
            updatedAt: formatDate(entry.updatedAt, true),
          }))}
        />
      </ModuleHead>

      <div className="adm-kpi">
        <Kpi label="Tổng nội dung" value={data.summary.total} tone="accent" icon="file-text" />
        <Kpi label="Đang hiển thị" value={data.summary.published} tone="green" icon="eye" />
        <Kpi label="Bản nháp" value={data.summary.total - data.summary.published} tone="dark" icon="file-pen" />
        <Kpi label="Trang thông tin" value={entries.filter((entry) => entry.type === 'page').length} icon="book-open" />
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Tiêu đề</th>
                <th>Đường dẫn</th>
                <th>Loại</th>
                <th>Trạng thái</th>
                <th>Cập nhật</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td>
                    <div className="bold" style={{ fontSize: 12.5 }}>{entry.title}</div>
                    <div className="tiny muted" style={{ maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {entry.summary}
                    </div>
                  </td>
                  <td className="tiny">
                    <a href={infoPath(entry.slug)} style={{ color: 'var(--blue)' }}>{infoPath(entry.slug)}</a>
                  </td>
                  <td className="tiny">{CONTENT_TYPE[entry.type] || entry.type}</td>
                  <td>
                    <Chip tone={entry.status === 'published' ? 'green' : 'grey'}>
                      {entry.status === 'published' ? 'Đang hiển thị' : 'Bản nháp'}
                    </Chip>
                  </td>
                  <td className="tiny muted adm-nowrap">{formatDate(entry.updatedAt, true)}</td>
                  <td>
                    <button className="btn btn-ghost btn-sm" type="button" data-edit-content={entry.id} onClick={() => setEditing(entry)}>
                      Sửa
                    </button>
                  </td>
                </tr>
              ))}
              {!entries.length ? <EmptyRow colSpan={6} text="Chưa có nội dung nào." /> : null}
            </tbody>
          </table>
        </div>
      </section>

      {editing ? (
        <ContentForm
          entry={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      ) : null}
    </>
  );
}
