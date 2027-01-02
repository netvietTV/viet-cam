// Nút của khách trên một đơn: "Huỷ đơn" (chờ xác nhận + chưa thanh toán), "Yêu cầu huỷ và hoàn tiền" (đã thanh toán, chưa giao)
// và "Đặt lại" (đơn đã huỷ).

import { ConfirmDialog } from './confirm-dialog.tsx';
import { Icon } from './icon.tsx';
import { RefundButton, canRequestRefund } from './refund-request.tsx';
import { addToCart } from '../features/cart/store.ts';
import { toast } from '../features/toast/store.ts';
import { errorMessage } from '../lib/api.ts';
import { navigate } from '../lib/router.ts';
import { WHOLESALE_DRAFT_KEY } from '../lib/wholesale.js';
import { fetchProduct } from '../services/catalog.ts';
import { cancelOrder } from '../services/orders.ts';
import type { Order, OrderRefund } from '../types/index.ts';

export const canCancelOrder = (order: Order) => order.status === 'pending' && (order.paymentStatus || 'unpaid') === 'unpaid';

/** Đưa lại hàng của đơn: đơn theo tấn → điền sẵn ô đặt sỉ; đơn theo túi → thêm vào giỏ với giá và tồn kho hiện tại. */
async function reorder(order: Order): Promise<void> {
  const items = order.items || [];
  if (items.some((it) => it.unit === 'kg')) {
    const rows = items.filter((it) => it.unit === 'kg').map((it) => ({ line: it.name, tons: String(it.qty / 1000).replace('.', ',') }));
    try { sessionStorage.setItem(WHOLESALE_DRAFT_KEY, JSON.stringify(rows)); } catch (_) { /* trình duyệt chặn lưu trữ: khách tự chọn lại */ }
    navigate('/yeu-cau-bao-gia?dat=1');
    return;
  }
  const missing: string[] = [];
  let added = 0;
  await Promise.all(items.map(async (it) => {
    const product = it.productId ? await fetchProduct(it.productId).then((r) => r.product).catch(() => null) : null;
    if (!product || !(Number(product.finalPrice || product.price) > 0) || !(Number(product.stock) > 0)) { missing.push(it.name); return; }
    addToCart(product, it.qty);
    added += 1;
  }));
  if (missing.length) toast('Hiện không đặt được: ' + missing.join(', '), 'err');
  if (added) navigate('/gio-hang');
}

export function OrderActions({ order, onCancelled, onRefund }: { order: Order; onCancelled: () => void; onRefund: (refund: OrderRefund) => void }) {
  const [asking, setAsking] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const cancel = async () => {
    setAsking(false);
    setBusy(true);
    try {
      await cancelOrder(order.code);
      toast('Đã huỷ đơn ' + order.code, 'ok');
      onCancelled();
    } catch (error) {
      toast(errorMessage(error), 'err');
    } finally {
      setBusy(false);
    }
  };
  const again = async () => {
    setBusy(true);
    try { await reorder(order); } finally { setBusy(false); }
  };

  if (canCancelOrder(order)) {
    return (
      <>
        <button type="button" className="btn btn-ghost btn-sm" data-cancel={order.code} disabled={busy} onClick={() => setAsking(true)}>
          <Icon name="x" size={14} /> {busy ? 'Đang huỷ…' : 'Huỷ đơn'}
        </button>
        <ConfirmDialog
          open={asking}
          danger
          icon="alert-circle"
          title={'Huỷ đơn ' + order.code + '?'}
          message={'Đơn đã huỷ không mở lại được, nhưng bạn có thể bấm "Đặt lại" để đặt đơn mới.' + (order.paymentMethod === 'bank' ? ' Nếu bạn đã chuyển khoản, đừng huỷ mà hãy gọi hotline.' : '')}
          confirmText="Huỷ đơn"
          cancelText="Giữ đơn"
          onConfirm={cancel}
          onCancel={() => setAsking(false)}
        />
      </>
    );
  }
  if (canRequestRefund(order)) return <RefundButton order={order} onSent={onRefund} />;
  // Đơn theo báo giá có giá riêng, không đặt lại từ web được.
  if (order.status === 'cancelled' && order.orderType !== 'quote') {
    return (
      <button type="button" className="btn btn-sm" data-reorder={order.code} disabled={busy} onClick={again}>
        <Icon name="shopping-cart" size={14} /> Đặt lại
      </button>
    );
  }
  return null;
}
