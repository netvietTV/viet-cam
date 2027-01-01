// Giá sỉ công khai (đồng/kg): tải một lần cho cả phiên xem, dùng ở thẻ sản phẩm, trang sản phẩm và trang mua sỉ.

import { Icon } from '../../components/icon.tsx';
import { get } from '../../lib/api.ts';
import { money } from '../../lib/money.ts';
import { HOTLINE_HREF, BRAND } from '../../lib/brand.ts';
import { KG_PER_TON, tonsText, totalTons, wholesaleDate, wholesaleGroups, wholesalePriceOf } from '../../lib/wholesale.js';

import { WholesaleOrder } from './wholesale-order.tsx';

export interface WholesaleItem { group: string; name: string; price: number; /** Số tấn còn bán; null = gọi để đặt. */ tons: number | null; productId: string; /** Tên dòng hàng trong đơn sỉ. */ line: string }
export interface WholesaleTable { enabled: boolean; date: string; minTons: number; items: WholesaleItem[] }

let cached: WholesaleTable | null = null;
let pending: Promise<WholesaleTable | null> | null = null;

function load(): Promise<WholesaleTable | null> {
  if (!pending) {
    pending = get<{ wholesale: WholesaleTable }>('/pricing/wholesale')
      .then((res) => { cached = res.wholesale; return cached; })
      .catch(() => { pending = null; return null; });
  }
  return pending;
}

export function useWholesale(): WholesaleTable | null {
  const [table, setTable] = React.useState<WholesaleTable | null>(cached);
  React.useEffect(() => {
    if (cached) return undefined;
    let alive = true;
    load().then((next) => { if (alive && next) setTable(next); });
    return () => { alive = false; };
  }, []);
  return table;
}

/** Giá sỉ đồng/kg của một sản phẩm "Giá liên hệ", 0 nếu chưa có. */
export function useWholesalePrice(productId: string): number {
  return wholesalePriceOf(useWholesale(), productId);
}

/** "Giá liên hệ", hoặc giá sỉ nếu sản phẩm đã gắn. */
export function ContactPrice({ id }: { id: string }) {
  const price = useWholesalePrice(id);
  return <>{price ? 'Giá sỉ ' + money(price) + '/kg' : 'Giá liên hệ'}</>;
}

/** Bảng giá sỉ trên trang Mua sỉ. */
export function WholesaleSection() {
  // Số tấn đổi khi có đơn được xác nhận → mỗi lần mở trang Mua sỉ tải lại bảng mới.
  const [table, setTable] = React.useState<WholesaleTable | null>(null);
  React.useEffect(() => {
    let alive = true;
    cached = null;
    pending = null;
    load().then((next) => { if (alive) setTable(next); });
    return () => { alive = false; };
  }, []);
  const groups = wholesaleGroups(table);
  if (!table || !groups.length) return null;
  const total = totalTons(table.items);
  return (
    <section id="bang-gia-si" aria-labelledby="ws-h">
      <div className="ws-head">
        <h2 id="ws-h" className="pa-h2">Bảng giá sỉ lúa, gạo</h2>
        <span>{total ? <><b>{'Tổng tồn kho ' + tonsText(total) + ' tấn'}</b>{' · '}</> : null}{'Áp dụng từ ' + wholesaleDate(table.date)}</span>
      </div>
      <div className="ws-groups">
        {groups.map((g) => (
          <div className="card ws-group" key={g.key}>
            <table className="ws-table">
              <caption>{g.label}</caption>
              <thead><tr><th scope="col">Loại hàng</th><th scope="col">Số lượng (tấn)</th><th scope="col" className="ws-kg">Giá 1 kg</th><th scope="col">Giá 1 tấn</th></tr></thead>
              <tbody>
                {g.items.map((item: WholesaleItem, i: number) => (
                  <tr key={i}>
                    <th scope="row">{item.productId ? <a href={'/san-pham/' + encodeURIComponent(item.productId)}>{item.name}</a> : item.name}</th>
                    <td className="ws-tons">{tonsText(item.tons)}</td>
                    <td className="ws-kg">{money(item.price)}</td>
                    <td className="ws-ton">{money(item.price * KG_PER_TON)}<small>{money(item.price) + '/kg'}</small></td>
                  </tr>
                ))}
              </tbody>
              {totalTons(g.items) ? <tfoot><tr><th scope="row">{'Tổng ' + g.label.toLowerCase()}</th><td>{tonsText(totalTons(g.items))}</td><td className="ws-kg" /><td /></tr></tfoot> : null}
            </table>
          </div>
        ))}
      </div>
      <WholesaleOrder table={table} groups={groups} />
      <div className="ws-foot">
        <p>Cần giá riêng cho số lượng lớn, mua định kỳ hoặc gạo đóng túi?</p>
        <div>
          <a className="btn btn-outline" href="#gui-yeu-cau">Gửi yêu cầu báo giá</a>
          <a className="btn btn-outline" href={HOTLINE_HREF}><Icon name="phone" size={15} /> {'Gọi ' + BRAND.hotline}</a>
        </div>
      </div>
    </section>
  );
}
