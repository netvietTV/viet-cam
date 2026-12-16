// Phân hệ 2 — Quản lý sản phẩm (thêm/sửa, bật/tắt hiển thị, lọc theo trạng thái, tìm kiếm, xuất danh mục).

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import {
  archiveProduct,
  createProduct,
  deleteProduct,
  fetchAdminProducts,
  restoreProduct,
  updateProduct,
  uploadImage,
} from '../../services/admin.ts';
import { fetchCategories } from '../../services/catalog.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { money } from '../../lib/money.ts';
import { EmptyRow, ExportBar, Modal, ModuleHead, Pager, SearchBox, collectAll, confirmDialog } from './ui.tsx';
import type { AdminProduct, AdminProductsResponse } from '../../types/admin.ts';
import type { Category } from '../../types/index.ts';
import { ProductImportModal } from './product-import.tsx';

interface FormState {
  name: string;
  categorySlug: string;
  brand: string;
  price: string;
  priceOld: string;
  flashPrice: string;
  stock: string;
  weightKg: string;
  badge: string;
  thumb: string;
  short: string;
  description: string;
  active: boolean;
}

function emptyForm(categories: Category[]): FormState {
  return {
    name: '',
    categorySlug: categories.length ? categories[0].slug : '',
    brand: 'Việt Cam',
    price: '',
    priceOld: '',
    flashPrice: '',
    stock: '100',
    weightKg: '',
    badge: '',
    thumb: '',
    short: '',
    description: '',
    active: true,
  };
}

function formFrom(product: AdminProduct): FormState {
  return {
    name: product.name || '',
    categorySlug: product.categorySlug || '',
    brand: product.brand || 'Việt Cam',
    price: product.price ? String(product.price) : '',
    priceOld: product.priceOld ? String(product.priceOld) : '',
    flashPrice: product.flashPrice ? String(product.flashPrice) : '',
    stock: String(product.stock ?? 0),
    weightKg: product.weightKg ? String(product.weightKg) : '',
    badge: product.badge || '',
    thumb: product.thumb || '',
    short: product.short || '',
    description: product.description || '',
    active: !!product.active,
  };
}

/** Giá dưới mức này gần như chắc chắn là giá tạm (vd. 1₫ khi tạo nháp). */
const MIN_REAL_PRICE = 1000;

/** Lý do nên kiểm tra lại trước khi cho khách thấy sản phẩm; rỗng = ổn. */
function visibilityWarnings(price: number, stock: number): string[] {
  const warnings: string[] = [];
  // Giá 0 = "Giá liên hệ" (cố ý) — không cảnh báo; chỉ cảnh báo giá dương nhưng quá thấp.
  if (price > 0 && !(price >= MIN_REAL_PRICE)) warnings.push('Giá bán chỉ ' + money(price || 0) + ' — có thể vẫn là giá tạm.');
  if (!(stock > 0)) warnings.push('Tồn kho bằng 0 — khách sẽ thấy sản phẩm nhưng không mua được.');
  return warnings;
}

async function confirmShow(name: string, price: number, stock: number): Promise<boolean> {
  const warnings = visibilityWarnings(price, stock);
  if (!warnings.length) return true;
  return confirmDialog({
    title: 'Hiển thị "' + name + '" trên cửa hàng?',
    message: [...warnings.map((w) => '• ' + w), 'Vẫn hiển thị sản phẩm này?'],
    confirmLabel: 'Vẫn hiển thị',
    tone: 'danger',
  });
}

/** Công tắc bật/tắt hiển thị trên cửa hàng. */
export function VisibilitySwitch({
  checked,
  busy = false,
  onChange,
  id,
  label,
}: {
  checked: boolean;
  busy?: boolean;
  onChange: (next: boolean) => void;
  id?: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      aria-label={label || (checked ? 'Đang hiển thị — bấm để ẩn' : 'Đang ẩn — bấm để hiển thị')}
      className={'vis-switch' + (checked ? ' on' : '') + (busy ? ' busy' : '')}
      disabled={busy}
      onClick={() => onChange(!checked)}
    >
      <span className="vis-track">
        <span className="vis-thumb" />
      </span>
      <span className="vis-text">{checked ? 'Đang hiển thị' : 'Đã ẩn'}</span>
    </button>
  );
}

function ProductForm({
  product,
  categories,
  onClose,
  onSaved,
}: {
  product: AdminProduct | null;
  categories: Category[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = !!product;
  const [form, setForm] = React.useState<FormState>(() => (product ? formFrom(product) : emptyForm(categories)));
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement | null>(null);

  const field = (key: keyof FormState) => ({
    value: form[key],
    onChange: (event: any) => setForm((current) => ({ ...current, [key]: event.target.value })),
  });

  const pickFile = async (event: any) => {
    const file: File | undefined = event.target.files && event.target.files[0];
    if (event.target) event.target.value = ''; // cho phép chọn lại cùng một tệp
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const result = await uploadImage(file);
      setForm((current) => ({ ...current, thumb: result.url }));
      toast('Đã tải ảnh lên', 'ok');
    } catch (uploadError) {
      setError(errorMessage(uploadError));
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    setError('');
    setSaving(true);
    const body = {
      name: form.name.trim(),
      categorySlug: form.categorySlug,
      brand: form.brand.trim(),
      price: Number(form.price),
      priceOld: Number(form.priceOld),
      stock: Number(form.stock),
      weightKg: form.weightKg ? Number(form.weightKg) : null,
      badge: form.badge.trim(),
      thumb: form.thumb.trim(),
      short: form.short.trim(),
      description: form.description.trim(),
      active: form.active,
    };
    if (form.active && !(await confirmShow(body.name || 'sản phẩm', body.price, body.stock))) {
      setSaving(false);
      return;
    }
    try {
      if (isEdit && product) await updateProduct(product.id, body);
      else await createProduct(body);
      toast(isEdit ? 'Đã lưu sản phẩm' : 'Đã tạo sản phẩm', 'ok');
      onSaved();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEdit ? 'Sửa sản phẩm' : 'Thêm sản phẩm mới'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn" type="button" id="ap-save" disabled={saving} onClick={save}>
            {saving ? 'Đang lưu…' : isEdit ? 'Lưu thay đổi' : 'Tạo sản phẩm'}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="ap-name">Tên sản phẩm</label>
        <input className="input" id="ap-name" {...field('name')} />
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="ap-cat">Danh mục</label>
          <select
            className="select"
            id="ap-cat"
            value={form.categorySlug}
            onChange={(event: any) => setForm((current) => ({ ...current, categorySlug: event.target.value }))}
          >
            {categories.map((category) => (
              <option value={category.slug} key={category.slug}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ap-brand">Thương hiệu</label>
          <input className="input" id="ap-brand" {...field('brand')} />
        </div>
      </div>
      <div className="grid-3">
        <div className="field">
          <label htmlFor="ap-price">Giá bán (₫)</label>
          <input className="input" id="ap-price" type="number" min={0} {...field('price')} />
          <div className="tiny muted">Để 0 → hiện "Giá liên hệ" (khách gọi / nhắn Zalo, không đặt online).</div>
        </div>
        <div className="field">
          <label htmlFor="ap-old">Giá gốc (₫)</label>
          <input className="input" id="ap-old" type="number" min={0} {...field('priceOld')} />
        </div>
        <div className="field">
          <label>Giá Flash Sale</label>
          <p className="tiny muted" style={{ margin: '8px 0 0' }}>
            {'Đặt theo chương trình (giá, số suất, khung giờ) ở mục '}
            <a href="/admin/flash-sale">Flash Sale</a>.
          </p>
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="ap-stock">Tồn kho</label>
          <input className="input" id="ap-stock" type="number" min={0} {...field('stock')} />
        </div>
        <div className="field">
          <label htmlFor="ap-weight">Khối lượng tịnh (kg)</label>
          <input className="input" id="ap-weight" type="number" min={0} step="0.1" placeholder="VD: 5" {...field('weightKg')} />
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="ap-badge">Nhãn (tuỳ chọn)</label>
          <input className="input" id="ap-badge" placeholder="BÁN CHẠY" {...field('badge')} />
        </div>
      </div>
      <div className="field vis-field">
        <div>
          <label htmlFor="ap-active">Hiển thị trên cửa hàng</label>
          <span className="hint">
            {form.active ? 'Khách tìm thấy và đặt mua được sản phẩm này.' : 'Sản phẩm được lưu nhưng khách không nhìn thấy.'}
          </span>
        </div>
        <VisibilitySwitch
          id="ap-active"
          checked={form.active}
          onChange={(next) => setForm((current) => ({ ...current, active: next }))}
        />
      </div>
      <div className="field">
        <label htmlFor="ap-thumb">Ảnh sản phẩm</label>
        <div className="img-upload">
          <div className="img-upload-thumb">
            {form.thumb ? (
              <img src={form.thumb} alt="Ảnh xem trước" width={72} height={72} />
            ) : (
              <span className="tiny muted">Chưa có ảnh</span>
            )}
          </div>
          <div className="img-upload-body">
            <div className="img-upload-actions">
              <button
                className="btn btn-ghost btn-sm"
                type="button"
                id="ap-upload"
                disabled={uploading}
                onClick={() => fileRef.current && fileRef.current.click()}
              >
                <Icon name="upload" size={15} /> {uploading ? 'Đang tải ảnh…' : 'Tải ảnh từ máy'}
              </button>
              {form.thumb ? (
                <button
                  className="btn btn-ghost btn-sm"
                  type="button"
                  id="ap-clear-thumb"
                  onClick={() => setForm((current) => ({ ...current, thumb: '' }))}
                >
                  Bỏ ảnh
                </button>
              ) : null}
            </div>
            <input
              ref={fileRef}
              id="ap-thumb-file"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
              style={{ display: 'none' }}
              onChange={pickFile}
            />
            <input className="input" id="ap-thumb" placeholder="hoặc dán link ảnh https://…" {...field('thumb')} />
            <span className="hint">JPG, PNG, WEBP, GIF hoặc AVIF — tối đa 5MB.</span>
          </div>
        </div>
      </div>
      <div className="field">
        <label htmlFor="ap-short">Mô tả ngắn</label>
        <input className="input" id="ap-short" {...field('short')} />
      </div>
      <div className="field">
        <label htmlFor="ap-desc">Mô tả chi tiết</label>
        <textarea className="textarea" id="ap-desc" {...field('description')} />
      </div>
      {error ? <div className="form-error" id="ap-error">{error}</div> : null}
    </Modal>
  );
}

export function ProductsModule() {
  const [applied, setApplied] = React.useState('');
  const [input, setInput] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [rows, setRows] = React.useState<AdminProduct[]>([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [modal, setModal] = React.useState<{ product: AdminProduct | null } | null>(null);
  const [importing, setImporting] = React.useState(false);
  const [statusFilter, setStatusFilter] = React.useState<'' | 'active' | 'hidden'>('');
  const [toggling, setToggling] = React.useState<Record<string, boolean>>({});

  const { data, error, loading, reload } = useLoad<AdminProductsResponse & { categories: Category[] }>(async () => {
    const [products, categories] = await Promise.all([
      fetchAdminProducts(1, applied, statusFilter),
      fetchCategories().catch(() => [] as Category[]),
    ]);
    return { ...products, categories };
  }, [applied, statusFilter]);

  React.useEffect(() => {
    if (!data) return;
    setRows(data.products || []);
    setPage(1);
    setHasMore(!!data.hasMore);
  }, [data]);

  if (loading && !data) return <LoadingRow text="Đang tải sản phẩm…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const categories = data.categories || [];

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchAdminProducts(next, applied, statusFilter);
      setRows((current) => [...current, ...(result.products || [])]);
      setPage(next);
      setHasMore(!!result.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  /** Bật/tắt hiển thị ngay trên bảng (cập nhật giao diện trước, lỗi thì trả lại như cũ). */
  const toggleVisibility = async (product: AdminProduct, next: boolean) => {
    if (next && !(await confirmShow(product.name, product.price, product.stock))) return;
    setToggling((current) => ({ ...current, [product.id]: true }));
    setRows((current) => current.map((row) => (row.id === product.id ? { ...row, active: next } : row)));
    try {
      if (next) await restoreProduct(product.id);
      else await archiveProduct(product.id);
      toast(next ? 'Đã hiển thị "' + product.name + '" trên cửa hàng' : 'Đã ẩn "' + product.name + '"', 'ok');
      // Đang lọc theo trạng thái → sản phẩm vừa đổi không còn thuộc bộ lọc; số đếm cũng đổi.
      reload();
    } catch (toggleError) {
      setRows((current) => current.map((row) => (row.id === product.id ? { ...row, active: !next } : row)));
      toast(errorMessage(toggleError), 'err');
    } finally {
      setToggling((current) => {
        const copy = { ...current };
        delete copy[product.id];
        return copy;
      });
    }
  };

  const remove = async (product: AdminProduct) => {
    const confirmed = await confirmDialog({
      title: 'Xoá vĩnh viễn "' + product.name + '"?',
      message: 'Sản phẩm bị gỡ khỏi cửa hàng và không thể hoàn tác. Các đơn hàng cũ vẫn giữ nguyên.',
      confirmLabel: 'Xoá sản phẩm',
      tone: 'danger',
    });
    if (!confirmed) return;
    try {
      await deleteProduct(product.id);
      toast('Đã xoá sản phẩm', 'ok');
      reload();
    } catch (removeError) {
      toast(errorMessage(removeError), 'err');
    }
  };

  return (
    <>
      <ModuleHead title="Quản lý sản phẩm" sub={'Tổng ' + data.total + ' sản phẩm trong catalogue.'}>
        <SearchBox
          id="adm-prod-search"
          value={input}
          onChange={setInput}
          onSubmit={() => setApplied(input.trim())}
          placeholder="Tìm theo tên sản phẩm"
        />
        <ExportBar
          filename="vietcam-san-pham"
          title="Danh mục sản phẩm"
          columns={[
            // Tên cột trùng với cột của chức năng "Nhập file" → xuất, sửa trong Excel, nhập lại được ngay.
            { key: 'id', label: 'Mã SP' },
            { key: 'name', label: 'Sản phẩm' },
            { key: 'category', label: 'Danh mục' },
            { key: 'price', label: 'Giá bán', type: 'number' },
            { key: 'priceOld', label: 'Giá gốc', type: 'number' },
            { key: 'stock', label: 'Tồn kho', type: 'number' },
            { key: 'weightKg', label: 'Khối lượng (kg)', type: 'number' },
            { key: 'sold', label: 'Đã bán', type: 'number' },
            { key: 'active', label: 'Trạng thái' },
          ]}
          items={rows}
          mapRow={(product) => ({
            id: product.id,
            name: product.name,
            category: product.categorySlug,
            price: product.price,
            priceOld: product.priceOld || '',
            stock: product.stock,
            weightKg: product.weightKg || '',
            sold: product.sold,
            active: product.active ? 'Đang hiển thị' : 'Đã ẩn',
          })}
          loadAll={() => collectAll((page) => fetchAdminProducts(page, applied, statusFilter), 'products')}
        />
        <button className="btn btn-ghost btn-sm" type="button" id="import-products" onClick={() => setImporting(true)}>
          <Icon name="upload" size={15} /> Nhập file
        </button>
        <button className="btn btn-sm" type="button" id="add-product" onClick={() => setModal({ product: null })}>
          <Icon name="plus" size={15} /> Thêm sản phẩm
        </button>
      </ModuleHead>

      <div className="adm-tabs" id="adm-prod-status">
        {([
          ['', 'Tất cả', data.counts ? data.counts.all : null],
          ['active', 'Đang hiển thị', data.counts ? data.counts.active : null],
          ['hidden', 'Đã ẩn', data.counts ? data.counts.hidden : null],
        ] as Array<['' | 'active' | 'hidden', string, number | null]>).map(([value, label, count]) => (
          <button
            key={value || 'all'}
            className={statusFilter === value ? 'active' : ''}
            type="button"
            onClick={() => setStatusFilter(value)}
          >
            {label + (count === null ? '' : ' (' + count + ')')}
          </button>
        ))}
      </div>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th>Giá</th>
                <th>Tồn</th>
                <th>Đã bán</th>
                <th>Hiển thị</th>
                <th></th>
              </tr>
            </thead>
            <tbody id="admin-products">
              {rows.map((product) => (
                <tr key={product.id}>
                  <td>
                    <div className="tbl-prod">
                      <img src={product.thumb} alt="" width={38} height={38} />
                      <div>
                        <div className="bold" style={{ fontSize: 12.5 }}>{product.name}</div>
                        <div className="tiny muted">{product.categorySlug + ' · ' + (product.brand || '')}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <b>{product.price > 0 ? money(product.price) : 'Liên hệ'}</b>
                  </td>
                  <td>{product.stock}</td>
                  <td>{product.sold}</td>
                  <td>
                    <VisibilitySwitch
                      checked={!!product.active}
                      busy={!!toggling[product.id]}
                      onChange={(next) => toggleVisibility(product, next)}
                    />
                  </td>
                  <td className="adm-nowrap">
                    <button className="btn btn-ghost btn-sm" type="button" data-edit={product.id} onClick={() => setModal({ product })}>
                      Sửa
                    </button>{' '}
                    <button
                      className="btn btn-ghost btn-sm"
                      type="button"
                      data-delete={product.id}
                      style={{ color: 'var(--danger-700)' }}
                      aria-label={'Xoá sản phẩm ' + product.name}
                      onClick={() => remove(product)}
                    >
                      <Icon name="trash-2" size={14} /> Xoá
                    </button>
                  </td>
                </tr>
              ))}
              {!rows.length ? (
                <EmptyRow
                  colSpan={6}
                  text={
                    statusFilter === 'hidden'
                      ? 'Không có sản phẩm nào đang ẩn.'
                      : statusFilter === 'active'
                        ? 'Chưa có sản phẩm nào hiển thị trên cửa hàng.'
                        : 'Không tìm thấy sản phẩm nào.'
                  }
                />
              ) : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>

      {importing ? (
        <ProductImportModal
          onClose={() => setImporting(false)}
          onDone={() => {
            setImporting(false);
            reload();
          }}
        />
      ) : null}
      {modal ? (
        <ProductForm
          product={modal.product}
          categories={categories}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            reload();
          }}
        />
      ) : null}
    </>
  );
}
