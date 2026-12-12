// Phân hệ Tăng trưởng — Banner trang chủ: slide lớn + 2 thẻ nhỏ bên phải. Thêm / sửa / bật-tắt /
// sắp xếp / hẹn giờ, có xem trước đúng giao diện khách thấy (dùng chung HeroBanner với trang chủ).

import { Icon } from '../../components/icon.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { PageError } from '../../components/page-error.tsx';
import { HeroBanner } from '../../components/hero-banner.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { createBanner, deleteBanner, fetchBanners, reorderBanners, updateBanner, uploadImage } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { canWrite } from '../../admin/perms.ts';
import { Chip, Modal, ModuleHead, confirmDialog } from './ui.tsx';
import { VisibilitySwitch } from './products.tsx';
import type { Banner } from '../../types/index.ts';
import type { AdminBanner, BannerPayload } from '../../types/admin.ts';

const TONES: [string, string][] = [
  ['red', 'Đỏ'],
  ['green', 'Xanh lá'],
  ['blue', 'Xanh dương'],
  ['dark', 'Tối'],
];

const ICONS = ['zap', 'trending-up', 'gift', 'truck', 'shield-check', 'percent', 'wheat', 'sprout', 'star', 'heart-handshake', 'badge-percent', 'sparkles'];

/** Banner đang chạy tại thời điểm `now` (giây): bật và nằm trong khung hẹn giờ. */
function isLive(banner: AdminBanner, now: number): boolean {
  if (!banner.active) return false;
  if (banner.startsAt && banner.startsAt > now) return false;
  if (banner.endsAt && banner.endsAt < now) return false;
  return true;
}

function scheduleText(banner: AdminBanner, now: number): { label: string; tone: string } {
  if (!banner.active) return { label: 'Đã tắt', tone: 'grey' };
  if (banner.startsAt && banner.startsAt > now) return { label: 'Hẹn từ ' + formatDate(banner.startsAt, true), tone: 'blue' };
  if (banner.endsAt && banner.endsAt < now) return { label: 'Đã hết hạn', tone: 'red' };
  if (banner.endsAt) return { label: 'Đang chạy tới ' + formatDate(banner.endsAt, true), tone: 'green' };
  return { label: 'Đang chạy', tone: 'green' };
}

/** epoch giây ↔ giá trị ô datetime-local (giờ máy người dùng). */
function toLocalInput(epoch: number | null): string {
  if (!epoch) return '';
  const d = new Date(epoch * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function fromLocalInput(value: string): number | null {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
}

function toPreview(form: BannerPayload, id = 'preview'): Banner {
  return {
    id,
    placement: form.placement,
    eyebrow: form.eyebrow,
    title: form.title || 'Tiêu đề banner',
    sub: form.sub,
    image: form.image,
    tone: form.tone,
    icon: form.icon,
    cta: [
      form.cta1Label ? { label: form.cta1Label, href: form.cta1Href || '#' } : null,
      form.cta2Label ? { label: form.cta2Label, href: form.cta2Href || '#' } : null,
    ].filter(Boolean) as Banner['cta'],
  };
}

function emptyForm(placement: 'hero' | 'side'): BannerPayload {
  return {
    placement, eyebrow: '', title: '', sub: '', image: '', tone: placement === 'side' ? 'red' : 'red',
    icon: placement === 'side' ? 'zap' : '', cta1Label: '', cta1Href: '', cta2Label: '', cta2Href: '',
    active: true, startsAt: null, endsAt: null,
  };
}

function fromBanner(banner: AdminBanner): BannerPayload {
  return {
    placement: banner.placement, eyebrow: banner.eyebrow, title: banner.title, sub: banner.sub, image: banner.image,
    tone: banner.tone, icon: banner.icon, cta1Label: banner.cta1Label, cta1Href: banner.cta1Href,
    cta2Label: banner.cta2Label, cta2Href: banner.cta2Href, active: banner.active,
    startsAt: banner.startsAt, endsAt: banner.endsAt,
  };
}

function BannerModal({ banner, placement, sideSample, onClose, onSaved }: {
  banner: AdminBanner | null;
  placement: 'hero' | 'side';
  sideSample: Banner[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = React.useState<BannerPayload>(() => (banner ? fromBanner(banner) : emptyForm(placement)));
  const [saving, setSaving] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [error, setError] = React.useState('');
  const fileRef = React.useRef<HTMLInputElement>(null);
  const isHero = form.placement === 'hero';

  const field = (key: keyof BannerPayload) => ({
    value: (form[key] as string) || '',
    onChange: (event: any) => setForm((current) => ({ ...current, [key]: event.target.value })),
  });

  const pickFile = async (event: any) => {
    const file: File | undefined = event.target.files && event.target.files[0];
    if (event.target) event.target.value = '';
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const result = await uploadImage(file);
      setForm((current) => ({ ...current, image: result.url }));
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
    try {
      if (banner) await updateBanner(banner.id, form);
      else await createBanner(form);
      toast(banner ? 'Đã lưu banner' : 'Đã thêm banner', 'ok');
      onSaved();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  };

  const preview = toPreview(form);

  return (
    <Modal
      title={(banner ? 'Sửa ' : 'Thêm ') + (isHero ? 'slide lớn' : 'thẻ nhỏ')}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
          <button className="btn" type="button" id="banner-save" disabled={saving || uploading} onClick={save}>
            {saving ? 'Đang lưu…' : banner ? 'Lưu thay đổi' : 'Thêm banner'}
          </button>
        </>
      }
    >
      <div className="banner-preview-box">
        <div className="tiny muted" style={{ marginBottom: 6 }}>Xem trước</div>
        <div className="banner-preview">
          {isHero ? (
            <HeroBanner hero={[preview]} side={sideSample} preview />
          ) : (
            <div className="banner-preview-side">
              <HeroBanner hero={[]} side={[preview]} preview />
            </div>
          )}
        </div>
      </div>

      {isHero ? (
        <div className="field">
          <label htmlFor="bn-eyebrow">Dòng chữ nhỏ phía trên (tuỳ chọn)</label>
          <input className="input" id="bn-eyebrow" maxLength={60} placeholder="VD: Gạo Việt cho bữa cơm Việt" {...field('eyebrow')} />
        </div>
      ) : null}
      <div className="field">
        <label htmlFor="bn-title">Tiêu đề</label>
        <input className="input" id="bn-title" maxLength={120} {...field('title')} />
      </div>
      <div className="field">
        <label htmlFor="bn-sub">Mô tả ngắn</label>
        <textarea className="textarea" id="bn-sub" maxLength={240} rows={2} {...field('sub')} />
      </div>

      <div className="field">
        <label htmlFor="bn-image">{isHero ? 'Ảnh nền (bắt buộc)' : 'Ảnh nền (tuỳ chọn — để trống sẽ dùng màu)'}</label>
        <div className="img-upload">
          <div className="img-upload-thumb" style={{ width: 120 }}>
            {form.image ? <img src={form.image} alt="Ảnh banner" style={{ width: 120, height: 72, objectFit: 'cover' }} /> : <span className="tiny muted">Chưa có ảnh</span>}
          </div>
          <div className="img-upload-body">
            <div className="img-upload-actions">
              <button className="btn btn-ghost btn-sm" type="button" id="bn-upload" disabled={uploading} onClick={() => fileRef.current && fileRef.current.click()}>
                <Icon name="upload" size={15} /> {uploading ? 'Đang tải ảnh…' : 'Tải ảnh từ máy'}
              </button>
              {form.image ? (
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setForm((current) => ({ ...current, image: '' }))}>
                  Bỏ ảnh
                </button>
              ) : null}
            </div>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" style={{ display: 'none' }} onChange={pickFile} />
            <input className="input" id="bn-image" placeholder="hoặc dán link ảnh https://…" {...field('image')} />
            <span className="hint">
              {isHero ? 'Nên dùng ảnh ngang tối thiểu 1600×600px, chủ thể đặt lệch phải (bên trái có lớp phủ tối để đọc chữ).' : 'Ảnh ngang khoảng 600×400px.'} Tối đa 5MB.
            </span>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="bn-c1l">{isHero ? 'Nút chính — chữ' : 'Chữ liên kết'}</label>
          <input className="input" id="bn-c1l" maxLength={40} placeholder="VD: Xem gạo đặc sản" {...field('cta1Label')} />
        </div>
        <div className="field">
          <label htmlFor="bn-c1h">{isHero ? 'Nút chính — link' : 'Link khi bấm vào thẻ'}</label>
          <input className="input" id="bn-c1h" placeholder="/danh-muc/gao-dac-san" {...field('cta1Href')} />
        </div>
      </div>
      {isHero ? (
        <div className="grid-2">
          <div className="field">
            <label htmlFor="bn-c2l">Nút phụ — chữ (tuỳ chọn)</label>
            <input className="input" id="bn-c2l" maxLength={40} {...field('cta2Label')} />
          </div>
          <div className="field">
            <label htmlFor="bn-c2h">Nút phụ — link</label>
            <input className="input" id="bn-c2h" placeholder="/trang/chuong-trinh-bao-hiem" {...field('cta2Href')} />
          </div>
        </div>
      ) : (
        <div className="grid-2">
          <div className="field">
            <label htmlFor="bn-tone">Màu nền</label>
            <select className="select" id="bn-tone" {...field('tone')}>
              {TONES.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Biểu tượng</label>
            <div className="icon-picker" role="radiogroup" aria-label="Biểu tượng">
              {ICONS.map((name) => (
                <button
                  key={name}
                  type="button"
                  role="radio"
                  aria-checked={form.icon === name}
                  aria-label={name}
                  className={form.icon === name ? 'on' : undefined}
                  onClick={() => setForm((current) => ({ ...current, icon: current.icon === name ? '' : name }))}
                >
                  <Icon name={name} size={16} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      <p className="tiny muted" style={{ marginTop: -4 }}>
        Link trong web bắt đầu bằng <code>/</code> (VD <code>/danh-muc/gao-nep</code>); link ngoài bắt đầu bằng <code>https://</code>.
      </p>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="bn-start">Bắt đầu hiển thị (tuỳ chọn)</label>
          <input
            className="input"
            id="bn-start"
            type="datetime-local"
            value={toLocalInput(form.startsAt)}
            onChange={(event: any) => setForm((current) => ({ ...current, startsAt: fromLocalInput(event.target.value) }))}
          />
        </div>
        <div className="field">
          <label htmlFor="bn-end">Kết thúc (tuỳ chọn)</label>
          <input
            className="input"
            id="bn-end"
            type="datetime-local"
            value={toLocalInput(form.endsAt)}
            onChange={(event: any) => setForm((current) => ({ ...current, endsAt: fromLocalInput(event.target.value) }))}
          />
        </div>
      </div>
      <div className="field vis-field">
        <div>
          <b>Hiển thị trên trang chủ</b>
          <div className="tiny muted">Tắt để lưu nháp. Có hẹn giờ thì chỉ hiện trong khoảng thời gian đã chọn.</div>
        </div>
        <VisibilitySwitch id="bn-active" checked={form.active} onChange={(next) => setForm((current) => ({ ...current, active: next }))} />
      </div>
      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  );
}

function BannerList({ title, hint, items, editable, now, onEdit, onChanged }: {
  title: string;
  hint: string;
  items: AdminBanner[];
  editable: boolean;
  now: number;
  onEdit: (banner: AdminBanner) => void;
  onChanged: () => void;
}) {
  const [busy, setBusy] = React.useState('');

  const run = async (id: string, task: () => Promise<unknown>, message: string) => {
    setBusy(id);
    try {
      await task();
      toast(message, 'ok');
      onChanged();
    } catch (taskError) {
      toast(errorMessage(taskError), 'err');
    } finally {
      setBusy('');
    }
  };

  const move = (index: number, step: number) => {
    const next = items.map((item) => item.id);
    const target = index + step;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    run(items[index].id, () => reorderBanners(next), 'Đã đổi thứ tự');
  };

  return (
    <section className="adm-panel" style={{ marginTop: 16 }}>
      <div className="adm-panel-head" style={{ padding: '12px 14px' }}>
        <b>{title}</b>
        <div className="tiny muted">{hint}</div>
      </div>
      <div className="banner-list">
        {items.map((banner, index) => {
          const state = scheduleText(banner, now);
          return (
            <div key={banner.id} className={'banner-row' + (isLive(banner, now) ? '' : ' dim')} data-banner={banner.id}>
              <div className={'banner-thumb ' + (banner.tone || 'red')}>
                {banner.image ? <img src={banner.image} alt="" loading="lazy" /> : banner.icon ? <Icon name={banner.icon} size={22} /> : null}
              </div>
              <div className="banner-info">
                <b>{banner.title}</b>
                <div className="tiny muted">{banner.sub || '—'}</div>
                <div className="tiny" style={{ marginTop: 4, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <Chip tone={state.tone}>{state.label}</Chip>
                  {banner.cta.map((cta) => (
                    <span key={cta.label} className="muted">{cta.label + ' → ' + cta.href}</span>
                  ))}
                </div>
              </div>
              {editable ? (
                <div className="banner-actions">
                  <button className="btn btn-ghost btn-sm" type="button" aria-label="Lên trên" disabled={index === 0 || !!busy} onClick={() => move(index, -1)}>
                    <Icon name="arrow-up" size={14} />
                  </button>
                  <button className="btn btn-ghost btn-sm" type="button" aria-label="Xuống dưới" disabled={index === items.length - 1 || !!busy} onClick={() => move(index, 1)}>
                    <Icon name="arrow-down" size={14} />
                  </button>
                  <VisibilitySwitch
                    checked={banner.active}
                    busy={busy === banner.id}
                    label={banner.active ? 'Đang bật — bấm để tắt' : 'Đang tắt — bấm để bật'}
                    onChange={(next) => run(banner.id, () => updateBanner(banner.id, { active: next }), next ? 'Đã bật banner' : 'Đã tắt banner')}
                  />
                  <button className="btn btn-ghost btn-sm" type="button" data-edit-banner={banner.id} onClick={() => onEdit(banner)}>
                    Sửa
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    type="button"
                    data-delete-banner={banner.id}
                    disabled={!!busy}
                    title="Xoá banner"
                    aria-label={'Xoá banner ' + banner.title}
                    onClick={async () => {
                      const ok = await confirmDialog({
                        title: 'Xoá banner "' + banner.title + '"?',
                        message: 'Không khôi phục được. Muốn tạm ẩn thì dùng công tắc hiển thị.',
                        confirmLabel: 'Xoá banner',
                        tone: 'danger',
                      });
                      if (ok) run(banner.id, () => deleteBanner(banner.id), 'Đã xoá banner');
                    }}
                  >
                    <Icon name="trash-2" size={14} />
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
        {!items.length ? <div className="tiny muted" style={{ padding: 16 }}>Chưa có banner nào.</div> : null}
      </div>
    </section>
  );
}

export function BannersModule() {
  const { data, error, loading, reload } = useLoad(() => fetchBanners(), []);
  const [modal, setModal] = React.useState<{ banner: AdminBanner | null; placement: 'hero' | 'side' } | null>(null);

  if (loading && !data) return <LoadingRow text="Đang tải banner…" />;
  if (error || !data) return <PageError message={error || 'Vui lòng thử lại.'} />;

  const editable = canWrite('banner');
  const now = Math.floor(Date.now() / 1000);
  const hero = data.banners.filter((banner) => banner.placement === 'hero');
  const side = data.banners.filter((banner) => banner.placement === 'side');
  const liveHero = hero.filter((banner) => isLive(banner, now));
  const liveSide = side.filter((banner) => isLive(banner, now)).slice(0, 2);

  return (
    <>
      <ModuleHead title="Banner trang chủ" sub="Thay đổi hiển thị trên trang chủ sau tối đa 1 phút.">
        {editable ? (
          <>
            <button className="btn btn-sm" type="button" id="add-hero" onClick={() => setModal({ banner: null, placement: 'hero' })}>
              <Icon name="plus" size={14} /> Thêm slide lớn
            </button>
            <button className="btn btn-ghost btn-sm" type="button" id="add-side" onClick={() => setModal({ banner: null, placement: 'side' })}>
              <Icon name="plus" size={14} /> Thêm thẻ nhỏ
            </button>
          </>
        ) : null}
      </ModuleHead>

      <section className="adm-panel" style={{ padding: 14 }}>
        <div className="tiny muted" style={{ marginBottom: 8 }}>
          Xem trước trang chủ lúc này — {liveHero.length} slide đang chạy, {liveSide.length}/2 thẻ nhỏ.
        </div>
        <div className="banner-preview">
          <HeroBanner hero={liveHero} side={liveSide} preview={false} />
        </div>
        {!liveHero.length ? (
          <p className="tiny" style={{ color: 'var(--danger)', marginBottom: 0 }}>
            Chưa có slide nào đang chạy — trang chủ đang dùng banner mặc định.
          </p>
        ) : null}
      </section>

      <BannerList
        title="Slide lớn"
        hint="Tự chuyển sau 6 giây, theo thứ tự bên dưới. Tối đa 8 slide."
        items={hero}
        editable={editable}
        now={now}
        onEdit={(banner) => setModal({ banner, placement: 'hero' })}
        onChanged={reload}
      />
      <BannerList
        title="Thẻ nhỏ bên phải"
        hint="Trang chủ hiện 2 thẻ đầu tiên đang chạy."
        items={side}
        editable={editable}
        now={now}
        onEdit={(banner) => setModal({ banner, placement: 'side' })}
        onChanged={reload}
      />

      {modal ? (
        <BannerModal
          banner={modal.banner}
          placement={modal.placement}
          sideSample={liveSide.length ? liveSide.map((b) => ({ ...b })) : []}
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
