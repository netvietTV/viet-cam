// Giá sỉ công khai (đồng/kg): tải một lần cho cả phiên xem, dùng ở thẻ sản phẩm, trang sản phẩm và trang mua sỉ.

import { Icon } from '../../components/icon.tsx';
import { get } from '../../lib/api.ts';
import { money } from '../../lib/money.ts';
import { HOTLINE_HREF, BRAND } from '../../lib/brand.ts';
import { tonsText, wholesaleDate, wholesaleGroups, wholesalePriceOf } from '../../lib/wholesale.js';

export interface WholesaleItem { group: string; name: string; price: number; tons: number; productId: string }
export interface WholesaleTable { enabled: boolean; date: string; items: WholesaleItem[] }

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
  const table = useWholesale();
  const groups = wholesaleGroups(table);
  if (!table || !groups.length) return null;
  return (
    <section id="bang-gia-si" aria-labelledby="ws-h">
      <div className="ws-head">
        <h2 id="ws-h" className="pa-h2">Bảng giá sỉ lúa, gạo</h2>
        <span>{'Áp dụng từ ' + wholesaleDate(table.date)}</span>
      </div>
      <div className="ws-groups">
        {groups.map((g) => (
          <div className="card ws-group" key={g.key}>
            <table className="ws-table">
              <caption>{g.label}</caption>
              <thead><tr><th scope="col">Loại hàng</th><th scope="col">Số lượng (tấn)</th><th scope="col">Giá sỉ/kg</th></tr></thead>
              <tbody>
                {g.items.map((item: WholesaleItem, i: number) => (
                  <tr key={i}>
                    <th scope="row">{item.productId ? <a href={'/san-pham/' + encodeURIComponent(item.productId)}>{item.name}</a> : item.name}</th>
                    <td className="ws-tons">{tonsText(item.tons)}</td>
                    <td>{money(item.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      <div className="ws-foot">
        <p>Giá tham khảo. Giá chốt cho từng đơn theo báo giá của Việt Cam.</p>
        <div>
          <a className="btn" href="#gui-yeu-cau">Gửi yêu cầu báo giá</a>
          <a className="btn btn-outline" href={HOTLINE_HREF}><Icon name="phone" size={15} /> {'Gọi ' + BRAND.hotline}</a>
        </div>
      </div>
    </section>
  );
}
