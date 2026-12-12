// Phân hệ 2 — Quản lý sản phẩm (thêm/sửa/ẩn, tìm kiếm, xuất danh mục).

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
import { EmptyRow, ExportBar, Modal, ModuleHead, Pager, SearchBox } from './ui.tsx';
import type { AdminProduct, AdminProductsResponse } from '../../types/admin.ts';
import type { Category } from '../../types/index.ts';

interface FormState {
  name: string;
  categorySlug: string;
  brand: string;
  price: string;
  priceOld: string;
  flashPrice: string;
  stock: string;
  badge: string;
  thumb: string;
  short: string;
  description: string;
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
    badge: '',
    thumb: '',
    short: '',
    description: '',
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
    badge: product.badge || '',
    thumb: product.thumb || '',
    short: product.short || '',
    description: product.description || '',
  };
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
      flashPrice: Number(form.flashPrice),
      stock: Number(form.stock),
      badge: form.badge.trim(),
      thumb: form.thumb.trim(),
      short: form.short.trim(),
      description: form.description.trim(),
    };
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
        </div>
        <div className="field">
          <label htmlFor="ap-old">Giá gốc (₫)</label>
          <input className="input" id="ap-old" type="number" min={0} {...field('priceOld')} />
        </div>
        <div className="field">
          <label htmlFor="ap-flash">Giá flash sale</label>
          <input className="input" id="ap-flash" type="number" min={0} {...field('flashPrice')} />
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="ap-stock">Tồn kho</label>
          <input className="input" id="ap-stock" type="number" min={0} {...field('stock')} />
        </div>
        <div className="field">
          <label htmlFor="ap-badge">Nhãn (tuỳ chọn)</label>
          <input className="input" id="ap-badge" placeholder="BÁN CHẠY" {...field('badge')} />
        </div>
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

  const { data, error, loading, reload } = useLoad<AdminProductsResponse & { categories: Category[] }>(async () => {
    const [products, categories] = await Promise.all([
      fetchAdminProducts(1, applied),
      fetchCategories().catch(() => [] as Category[]),
    ]);
    return { ...products, categories };
  }, [applied]);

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
      const result = await fetchAdminProducts(next, applied);
      setRows((current) => [...current, ...(result.products || [])]);
      setPage(next);
      setHasMore(!!result.hasMore);
    } catch (loadError) {
      toast(errorMessage(loadError), 'err');
    } finally {
      setLoadingMore(false);
    }
  };

  const archive = async (product: AdminProduct) => {
    if (!window.confirm('Ẩn sản phẩm "' + product.name + '" khỏi cửa hàng?')) return;
    try {
      await archiveProduct(product.id);
      toast('Đã ẩn sản phẩm', 'ok');
      reload();
    } catch (archiveError) {
      toast(errorMessage(archiveError), 'err');
    }
  };

  const restore = async (product: AdminProduct) => {
    try {
      await restoreProduct(product.id);
      toast('Đã bán lại sản phẩm', 'ok');
      reload();
    } catch (restoreError) {
      toast(errorMessage(restoreError), 'err');
    }
  };

  const remove = async (product: AdminProduct) => {
    const confirmed = window.confirm(
      'Xoá vĩnh viễn sản phẩm "' +
        product.name +
        '"?\n\nSản phẩm sẽ bị gỡ khỏi catalogue và không thể hoàn tác. Các đơn hàng cũ vẫn giữ nguyên.',
    );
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
            { key: 'name', label: 'Sản phẩm' },
            { key: 'category', label: 'Danh mục' },
            { key: 'price', label: 'Giá bán', type: 'number' },
            { key: 'stock', label: 'Tồn kho', type: 'number' },
            { key: 'sold', label: 'Đã bán', type: 'number' },
            { key: 'active', label: 'Trạng thái' },
          ]}
          rows={rows.map((product) => ({
            name: product.name,
            category: product.categorySlug,
            price: product.price,
            stock: product.stock,
            sold: product.sold,
            active: product.active ? 'Đang bán' : 'Đã ẩn',
          }))}
        />
        <button className="btn btn-sm" type="button" id="add-product" onClick={() => setModal({ product: null })}>
          <Icon name="plus" size={15} /> Thêm sản phẩm
        </button>
      </ModuleHead>

      <section className="adm-panel adm-table-tight">
        <div className="tbl-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th>Giá</th>
                <th>Tồn</th>
                <th>Đã bán</th>
                <th>Trạng thái</th>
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
                    <b>{money(product.price)}</b>
                    {product.flashPrice ? (
                      <div className="tiny" style={{ color: 'var(--brand)' }}>{'Flash ' + money(product.flashPrice)}</div>
                    ) : null}
                  </td>
                  <td>{product.stock}</td>
                  <td>{product.sold}</td>
                  <td>{product.active ? <span className="chip chip-green">Đang bán</span> : <span className="chip chip-grey">Đã ẩn</span>}</td>
                  <td className="adm-nowrap">
                    <button className="btn btn-ghost btn-sm" type="button" data-edit={product.id} onClick={() => setModal({ product })}>
                      Sửa
                    </button>{' '}
                    {product.active ? (
                      <button className="btn btn-ghost btn-sm" type="button" data-archive={product.id} onClick={() => archive(product)}>
                        Ẩn
                      </button>
                    ) : (
                      <button className="btn btn-ghost btn-sm" type="button" data-restore={product.id} onClick={() => restore(product)}>
                        Bán lại
                      </button>
                    )}{' '}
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
              {!rows.length ? <EmptyRow colSpan={6} text="Không tìm thấy sản phẩm nào." /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={page} hasMore={hasMore} loading={loadingMore} onMore={loadMore} total={data.total} />
      </section>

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
