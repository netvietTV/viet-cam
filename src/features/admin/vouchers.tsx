// Mã giảm giá (chương trình khuyến mãi): danh sách theo trạng thái thật (đang chạy / sắp chạy /
// hết hạn / hết lượt / tạm dừng), tạo – sửa – xoá, xem trước số tiền giảm.
// Mọi kiểm tra đều chạy lại ở server (server/routes/admin/marketing.js · readVoucher).

import { DateTimePicker } from '../../components/date-picker.tsx';
import { Icon } from '../../components/icon.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { createVoucher, deleteVoucher, fetchVouchers, saveVoucher, setVoucherActive } from '../../services/admin.ts';
import { toast } from '../../features/toast/store.ts';
import { errorMessage } from '../../lib/api.ts';
import { money } from '../../lib/money.ts';
import { canWrite } from '../../admin/perms.ts';
import { Chip, Modal, confirmDialog } from './ui.tsx';
import type { AdminVoucher, VouchersResponse } from '../../types/admin.ts';

const STATUS: Record<string, { label: string; tone: string }> = {
  running: { label: 'Đang chạy', tone: 'green' },
  scheduled: { label: 'Sắp chạy', tone: 'blue' },
  expired: { label: 'Hết hạn', tone: 'grey' },
  exhausted: { label: 'Hết lượt', tone: 'red' },
  paused: { label: 'Tạm dừng', tone: 'grey' },
};

function toLocalInput(seconds: number | null | undefined): string {
  if (!seconds) return '';
  const d = new Date(seconds * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function fromLocalInput(value: string): number | null {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
}
function shortTime(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Cùng công thức với server/routes/orders.js validateVoucher. */
export function previewDiscount(kind: string, value: number, maxDiscount: number, minOrder: number, subtotal: number): number {
  if (!subtotal || subtotal < minOrder) return 0;
  let discount = kind === 'percent' ? Math.round((subtotal * value) / 100) : value;
  if (maxDiscount) discount = Math.min(discount, maxDiscount);
  return Math.min(discount, subtotal);
}

function describe(v: AdminVoucher): string {
  const parts = [v.kind === 'percent' ? 'Giảm ' + v.value + '%' + (v.maxDiscount ? ' (tối đa ' + money(v.maxDiscount) + ')' : '') : 'Giảm ' + money(v.value)];
  if (v.minOrder) parts.push('đơn từ ' + money(v.minOrder));
  return parts.join(' · ');
}

function VoucherForm({ voucher, onClose, onSaved }: { voucher: AdminVoucher | null; onClose: () => void; onSaved: () => void }) {
  const isEdit = !!voucher;
  const [form, setForm] = React.useState({
    code: voucher ? voucher.code : '',
    label: voucher ? voucher.label : '',
    kind: voucher ? voucher.kind : 'percent',
    value: voucher ? String(voucher.value) : '',
    maxDiscount: voucher && voucher.maxDiscount ? String(voucher.maxDiscount) : '',
    minOrder: voucher && voucher.minOrder ? String(voucher.minOrder) : '',
    startsAt: toLocalInput(voucher ? voucher.startsAt : 0),
    expiresAt: toLocalInput(voucher ? voucher.expiresAt : 0),
    usageLimit: voucher && voucher.usageLimit ? String(voucher.usageLimit) : '',
    perCustomerLimit: voucher && voucher.perCustomerLimit ? String(voucher.perCustomerLimit) : '',
    active: voucher ? voucher.active : true,
  });
  const [sample, setSample] = React.useState('500000');
  const [error, setError] = React.useState('');
  const [codeError, setCodeError] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const set = (key: string, value: any) => setForm((current) => ({ ...current, [key]: value }));
  const field = (key: keyof typeof form) => ({
    value: form[key] as string,
    onChange: (event: any) => set(key, event.target.value),
  });

  const num = (v: string) => (v.trim() === '' ? 0 : Number(v));
  const previewValue = previewDiscount(form.kind, num(form.value), form.kind === 'percent' ? num(form.maxDiscount) : 0, num(form.minOrder), num(sample));

  const save = async () => {
    setError('');
    setCodeError('');
    const code = form.code.trim().toUpperCase();
    if (!isEdit && !/^[A-Z0-9_-]{3,30}$/.test(code)) {
      setCodeError('Mã gồm 3–30 ký tự: chữ không dấu, số, gạch ngang hoặc gạch dưới');
      return;
    }
    const startsAt = fromLocalInput(form.startsAt);
    const expiresAt = fromLocalInput(form.expiresAt);
    if (startsAt && expiresAt && expiresAt <= startsAt) {
      setError('Thời gian kết thúc phải sau thời gian bắt đầu');
      return;
    }
    const body = {
      code,
      label: form.label.trim(),
      kind: form.kind,
      value: num(form.value),
      maxDiscount: form.kind === 'percent' ? num(form.maxDiscount) || null : null,
      minOrder: num(form.minOrder),
      startsAt,
      expiresAt,
      usageLimit: num(form.usageLimit) || null,
      perCustomerLimit: num(form.perCustomerLimit) || null,
      active: form.active,
    };
    setSaving(true);
    try {
      if (isEdit && voucher) await saveVoucher(voucher.code, body);
      else await createVoucher(body);
      toast(isEdit ? 'Đã lưu mã ' + voucher!.code : 'Đã tạo mã ' + code, 'ok');
      onSaved();
    } catch (saveError: any) {
      const data = saveError && saveError.data;
      if (data && data.field === 'code') setCodeError(errorMessage(saveError));
      else setError(errorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEdit ? 'Sửa mã ' + voucher!.code : 'Tạo mã giảm giá'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Huỷ</button>
          <button className="btn" type="button" id="voucher-save" disabled={saving} onClick={save}>
            {saving ? 'Đang lưu…' : isEdit ? 'Lưu thay đổi' : 'Tạo mã'}
          </button>
        </>
      }
    >
      <div className="grid-2">
        <div className="field">
          <label htmlFor="vc-code">Mã (khách nhập khi thanh toán)</label>
          <input
            className={'input adm-code' + (codeError ? ' input-error' : '')}
            id="vc-code"
            value={form.code}
            disabled={isEdit}
            maxLength={30}
            placeholder="VD: GAOMOI10"
            onChange={(event: any) => set('code', event.target.value.toUpperCase().replace(/\s+/g, ''))}
          />
          {codeError ? <div className="field-error">{codeError}</div> : isEdit ? <div className="tiny muted">Không đổi được mã sau khi tạo.</div> : null}
        </div>
        <div className="field">
          <label htmlFor="vc-label">Mô tả hiển thị cho khách</label>
          <input className="input" id="vc-label" maxLength={120} placeholder="VD: Giảm 10% cho đơn đầu tiên" {...field('label')} />
        </div>
      </div>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="vc-kind">Loại giảm giá</label>
          <select className="select" id="vc-kind" value={form.kind} onChange={(event: any) => set('kind', event.target.value)}>
            <option value="percent">Theo phần trăm (%)</option>
            <option value="fixed">Số tiền cố định (₫)</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="vc-value">{form.kind === 'percent' ? 'Giảm bao nhiêu %' : 'Giảm bao nhiêu ₫'}</label>
          <input className="input" id="vc-value" type="number" min={1} max={form.kind === 'percent' ? 100 : undefined} {...field('value')} />
        </div>
      </div>

      <div className="grid-2">
        {form.kind === 'percent' ? (
          <div className="field">
            <label htmlFor="vc-max">Giảm tối đa (₫)</label>
            <input className="input" id="vc-max" type="number" min={0} placeholder="Để trống = không giới hạn" {...field('maxDiscount')} />
          </div>
        ) : (
          <div />
        )}
        <div className="field">
          <label htmlFor="vc-min">Áp dụng cho đơn từ (₫)</label>
          <input className="input" id="vc-min" type="number" min={0} placeholder="0 = mọi đơn" {...field('minOrder')} />
        </div>
      </div>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="vc-start">Bắt đầu</label>
          <DateTimePicker id="vc-start" value={form.startsAt as string} onChange={(v) => set('startsAt', v)} />
          <div className="tiny muted">Để trống = áp dụng ngay</div>
        </div>
        <div className="field">
          <label htmlFor="vc-end">Kết thúc</label>
          <DateTimePicker id="vc-end" value={form.expiresAt as string} defaultTime="23:59" onChange={(v) => set('expiresAt', v)} />
          <div className="tiny muted">Để trống = không hết hạn</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="vc-limit">Tổng số lượt dùng</label>
          <input className="input" id="vc-limit" type="number" min={1} placeholder="Để trống = không giới hạn" {...field('usageLimit')} />
          {isEdit && voucher!.usedCount ? <div className="tiny muted">{'Đã dùng ' + voucher!.usedCount + ' lượt'}</div> : null}
        </div>
        <div className="field">
          <label htmlFor="vc-per">Số lượt mỗi khách</label>
          <input className="input" id="vc-per" type="number" min={1} placeholder="Để trống = không giới hạn" {...field('perCustomerLimit')} />
        </div>
      </div>

      <label className="pe-check" style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '4px 0 14px' }}>
        <input type="checkbox" checked={form.active} onChange={(event: any) => set('active', event.target.checked)} />
        <span>Bật mã (tắt để tạm dừng mà không xoá)</span>
      </label>

      <div className="voucher-preview">
        <div className="voucher-preview-head">
          <Icon name="calculator" size={16} />
          <b>Xem trước</b>
        </div>
        <div className="voucher-preview-row">
          <label htmlFor="vc-sample">Đơn hàng</label>
          <input className="input" id="vc-sample" type="number" min={0} value={sample} onChange={(event: any) => setSample(event.target.value)} />
          <span>→ giảm <b>{money(previewValue)}</b>, khách trả <b>{money(Math.max(0, num(sample) - previewValue))}</b> (chưa gồm phí ship)</span>
        </div>
        {num(sample) && num(sample) < num(form.minOrder) ? <div className="tiny muted">Đơn chưa đạt giá trị tối thiểu nên chưa được giảm.</div> : null}
      </div>

      {error ? <div className="form-error">{error}</div> : null}
    </Modal>
  );
}

export function VouchersPanel() {
  const vouchers = useLoad<VouchersResponse>(() => fetchVouchers(), []);
  const [filter, setFilter] = React.useState('all');
  const [modal, setModal] = React.useState<{ voucher: AdminVoucher | null } | null>(null);
  const writable = canWrite('marketing');

  const list = vouchers.data ? vouchers.data.vouchers : [];
  const counts: Record<string, number> = { all: list.length };
  list.forEach((v) => { counts[v.status] = (counts[v.status] || 0) + 1; });
  const shown = filter === 'all' ? list : list.filter((v) => v.status === filter);

  const toggle = async (v: AdminVoucher) => {
    try {
      await setVoucherActive(v.code, !v.active);
      toast(!v.active ? 'Đã bật mã ' + v.code : 'Đã tạm dừng mã ' + v.code, 'ok');
      vouchers.reload();
    } catch (toggleError) {
      toast(errorMessage(toggleError), 'err');
    }
  };

  const remove = async (v: AdminVoucher) => {
    const ok = await confirmDialog({
      title: 'Xoá mã ' + v.code + '?',
      message: 'Chỉ xoá được mã chưa dùng trong đơn nào. Mã đã dùng hãy tạm dừng để giữ lịch sử.',
      confirmLabel: 'Xoá mã',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteVoucher(v.code);
      toast('Đã xoá mã ' + v.code, 'ok');
      vouchers.reload();
    } catch (deleteError) {
      toast(errorMessage(deleteError), 'err');
    }
  };

  const tabs = ['all', 'running', 'scheduled', 'paused', 'expired', 'exhausted'].filter((k) => k === 'all' || counts[k]);

  return (
    <section className="adm-panel">
      <div className="adm-panel-head">
        <h2>Mã giảm giá</h2>
        {writable ? (
          <button className="btn btn-sm" type="button" id="voucher-new" onClick={() => setModal({ voucher: null })}>
            <Icon name="plus" size={14} /> Tạo mã
          </button>
        ) : null}
      </div>
      <div className="adm-panel-body">
        {tabs.length > 1 ? (
          <div className="voucher-tabs">
            {tabs.map((k) => (
              <button key={k} type="button" className={'voucher-tab' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>
                {k === 'all' ? 'Tất cả' : STATUS[k].label} <span>{counts[k] || 0}</span>
              </button>
            ))}
          </div>
        ) : null}
        {vouchers.loading && !vouchers.data ? (
          <p className="tiny muted">Đang tải…</p>
        ) : vouchers.error && !vouchers.data ? (
          <p className="form-error">{vouchers.error}</p>
        ) : (
          <div className="adm-list">
            {shown.map((v) => {
              const st = STATUS[v.status] || STATUS.paused;
              return (
                <div className="adm-list-row voucher-row" key={v.code}>
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span className="voucher-row-top">
                      <b className="adm-code">{v.code}</b>
                      <Chip tone={st.tone}>{st.label}</Chip>
                    </span>
                    <div className="tiny">{v.label || describe(v)}</div>
                    <div className="tiny muted">
                      {v.label ? describe(v) + ' · ' : ''}
                      {v.startsAt ? 'từ ' + shortTime(v.startsAt) + ' ' : ''}
                      {v.expiresAt ? 'đến ' + shortTime(v.expiresAt) : v.startsAt ? '' : 'không thời hạn'}
                      {' · đã dùng ' + v.usedCount + (v.usageLimit ? '/' + v.usageLimit : '') + ' lượt'}
                      {v.perCustomerLimit ? ' · ' + v.perCustomerLimit + ' lượt/khách' : ''}
                    </div>
                  </span>
                  {writable ? (
                    <span className="voucher-actions">
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => setModal({ voucher: v })}>Sửa</button>
                      <button className={'btn btn-sm ' + (v.active ? 'btn-ghost' : 'btn-green')} type="button" data-voucher={v.code} onClick={() => toggle(v)}>
                        {v.active ? 'Tạm dừng' : 'Bật'}
                      </button>
                      {!v.usedCount ? (
                        <button className="btn btn-ghost btn-sm" type="button" aria-label={'Xoá mã ' + v.code} title="Xoá mã" onClick={() => remove(v)}>
                          <Icon name="trash-2" size={14} />
                        </button>
                      ) : null}
                    </span>
                  ) : null}
                </div>
              );
            })}
            {!shown.length ? <p className="tiny muted">{list.length ? 'Không có mã ở trạng thái này.' : 'Chưa có mã giảm giá.'}</p> : null}
          </div>
        )}
      </div>
      {modal ? (
        <VoucherForm
          voucher={modal.voucher}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            vouchers.reload();
          }}
        />
      ) : null}
    </section>
  );
}
