// Giá sỉ công khai (đồng/kg): tải một lần cho cả phiên xem, dùng ở thẻ sản phẩm, trang sản phẩm và trang mua sỉ.

import { Icon } from '../../components/icon.tsx';
import { PickList } from '../../components/pick-list.tsx';
import { get } from '../../lib/api.ts';
import { money } from '../../lib/money.ts';
import { HOTLINE_HREF, BRAND } from '../../lib/brand.ts';
import { KG_PER_TON, parseTons, tonsAmount, tonsText, wholesaleDate, wholesaleGroups, wholesalePriceOf } from '../../lib/wholesale.js';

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

/** Tính tiền theo số tấn (mặc định 1 tấn). */
function TonCalculator({ groups }: { groups: Array<{ key: string; label: string; items: WholesaleItem[] }> }) {
  const all = groups.flatMap((g) => g.items);
  // ?tinh=<mã SP>: mở từ trang sản phẩm → chọn sẵn loại gạo đó và cuộn tới phần tính tiền.
  const wanted = new URLSearchParams(location.search).get('tinh') || '';
  const [index, setIndex] = React.useState(() => Math.max(0, all.findIndex((it) => wanted && it.productId === wanted)));
  const box = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    if (!wanted) return undefined;
    const timer = setTimeout(() => { if (box.current) box.current.scrollIntoView({ block: 'center' }); }, 150);
    return () => clearTimeout(timer);
  }, []);
  const [value, setValue] = React.useState('1');
  const item = all[Math.min(index, all.length - 1)];
  const tons = parseTons(value);
  const options = groups.flatMap((g) => g.items.map((it) => ({ it, group: g.label }))).map(({ it, group }, i) => ({
    value: String(i), label: it.name, group, note: it.tons > 0 ? 'Có ' + tonsText(it.tons) + ' tấn' : '', side: money(it.price * KG_PER_TON) + '/tấn',
  }));
  return (
    <div className="card pad ws-calc" id="tinh-tien-si" ref={box}>
      <h3>Tính tiền theo tấn</h3>
      <div className="ws-calc-row">
        <PickList id="ws-calc-item" label="Loại hàng" options={options} value={String(index)} onChange={(v) => setIndex(Number(v))} />
        <label>Số tấn
          <input className="input" id="ws-calc-tons" inputMode="decimal" maxLength={11} value={value} aria-invalid={!tons} onChange={(e: any) => setValue(e.target.value.replace(/[^\d.,]/g, ''))} />
        </label>
        <output className="ws-calc-out" htmlFor="ws-calc-item ws-calc-tons">
          {tons ? (
            <>
              <span>{'Tạm tính ' + tonsText(tons) + ' tấn × ' + money(item.price * KG_PER_TON) + '/tấn'}</span>
              <b>{money(tonsAmount(item.price, tons))}</b>
            </>
          ) : <span>Nhập số tấn cần mua, ví dụ 1 hoặc 2,5.</span>}
        </output>
      </div>
      {tons && item.tons > 0 && tons > item.tons ? <p className="ws-calc-note">{'Hiện có ' + tonsText(item.tons) + ' tấn. Cần nhiều hơn, vui lòng gọi ' + BRAND.hotline + '.'}</p> : null}
    </div>
  );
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
            </table>
          </div>
        ))}
      </div>
      <TonCalculator groups={groups} />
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
