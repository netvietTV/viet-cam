import { Icon } from '../../components/icon.tsx';
import { EmptyState } from '../../components/empty-state.tsx';
import { LoadingRow } from '../../components/loading-row.tsx';
import { StatusChip } from '../../components/status-chip.tsx';
import { useLoad } from '../../hooks/use-load.ts';
import { useStore } from '../../hooks/use-store.ts';
import { getSession, subscribeSession } from '../../features/auth/store.ts';
import { fetchOrder, fetchOrders } from '../../services/orders.ts';
import { PAYMENT_LABELS, STATUS_MAP } from '../../constants/index.ts';
import { formatDate } from '../../lib/format.ts';
import { money } from '../../lib/money.ts';
import type { Order, OrderItem, OrdersResponse, PageProps } from '../../types/index.ts';

type OrdersData = { kind: 'detail'; order: Order } | { kind: 'list'; list: OrdersResponse };

function Timeline({ status }: { status: string }) {
  const steps = ['pending', 'confirmed', 'shipping', 'completed'];
  const currentIndex = steps.indexOf(status);
  return (
    <div className="timeline">
      {steps.map((step, index) => {
        const cls = status === 'cancelled' ? '' : index < currentIndex ? 'done' : index === currentIndex ? 'current' : '';
        return (
          <div className={'tl-step ' + cls} key={step}>
            {STATUS_MAP[step].label}
          </div>
        );
      })}
    </div>
  );
}

function ItemsList({ items }: { items: OrderItem[] }) {
  return (
    <>
      {(items || []).map((item, index) => (
        <div className="mini-line" key={(item.productId || '') + index}>
          <a href={'/san-pham/' + encodeURIComponent(item.productId || '')}>
            <img src={item.thumb} alt={item.name} width={52} height={52} loading="lazy" />
          </a>
          <div>
            <div className="nm">{item.name}</div>
            <div className="tiny muted">{money(item.price) + ' × ' + item.qty}</div>
          </div>
          <div className="bold">{money(item.price * item.qty)}</div>
        </div>
      ))}
    </>
  );
}

function SummaryRows({ order }: { order: Order }) {
  return (
    <>
      <div className="summary-row">
        <span>Tạm tính</span>
        <b>{money(order.subtotal)}</b>
      </div>
      <div className="summary-row">
        <span>Phí vận chuyển</span>
        <b>{order.shippingFee ? money(order.shippingFee) : 'Miễn phí'}</b>
      </div>
      {order.discount ? (
        <div className="summary-row" style={{ color: '#0c7a37' }}>
          <span>{'Giảm giá' + (order.voucherCode ? ' (' + order.voucherCode + ')' : '')}</span>
          <b>{'-' + money(order.discount)}</b>
        </div>
      ) : null}
      <div className="summary-row summary-total">
        <span>Tổng cộng</span>
        <span className="price">{money(order.total)}</span>
      </div>
    </>
  );
}

function statusNotice(status: string): string {
  if (status === 'pending') return 'Việt Cam đã nhận đơn và sẽ gọi xác nhận trong 15 phút.';
  if (status === 'confirmed') return 'Đơn đã được xác nhận và đang chuẩn bị hàng.';
  if (status === 'shipping') return 'Đơn đang trên đường giao tới bạn, dự kiến 1–2 ngày.';
  if (status === 'completed') return 'Đơn đã giao thành công. Cảm ơn bạn đã mua sắm tại Việt Cam!';
  return 'Đơn hàng đã bị huỷ. Gửi yêu cầu tại trang Liên hệ nếu cần hỗ trợ.';
}

function OrderDetail({ order }: { order: Order }) {
  return (
    <div className="container page">
      <nav className="breadcrumb">
        <a href="/">Trang chủ</a> <span>/</span> <a href="/don-hang">Đơn hàng</a> <span>/</span> <span>{order.code}</span>
      </nav>
      <div className="page-head">
        <div>
          <h1>{'Đơn hàng ' + order.code}</h1>
          <p className="tiny muted" style={{ marginTop: 4 }}>
            {'Đặt lúc ' + formatDate(order.createdAt, true) + ' · '}
            <StatusChip status={order.status} />
            {order.orderType === 'quote' ? <span className="chip chip-blue" style={{ marginLeft: 6 }}>Theo báo giá</span> : order.orderType === 'b2b' ? <span className="chip chip-blue" style={{ marginLeft: 6 }}>Đơn sỉ</span> : null}
          </p>
        </div>
        <a className="btn btn-ghost btn-sm" href="/don-hang">
          <Icon name="arrow-left" size={14} /> Tất cả đơn hàng
        </a>
      </div>

      <div className="checkout-grid">
        <div style={{ display: 'grid', gap: 14 }}>
          <section className="card pad">
            <b style={{ fontSize: 15 }}>Trạng thái đơn hàng</b>
            <Timeline status={order.status} />
            <div className="notice" style={{ marginTop: 10 }}>
              {statusNotice(order.status)}
            </div>
          </section>
          <section className="card pad">
            <b style={{ fontSize: 15 }}>Sản phẩm</b>
            <div style={{ marginTop: 8 }}>
              <ItemsList items={order.items} />
            </div>
            <div style={{ marginTop: 10 }}>
              <SummaryRows order={order} />
            </div>
          </section>
        </div>

        <aside style={{ display: 'grid', gap: 14 }}>
          <section className="card pad" style={{ display: 'grid', gap: 6 }}>
            <b style={{ fontSize: 15 }}>Địa chỉ nhận hàng</b>
            <p style={{ fontSize: 13.5 }}>
              <b>{order.name}</b> · {order.phone}
            </p>
            <p className="tiny muted">{order.address}</p>
            {order.note ? <p className="tiny muted">{'Ghi chú: ' + order.note}</p> : null}
          </section>
          <section className="card pad" style={{ display: 'grid', gap: 6 }}>
            <b style={{ fontSize: 15 }}>Thanh toán</b>
            <p style={{ fontSize: 13.5 }}>{PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod}</p>
            <p className="tiny muted">
              {order.paymentMethod === 'cod'
                ? 'Thanh toán khi nhận hàng.'
                : order.paymentMethod === 'credit'
                  ? order.paymentStatus === 'paid'
                    ? 'Đã thanh toán công nợ cho đơn này.'
                    : order.status === 'pending'
                      ? 'Công nợ được ghi nhận khi Việt Cam xác nhận đơn.'
                      : 'Đơn đã ghi vào công nợ — xem hạn thanh toán tại trang Công nợ.'
                  : order.paymentStatus === 'paid' ? 'Đã thanh toán.' : 'Đơn hàng ở trạng thái chờ thanh toán.'}
            </p>
          </section>
          <a className="btn btn-ghost" href="/tro-giup">
            Cần hỗ trợ? Liên hệ Việt Cam
          </a>
        </aside>
      </div>
    </div>
  );
}

function OrderList({ list }: { list: OrdersResponse }) {
  const orders = list.orders || [];

  if (!orders.length) {
    return (
      <div className="container page">
        <h1 style={{ fontSize: 22, marginBottom: 14 }}>Đơn hàng của tôi</h1>
        <div className="card">
          <EmptyState
            icon="package-open"
            title="Bạn chưa có đơn hàng nào"
            sub="Khám phá các loại gạo và đặt đơn đầu tiên tại Việt Cam."
            action={
              <a className="btn" href="/danh-muc/all">
                Mua sắm ngay
              </a>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div className="container page">
      <nav className="breadcrumb">
        <a href="/">Trang chủ</a> <span>/</span> <span>Đơn hàng của tôi</span>
      </nav>
      <div className="page-head">
        <h1>Đơn hàng của tôi</h1>
        <span className="tiny muted">{list.total + ' đơn hàng'}</span>
      </div>
      <div style={{ display: 'grid', gap: 12 }}>
        {orders.map((order) => (
          <article className="order-card" key={order.code}>
            <div className="order-head">
              <div className="row" style={{ gap: 10 }}>
                <b>{order.code}</b>
                <span className="tiny muted">{formatDate(order.createdAt, true)}</span>
              </div>
              <StatusChip status={order.status} />
              {order.orderType === 'quote' ? <span className="chip chip-blue" style={{ marginLeft: 6 }}>Theo báo giá</span> : order.orderType === 'b2b' ? <span className="chip chip-blue" style={{ marginLeft: 6 }}>Đơn sỉ</span> : null}
            </div>
            <div className="order-body">
              <div style={{ padding: '8px 0' }}>
                <ItemsList items={order.items} />
              </div>
              <div className="row-between" style={{ borderTop: '1px solid var(--line)', paddingTop: 10, flexWrap: 'wrap' }}>
                <span className="tiny muted">
                  {(order.items || []).reduce((count, item) => count + item.qty, 0) +
                    ' sản phẩm · ' +
                    (PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod)}
                </span>
                <div className="row" style={{ gap: 10 }}>
                  <span className="tiny muted">Thành tiền</span>
                  <span className="price">{money(order.total)}</span>
                  <a className="btn btn-outline btn-sm" href={'/don-hang/' + encodeURIComponent(order.code)}>
                    Chi tiết
                  </a>
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export default function OrdersPage({ params }: PageProps) {
  const session = useStore(subscribeSession, getSession);
  const signedIn = !!session.user;
  const code = params.code || '';

  const { data, error, loading } = useLoad<OrdersData | null>(async () => {
    if (!getSession().user) return null;
    if (code) {
      const result = await fetchOrder(code);
      return { kind: 'detail', order: result.order };
    }
    const list = await fetchOrders(1);
    return { kind: 'list', list };
  }, [code, signedIn]);

  if (!signedIn) {
    return (
      <div className="container page">
        <div className="card" style={{ maxWidth: 520, margin: '40px auto' }}>
          <EmptyState
            icon="package"
            title="Đăng nhập để xem đơn hàng"
            sub="Lịch sử đơn hàng được lưu theo tài khoản Việt Cam của bạn."
            action={
              <a className="btn" href={'/dang-nhap?next=' + encodeURIComponent('/don-hang')}>
                Đăng nhập
              </a>
            }
          />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="container page">
        <div className="card">
          <EmptyState
            icon="alert-triangle"
            title="Không tải được đơn hàng"
            sub={error}
            action={
              <a className="btn btn-ghost" href="/don-hang">
                Về danh sách đơn hàng
              </a>
            }
          />
        </div>
      </div>
    );
  }

  if (loading && !data) return <LoadingRow text="Đang tải…" />;
  if (!data) return null;

  return data.kind === 'detail' ? <OrderDetail order={data.order} /> : <OrderList list={data.list} />;
}
