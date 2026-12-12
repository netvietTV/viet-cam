// Phân hệ Bài viết (Tin tức / Blog): danh sách + trang soạn bài.
// Quy trình: Nháp → Xuất bản ngay / Lên lịch (tự hiện đúng giờ). Chuẩn SEO: đường dẫn, Meta Title,
// Meta Description, ảnh chia sẻ, bảng kiểm SEO, xem trước kết quả Google.

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { ApiError, errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { canWrite } from '../../admin/perms.ts';
import {
  createPost,
  createPostCategory,
  deletePost,
  deletePostCategory,
  fetchAdminPost,
  fetchAdminPostCategories,
  fetchAdminPosts,
  updatePost,
  updatePostCategory,
  uploadImage,
} from '../../services/admin.ts';
import { toast } from '../toast/store.ts';
import { Chip, collectAll, confirmDialog, EmptyRow, ExportBar, Modal, ModuleHead, Pager, SearchBox } from './ui.tsx';
import { RichEditor, cleanPastedHtml } from './rich-editor.tsx';
import type { AdminPost, AdminPostCategory, PostPayload, PostStatus } from '../../types/admin.ts';

const STATUS: Record<PostStatus, { label: string; tone: string }> = {
  draft: { label: 'Nháp', tone: 'grey' },
  published: { label: 'Đã xuất bản', tone: 'green' },
  scheduled: { label: 'Đã lên lịch', tone: 'blue' },
};

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90)
    .replace(/-+$/g, '');
}

const textOf = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/** "YYYY-MM-DDTHH:mm" theo giờ máy ↔ giây Unix */
function toLocalInput(seconds: number | null): string {
  if (!seconds) return '';
  const d = new Date(seconds * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function fromLocalInput(value: string): number {
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? Math.floor(t / 1000) : 0;
}

// ======================================================================= DANH SÁCH
export function PostsModule() {
  const [editing, setEditing] = React.useState<string | null>(null); // id | 'new' | null
  const [status, setStatus] = React.useState('');
  const [category, setCategory] = React.useState('');
  const [input, setInput] = React.useState('');
  const [applied, setApplied] = React.useState('');
  const [rows, setRows] = React.useState<AdminPost[]>([]);
  const [page, setPage] = React.useState(1);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [catsOpen, setCatsOpen] = React.useState(false);
  const writable = canWrite('bai-viet');

  const key = status + '|' + applied + '|' + category;
  const { data, error, loading, reload } = useLoad(() => fetchAdminPosts(1, status, applied, category), [key]);
  const cats = useLoad(() => fetchAdminPostCategories(), []);
  const categories: AdminPostCategory[] = (cats.data && cats.data.categories) || [];
  const catName = (slug: string) => (categories.find((c) => c.slug === slug) || { name: slug }).name;

  React.useEffect(() => {
    if (!data) return;
    setRows(data.posts || []);
    setPage(1);
    setHasMore(!!data.hasMore);
  }, [data]);

  if (editing) {
    return (
      <PostEditor
        id={editing === 'new' ? null : editing}
        categories={categories}
        onCategoriesChanged={cats.reload}
        onClose={() => {
          setEditing(null);
          reload();
        }}
      />
    );
  }

  if (loading && !data) return <LoadingRow text="Đang tải bài viết…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchAdminPosts(next, status, applied, category);
      setRows((current) => [...current, ...(result.posts || [])]);
      setPage(next);
      setHasMore(!!result.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  const remove = async (post: AdminPost) => {
    const ok = await confirmDialog({
      title: 'Xoá bài viết "' + post.title + '"?',
      message:
        post.status === 'published'
          ? 'Bài đang hiển thị trên website — đường dẫn /tin-tuc/' + post.slug + ' sẽ báo "không tìm thấy". Muốn tạm ẩn thì chuyển về Nháp.'
          : 'Không khôi phục được.',
      confirmLabel: 'Xoá bài viết',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deletePost(post.id);
      toast('Đã xoá bài viết', 'ok');
      reload();
      cats.reload();
    } catch (deleteError) {
      toast(errorMessage(deleteError), 'err');
    }
  };

  const counts = data.counts;
  const mapRow = (post: AdminPost) => ({
    title: post.title,
    url: '/tin-tuc/' + post.slug,
    category: post.category ? catName(post.category) : '',
    tags: post.tags.join(', '),
    status: STATUS[post.status].label,
    publishAt: post.publishAt ? formatDate(post.publishAt, true) : '',
    seo: post.seoScore + '/6',
    author: post.authorName,
    updatedAt: formatDate(post.updatedAt, true),
  });

  return (
    <>
      <ModuleHead title="Bài viết" sub="Tin tức, kiến thức về gạo, mẹo bếp — viết chuẩn SEO để khách tìm thấy Việt Cam trên Google.">
        <SearchBox id="adm-post-search" value={input} onChange={setInput} onSubmit={() => setApplied(input.trim())} placeholder="Tiêu đề / đường dẫn" />
        <ExportBar
          filename="vietcam-bai-viet"
          title="Danh sách bài viết"
          columns={[
            { key: 'title', label: 'Tiêu đề' },
            { key: 'url', label: 'Đường dẫn' },
            { key: 'category', label: 'Chuyên mục' },
            { key: 'tags', label: 'Thẻ' },
            { key: 'status', label: 'Trạng thái' },
            { key: 'publishAt', label: 'Ngày đăng' },
            { key: 'seo', label: 'SEO' },
            { key: 'author', label: 'Tác giả' },
            { key: 'updatedAt', label: 'Cập nhật' },
          ]}
          items={rows}
          mapRow={mapRow}
          loadAll={() => collectAll((p) => fetchAdminPosts(p, status, applied, category), 'posts')}
        />
        {writable ? (
          <>
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => setCatsOpen(true)}>
              <Icon name="folder-tree" size={15} /> Chuyên mục
            </button>
            <button className="btn btn-sm" type="button" id="add-post" onClick={() => setEditing('new')}>
              <Icon name="plus" size={15} /> Viết bài mới
            </button>
          </>
        ) : null}
      </ModuleHead>

      <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="adm-tabs">
          {([
            ['', 'Tất cả', counts.all],
            ['published', 'Đã xuất bản', counts.published],
            ['scheduled', 'Đã lên lịch', counts.scheduled],
            ['draft', 'Nháp', counts.draft],
          ] as Array<[string, string, number]>).map(([value, label, count]) => (
            <button key={value || 'all'} type="button" className={status === value ? 'active' : ''} onClick={() => setStatus(value)}>
              {label + ' (' + count + ')'}
            </button>
          ))}
        </div>
        <select className="select" value={category} onChange={(event: any) => setCategory(event.target.value)} style={{ width: 'auto', minWidth: 200 }} aria-label="Lọc theo chuyên mục">
          <option value="">Mọi chuyên mục</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>{c.name + ' (' + c.count + ')'}</option>
          ))}
        </select>
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Bài viết</th>
                <th>Chuyên mục</th>
                <th>Trạng thái</th>
                <th title="Số tiêu chí SEO đạt (tiêu đề, mô tả, ảnh + alt, có H2, ≥300 từ, có link nội bộ)">SEO</th>
                <th>Cập nhật</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((post) => (
                <tr key={post.id}>
                  <td>
                    <div className="tbl-prod">
                      {post.cover ? <img src={post.cover} alt="" width={54} height={38} style={{ width: 54, objectFit: 'cover' }} /> : <span className="post-thumb-empty"><Icon name="image" size={16} /></span>}
                      <div style={{ minWidth: 0 }}>
                        <button className="link-btn bold post-title-btn" type="button" onClick={() => setEditing(post.id)}>{post.title}</button>
                        <div className="tiny muted ellipsis">{'/tin-tuc/' + post.slug}</div>
                      </div>
                    </div>
                  </td>
                  <td>{post.category ? catName(post.category) : <span className="muted">—</span>}</td>
                  <td>
                    <Chip tone={STATUS[post.status].tone}>{STATUS[post.status].label}</Chip>
                    {post.publishAt && post.status !== 'draft' ? <div className="tiny muted" style={{ marginTop: 3 }}>{formatDate(post.publishAt, true)}</div> : null}
                  </td>
                  <td>
                    <span className={'seo-score s' + Math.min(3, Math.floor(post.seoScore / 2))}>{post.seoScore}/6</span>
                  </td>
                  <td className="tiny">{formatDate(post.updatedAt, true)}</td>
                  <td className="adm-nowrap">
                    <button className="btn btn-ghost btn-sm" type="button" onClick={() => setEditing(post.id)}>
                      {writable ? 'Sửa' : 'Xem'}
                    </button>{' '}
                    {post.status === 'published' ? (
                      <a className="btn btn-ghost btn-sm" href={'/tin-tuc/' + post.slug} target="_blank" rel="noopener" title="Xem trên website" aria-label="Xem trên website">
                        <Icon name="external-link" size={14} />
                      </a>
                    ) : null}{' '}
                    {writable ? (
                      <button className="btn btn-ghost btn-sm" type="button" style={{ color: 'var(--danger-700)' }} aria-label={'Xoá ' + post.title} onClick={() => remove(post)}>
                        <Icon name="trash-2" size={14} />
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {!rows.length ? (
                <EmptyRow
                  colSpan={6}
                  text={applied || status || category ? 'Không có bài viết phù hợp bộ lọc.' : 'Chưa có bài viết nào — bấm "Viết bài mới" để bắt đầu.'}
                />
              ) : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>

      {catsOpen ? (
        <CategoriesModal
          categories={categories}
          onChanged={cats.reload}
          onClose={() => setCatsOpen(false)}
        />
      ) : null}
    </>
  );
}

// ======================================================================= CHUYÊN MỤC
function CategoriesModal({ categories, onChanged, onClose }: { categories: AdminPostCategory[]; onChanged: () => void; onClose: () => void }) {
  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [editing, setEditing] = React.useState<{ slug: string; name: string; description: string; sortOrder: number } | null>(null);

  const add = async (event: any) => {
    event.preventDefault();
    if (name.trim().length < 2) {
      toast('Tên chuyên mục cần ít nhất 2 ký tự', 'err');
      return;
    }
    setBusy(true);
    try {
      await createPostCategory({ name: name.trim(), description: description.trim(), sortOrder: categories.length + 1 });
      toast('Đã thêm chuyên mục', 'ok');
      setName('');
      setDescription('');
      onChanged();
    } catch (saveError) {
      toast(errorMessage(saveError), 'err');
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      await updatePostCategory(editing.slug, { name: editing.name.trim(), description: editing.description.trim(), sortOrder: editing.sortOrder });
      toast('Đã lưu chuyên mục', 'ok');
      setEditing(null);
      onChanged();
    } catch (saveError) {
      toast(errorMessage(saveError), 'err');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (category: AdminPostCategory) => {
    if (category.count > 0) {
      toast('Chuyên mục còn ' + category.count + ' bài viết — hãy chuyển bài sang chuyên mục khác trước', 'err');
      return;
    }
    const ok = await confirmDialog({ title: 'Xoá chuyên mục "' + category.name + '"?', confirmLabel: 'Xoá', tone: 'danger' });
    if (!ok) return;
    try {
      await deletePostCategory(category.slug);
      toast('Đã xoá chuyên mục', 'ok');
      onChanged();
    } catch (deleteError) {
      toast(errorMessage(deleteError), 'err');
    }
  };

  return (
    <Modal title="Chuyên mục bài viết" onClose={onClose} footer={<button className="btn btn-ghost" type="button" onClick={onClose}>Đóng</button>}>
      <div className="cat-list">
        {categories.map((c) =>
          editing && editing.slug === c.slug ? (
            <div className="cat-row editing" key={c.slug}>
              <input className="input" value={editing.name} onChange={(event: any) => setEditing({ ...editing, name: event.target.value })} aria-label="Tên chuyên mục" maxLength={60} />
              <input className="input" value={editing.description} onChange={(event: any) => setEditing({ ...editing, description: event.target.value })} placeholder="Mô tả (hiện trên trang chuyên mục)" aria-label="Mô tả" maxLength={300} />
              <div className="row" style={{ gap: 6 }}>
                <button className="btn btn-sm" type="button" disabled={busy} onClick={save}>Lưu</button>
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setEditing(null)}>Huỷ</button>
              </div>
            </div>
          ) : (
            <div className="cat-row" key={c.slug}>
              <div style={{ minWidth: 0 }}>
                <b>{c.name}</b> <span className="tiny muted">{'/tin-tuc/chuyen-muc/' + c.slug}</span>
                {c.description ? <div className="tiny muted">{c.description}</div> : null}
              </div>
              <span className="tiny muted adm-nowrap">{c.count} bài</span>
              <div className="adm-nowrap">
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setEditing({ slug: c.slug, name: c.name, description: c.description, sortOrder: c.sortOrder })}>Sửa</button>{' '}
                <button className="btn btn-ghost btn-sm" type="button" aria-label={'Xoá ' + c.name} onClick={() => remove(c)} disabled={c.count > 0} title={c.count > 0 ? 'Còn bài viết trong chuyên mục' : 'Xoá'}>
                  <Icon name="trash-2" size={14} />
                </button>
              </div>
            </div>
          ),
        )}
        {!categories.length ? <p className="tiny muted">Chưa có chuyên mục.</p> : null}
      </div>
      <form className="cat-add" onSubmit={add}>
        <b>Thêm chuyên mục</b>
        <input className="input" value={name} onChange={(event: any) => setName(event.target.value)} placeholder="Tên chuyên mục, vd: Dinh dưỡng" maxLength={60} aria-label="Tên chuyên mục mới" />
        <input className="input" value={description} onChange={(event: any) => setDescription(event.target.value)} placeholder="Mô tả ngắn (không bắt buộc)" maxLength={300} aria-label="Mô tả chuyên mục mới" />
        <button className="btn btn-sm" type="submit" disabled={busy}>
          <Icon name="plus" size={14} /> Thêm
        </button>
      </form>
    </Modal>
  );
}

// ======================================================================= SOẠN BÀI
interface Draft {
  title: string;
  slug: string;
  slugTouched: boolean;
  excerpt: string;
  body: string;
  cover: string;
  coverAlt: string;
  category: string;
  tags: string[];
  metaTitle: string;
  metaDescription: string;
  ogImage: string;
  mode: 'draft' | 'now' | 'schedule';
  publishAt: string;
}

function draftFrom(post: AdminPost | null): Draft {
  return {
    title: post ? post.title : '',
    slug: post ? post.slug : '',
    slugTouched: !!post,
    excerpt: post ? post.excerpt : '',
    body: post ? post.body || '' : '',
    cover: post ? post.cover : '',
    coverAlt: post ? post.coverAlt || '' : '',
    category: post ? post.category : '',
    tags: post ? post.tags : [],
    metaTitle: post ? post.metaTitle || '' : '',
    metaDescription: post ? post.metaDescription || '' : '',
    ogImage: post ? post.ogImage || '' : '',
    mode: !post || post.status === 'draft' ? 'draft' : post.status === 'scheduled' ? 'schedule' : 'now',
    publishAt: post && post.status === 'scheduled' ? toLocalInput(post.publishAt) : '',
  };
}

function seoChecklist(d: Draft) {
  const title = d.metaTitle || d.title;
  const desc = d.metaDescription || d.excerpt;
  const words = textOf(d.body).split(' ').filter(Boolean).length;
  return [
    { ok: title.length >= 20 && title.length <= 65, text: 'Tiêu đề SEO 20–65 ký tự (hiện ' + title.length + ')' },
    { ok: desc.length >= 70 && desc.length <= 165, text: 'Mô tả 70–165 ký tự (hiện ' + desc.length + ')' },
    { ok: !!d.cover && !!d.coverAlt.trim(), text: 'Có ảnh đại diện và mô tả ảnh (alt)' },
    { ok: /<h2[\s>]/i.test(d.body), text: 'Có ít nhất một tiêu đề mục H2' },
    { ok: words >= 300, text: 'Nội dung từ 300 từ (hiện ' + words + ')' },
    { ok: /<a\s[^>]*href="\//i.test(d.body), text: 'Có liên kết nội bộ (tới sản phẩm / bài khác)' },
    { ok: d.slug.length >= 3 && d.slug.length <= 75, text: 'Đường dẫn ngắn gọn (≤ 75 ký tự)' },
  ];
}

function Counter({ value, min, max }: { value: string; min: number; max: number }) {
  const n = value.length;
  const tone = !n ? 'muted' : n < min || n > max ? 'warn' : 'ok';
  return <span className={'char-count ' + tone}>{n}/{max}</span>;
}

function ImageField({ label, value, onChange, hint }: { label: string; value: string; onChange: (url: string) => void; hint?: string }) {
  const [busy, setBusy] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement | null>(null);
  const pick = async (event: any) => {
    const file: File | undefined = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      toast('Chỉ nhận ảnh JPG, PNG hoặc WEBP', 'err');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast('Ảnh tối đa 5MB', 'err');
      return;
    }
    setBusy(true);
    try {
      const result = await uploadImage(file);
      onChange(result.url);
      toast('Đã tải ảnh lên', 'ok');
    } catch (uploadError) {
      toast(errorMessage(uploadError), 'err');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="field">
      <label>{label}</label>
      {value ? (
        <div className="img-field">
          <img src={value} alt="" />
          <div className="img-field-actions">
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => fileRef.current && fileRef.current.click()} disabled={busy}>Đổi ảnh</button>
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => onChange('')}>Gỡ</button>
          </div>
        </div>
      ) : (
        <button className="img-drop" type="button" onClick={() => fileRef.current && fileRef.current.click()} disabled={busy}>
          <Icon name={busy ? 'loader' : 'image-plus'} size={22} className={busy ? 'spin' : undefined} />
          <span>{busy ? 'Đang tải lên…' : 'Chọn ảnh (JPG, PNG, WEBP · tối đa 5MB)'}</span>
        </button>
      )}
      {hint ? <span className="hint">{hint}</span> : null}
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick} />
    </div>
  );
}

function PostEditor({
  id,
  categories,
  onCategoriesChanged,
  onClose,
}: {
  id: string | null;
  categories: AdminPostCategory[];
  onCategoriesChanged: () => void;
  onClose: () => void;
}) {
  const writable = canWrite('bai-viet');
  const loaded = useLoad(() => (id ? fetchAdminPost(id) : Promise.resolve({ post: null as any })), [id]);
  const [postId, setPostId] = React.useState<string | null>(id);
  const [current, setCurrent] = React.useState<AdminPost | null>(null);
  const [draft, setDraft] = React.useState<Draft>(() => draftFrom(null));
  const [initial, setInitial] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [tagInput, setTagInput] = React.useState('');
  const [preview, setPreview] = React.useState(false);
  const [catsOpen, setCatsOpen] = React.useState(false);

  React.useEffect(() => {
    if (!loaded.data) return;
    const post = loaded.data.post as AdminPost | null;
    const next = draftFrom(post);
    setCurrent(post);
    setDraft(next);
    setInitial(JSON.stringify(next));
  }, [loaded.data]);

  const dirty = initial !== '' && JSON.stringify(draft) !== initial;

  // Cảnh báo khi đóng tab lúc còn thay đổi chưa lưu
  React.useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (loaded.loading && !loaded.data) return <LoadingRow text="Đang mở bài viết…" />;
  if (loaded.error) return <PageError message={loaded.error} />;

  const set = (patch: Partial<Draft>) => {
    setDraft((d) => {
      const next = { ...d, ...patch };
      if (patch.title !== undefined && !d.slugTouched) next.slug = slugify(patch.title);
      return next;
    });
    const keys = Object.keys(patch);
    if (keys.some((k) => errors[k])) setErrors((e) => {
      const copy = { ...e };
      keys.forEach((k) => delete copy[k]);
      return copy;
    });
  };

  const back = async () => {
    if (dirty) {
      const ok = await confirmDialog({
        title: 'Bỏ các thay đổi chưa lưu?',
        message: 'Nội dung bạn vừa sửa sẽ mất nếu rời trang soạn bài.',
        confirmLabel: 'Bỏ thay đổi',
        cancelLabel: 'Ở lại',
        tone: 'danger',
      });
      if (!ok) return;
    }
    onClose();
  };

  const addTags = (raw: string) => {
    const parts = raw.split(',').map((t) => t.trim().toLowerCase().replace(/\s+/g, ' ')).filter(Boolean);
    if (!parts.length) return;
    const next = [...draft.tags];
    parts.forEach((t) => {
      if (!next.includes(t) && next.length < 12) next.push(t.slice(0, 40));
    });
    set({ tags: next });
    setTagInput('');
  };

  const validate = (mode: Draft['mode']): Record<string, string> => {
    const e: Record<string, string> = {};
    if (draft.title.trim().length < 5) e.title = 'Tiêu đề cần ít nhất 5 ký tự';
    if (draft.slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(draft.slug)) e.slug = 'Chỉ gồm chữ thường không dấu, số và dấu gạch ngang';
    if (mode !== 'draft' && textOf(draft.body).length < 50) e.body = 'Nội dung quá ngắn để xuất bản (tối thiểu 50 ký tự)';
    if (mode === 'schedule') {
      const at = fromLocalInput(draft.publishAt);
      if (!at) e.publishAt = 'Chọn ngày giờ đăng';
      else if (at <= Date.now() / 1000 + 60) e.publishAt = 'Thời điểm lên lịch phải ở tương lai';
    }
    return e;
  };

  const save = async (mode: Draft['mode']) => {
    const found = validate(mode);
    setErrors(found);
    if (Object.keys(found).length) {
      toast(Object.values(found)[0], 'err');
      return;
    }
    if (mode !== 'draft') {
      const failed = seoChecklist(draft).filter((c) => !c.ok);
      if (failed.length >= 3 && !(current && current.status !== 'draft')) {
        const ok = await confirmDialog({
          title: mode === 'schedule' ? 'Lên lịch dù chưa tối ưu SEO?' : 'Xuất bản dù chưa tối ưu SEO?',
          message: [...failed.map((c) => '• ' + c.text), 'Bạn có thể xuất bản ngay và cải thiện sau.'],
          confirmLabel: mode === 'schedule' ? 'Vẫn lên lịch' : 'Vẫn xuất bản',
        });
        if (!ok) return;
      }
    }
    const payload: PostPayload = {
      title: draft.title.trim(),
      slug: draft.slug.trim(),
      excerpt: draft.excerpt.trim(),
      body: draft.body,
      cover: draft.cover,
      coverAlt: draft.coverAlt.trim(),
      category: draft.category,
      tags: draft.tags,
      metaTitle: draft.metaTitle.trim(),
      metaDescription: draft.metaDescription.trim(),
      ogImage: draft.ogImage,
      publish: mode,
      publishAt: mode === 'schedule' ? fromLocalInput(draft.publishAt) : undefined,
    };
    setSaving(true);
    try {
      const result = postId ? await updatePost(postId, payload) : await createPost(payload);
      const saved = result.post;
      const next = draftFrom(saved);
      setPostId(saved.id);
      setCurrent(saved);
      setDraft(next);
      setInitial(JSON.stringify(next));
      onCategoriesChanged();
      toast(
        saved.status === 'published' ? 'Đã xuất bản bài viết' : saved.status === 'scheduled' ? 'Đã lên lịch đăng lúc ' + formatDate(saved.publishAt, true) : 'Đã lưu nháp',
        'ok',
      );
    } catch (saveError) {
      const data = saveError instanceof ApiError ? saveError.data : null;
      if (data && data.field === 'slug') {
        setErrors({ slug: errorMessage(saveError) + (data.suggestion ? ' Gợi ý: ' + data.suggestion : '') });
      }
      toast(errorMessage(saveError), 'err');
    } finally {
      setSaving(false);
    }
  };

  const checks = seoChecklist(draft);
  const score = checks.filter((c) => c.ok).length;
  const status: PostStatus = current ? current.status : 'draft';
  const serpTitle = draft.metaTitle || draft.title || 'Tiêu đề bài viết';
  const serpDesc = draft.metaDescription || draft.excerpt || textOf(draft.body).slice(0, 160) || 'Mô tả ngắn hiển thị trên Google…';
  const host = location.host;

  return (
    <div className="post-editor">
      <div className="post-editor-bar">
        <button className="btn btn-ghost btn-sm" type="button" onClick={back}>
          <Icon name="arrow-left" size={15} /> Danh sách bài viết
        </button>
        <div className="post-editor-state">
          <Chip tone={STATUS[status].tone}>{STATUS[status].label}</Chip>
          {dirty ? <span className="tiny" style={{ color: 'var(--amber-700, #b45309)' }}>● Chưa lưu</span> : current ? <span className="tiny muted">Đã lưu {formatDate(current.updatedAt, true)}</span> : null}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => setPreview(true)} disabled={!draft.title && !draft.body}>
            <Icon name="eye" size={15} /> Xem trước
          </button>
          {status === 'published' && current ? (
            <a className="btn btn-ghost btn-sm" href={'/tin-tuc/' + current.slug} target="_blank" rel="noopener">
              <Icon name="external-link" size={15} /> Xem trên web
            </a>
          ) : null}
        </div>
      </div>

      <fieldset className="post-editor-grid" disabled={!writable || saving}>
        <div className="post-editor-main">
          <div className="field">
            <label htmlFor="pe-title">Tiêu đề bài viết (H1)</label>
            <input
              id="pe-title"
              className={'input input-title' + (errors.title ? ' input-error' : '')}
              value={draft.title}
              maxLength={200}
              placeholder="VD: Cách nấu cơm gạo ST25 dẻo thơm như ngoài hàng"
              onChange={(event: any) => set({ title: event.target.value })}
            />
            {errors.title ? <span className="field-error">{errors.title}</span> : null}
          </div>

          <div className="field">
            <label htmlFor="pe-slug">Đường dẫn (URL)</label>
            <div className={'slug-input' + (errors.slug ? ' input-error' : '')}>
              <span>{host}/tin-tuc/</span>
              <input
                id="pe-slug"
                value={draft.slug}
                maxLength={100}
                onChange={(event: any) => set({ slug: event.target.value.toLowerCase().replace(/\s+/g, '-'), slugTouched: true })}
              />
              {draft.slugTouched ? (
                <button type="button" className="link-btn tiny" onClick={() => set({ slug: slugify(draft.title), slugTouched: false })} title="Tạo lại từ tiêu đề">
                  <Icon name="refresh-cw" size={13} />
                </button>
              ) : null}
            </div>
            {errors.slug ? <span className="field-error">{errors.slug}</span> : <span className="hint">Tự tạo từ tiêu đề. Đổi đường dẫn của bài đã đăng sẽ làm hỏng link cũ đã chia sẻ.</span>}
          </div>

          <div className="field">
            <div className="row-between">
              <label htmlFor="pe-excerpt">Đoạn mở đầu (sapo)</label>
              <Counter value={draft.excerpt} min={70} max={300} />
            </div>
            <textarea
              id="pe-excerpt"
              className="input"
              rows={3}
              maxLength={400}
              value={draft.excerpt}
              placeholder="2–3 câu tóm tắt, hiện dưới tiêu đề và trên thẻ bài viết."
              onChange={(event: any) => set({ excerpt: event.target.value })}
            />
          </div>

          <div className="field">
            <label>Nội dung</label>
            <RichEditor value={draft.body} onChange={(html) => set({ body: html })} />
            {errors.body ? <span className="field-error">{errors.body}</span> : null}
          </div>
        </div>

        <aside className="post-editor-side">
          <section className="adm-panel pe-card">
            <h4>Xuất bản</h4>
            <div className="pe-radio">
              {([
                ['draft', 'Lưu nháp', 'Chỉ nhân viên thấy'],
                ['now', 'Xuất bản ngay', 'Hiện trên website'],
                ['schedule', 'Lên lịch', 'Tự hiện đúng giờ đã chọn'],
              ] as Array<[Draft['mode'], string, string]>).map(([value, label, sub]) => (
                <label key={value} className={draft.mode === value ? 'on' : ''}>
                  <input type="radio" name="pe-mode" checked={draft.mode === value} onChange={() => set({ mode: value })} />
                  <span>
                    <b>{label}</b>
                    <small>{sub}</small>
                  </span>
                </label>
              ))}
            </div>
            {draft.mode === 'schedule' ? (
              <div className="field">
                <label htmlFor="pe-at">Ngày giờ đăng</label>
                <input
                  id="pe-at"
                  type="datetime-local"
                  className={'input' + (errors.publishAt ? ' input-error' : '')}
                  value={draft.publishAt}
                  min={toLocalInput(Math.floor(Date.now() / 1000) + 120)}
                  onChange={(event: any) => set({ publishAt: event.target.value })}
                />
                {errors.publishAt ? <span className="field-error">{errors.publishAt}</span> : null}
              </div>
            ) : null}
            {current && current.publishAt && status === 'published' ? (
              <p className="tiny muted">Đăng lúc {formatDate(current.publishAt, true)}</p>
            ) : null}
            {writable ? (
              <button className="btn" type="button" style={{ width: '100%' }} disabled={saving} onClick={() => save(draft.mode)}>
                <Icon name={draft.mode === 'draft' ? 'save' : draft.mode === 'schedule' ? 'calendar-clock' : 'send'} size={16} />{' '}
                {saving
                  ? 'Đang lưu…'
                  : draft.mode === 'draft'
                    ? status === 'draft' ? 'Lưu nháp' : 'Chuyển về nháp'
                    : draft.mode === 'schedule'
                      ? 'Lên lịch đăng'
                      : status === 'published' ? 'Cập nhật bài viết' : 'Xuất bản'}
              </button>
            ) : (
              <p className="tiny muted">Bạn chỉ có quyền xem bài viết.</p>
            )}
          </section>

          <section className="adm-panel pe-card">
            <div className="row-between">
              <h4>Chuyên mục & thẻ</h4>
              {writable ? (
                <button className="link-btn tiny" type="button" onClick={() => setCatsOpen(true)}>Quản lý</button>
              ) : null}
            </div>
            <select className="select" value={draft.category} onChange={(event: any) => set({ category: event.target.value })} aria-label="Chuyên mục">
              <option value="">— Chưa chọn chuyên mục —</option>
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>{c.name}</option>
              ))}
            </select>
            <div className="tag-box">
              {draft.tags.map((t) => (
                <span className="tag-chip" key={t}>
                  {t}
                  <button type="button" aria-label={'Bỏ thẻ ' + t} onClick={() => set({ tags: draft.tags.filter((x) => x !== t) })}>
                    <Icon name="x" size={12} />
                  </button>
                </span>
              ))}
              <input
                value={tagInput}
                placeholder={draft.tags.length ? 'Thêm thẻ…' : 'Gõ thẻ rồi Enter, vd: gạo st25'}
                aria-label="Thêm thẻ"
                onChange={(event: any) => {
                  const v = event.target.value;
                  if (v.includes(',')) addTags(v);
                  else setTagInput(v);
                }}
                onKeyDown={(event: any) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addTags(tagInput);
                  } else if (event.key === 'Backspace' && !tagInput && draft.tags.length) {
                    set({ tags: draft.tags.slice(0, -1) });
                  }
                }}
                onBlur={() => addTags(tagInput)}
              />
            </div>
          </section>

          <section className="adm-panel pe-card">
            <h4>Ảnh đại diện</h4>
            <ImageField label="" value={draft.cover} onChange={(url) => set({ cover: url })} hint="Tỉ lệ 16:9, tối thiểu 1200×675 px cho đẹp khi chia sẻ." />
            <div className="field">
              <label htmlFor="pe-alt">Mô tả ảnh (alt)</label>
              <input id="pe-alt" className="input" value={draft.coverAlt} maxLength={200} placeholder="VD: Bát cơm gạo ST25 trắng dẻo" onChange={(event: any) => set({ coverAlt: event.target.value })} />
            </div>
          </section>

          <section className="adm-panel pe-card">
            <div className="row-between">
              <h4>SEO</h4>
              <span className={'seo-score s' + Math.min(3, Math.floor(score / 2.4))}>{score}/{checks.length}</span>
            </div>
            <div className="serp" aria-label="Xem trước kết quả trên Google">
              <span className="serp-url">{host} › tin-tuc › {draft.slug || '…'}</span>
              <span className="serp-title">{serpTitle.length > 65 ? serpTitle.slice(0, 63) + '…' : serpTitle}</span>
              <span className="serp-desc">{serpDesc.length > 160 ? serpDesc.slice(0, 158) + '…' : serpDesc}</span>
            </div>
            <div className="field">
              <div className="row-between">
                <label htmlFor="pe-mt">Meta Title</label>
                <Counter value={draft.metaTitle || draft.title} min={20} max={65} />
              </div>
              <input id="pe-mt" className="input" value={draft.metaTitle} maxLength={120} placeholder="Để trống = dùng tiêu đề bài viết" onChange={(event: any) => set({ metaTitle: event.target.value })} />
            </div>
            <div className="field">
              <div className="row-between">
                <label htmlFor="pe-md">Meta Description</label>
                <Counter value={draft.metaDescription || draft.excerpt} min={70} max={165} />
              </div>
              <textarea id="pe-md" className="input" rows={3} maxLength={300} value={draft.metaDescription} placeholder="Để trống = dùng đoạn mở đầu" onChange={(event: any) => set({ metaDescription: event.target.value })} />
            </div>
            <ImageField label="Ảnh chia sẻ mạng xã hội (Open Graph)" value={draft.ogImage} onChange={(url) => set({ ogImage: url })} hint="Để trống = dùng ảnh đại diện. Facebook/Zalo hiển thị ảnh này khi chia sẻ link." />
            <ul className="seo-checks">
              {checks.map((c) => (
                <li key={c.text} className={c.ok ? 'ok' : ''}>
                  <Icon name={c.ok ? 'circle-check' : 'circle-alert'} size={14} /> {c.text}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </fieldset>

      {preview ? (
        <Modal title="Xem trước bài viết" size="lg" onClose={() => setPreview(false)}>
          <div className="pe-preview">
            {draft.cover ? <img className="pe-preview-cover" src={draft.cover} alt={draft.coverAlt} /> : null}
            <h1>{draft.title || 'Tiêu đề bài viết'}</h1>
            {draft.excerpt ? <p className="post-lead">{draft.excerpt}</p> : null}
            <div className="article-body" dangerouslySetInnerHTML={{ __html: cleanPastedHtml(draft.body) }} />
            {draft.tags.length ? (
              <div className="post-tags">{draft.tags.map((t) => <a key={t}>#{t}</a>)}</div>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {catsOpen ? <CategoriesModal categories={categories} onChanged={onCategoriesChanged} onClose={() => setCatsOpen(false)} /> : null}
    </div>
  );
}
