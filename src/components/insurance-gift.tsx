// Nhắc quà tặng bảo hiểm ngay lúc chọn mua: nhãn trên ảnh sản phẩm và dòng nhắc trên nút mua.
// Điều kiện lấy từ chương trình đang chạy (admin đổi mức kg thì chữ đổi theo); chương trình dừng thì không hiện gì.
import { get } from '../lib/api.ts';
import { isPerBag, missingKg, slotsFromTotals, totalsOf } from '../lib/insurance-rule.js';
import { Icon } from './icon.tsx';
import type { Product } from '../types/index.ts';

interface GiftRule {
  minOrderKg: number;
  minBagKg: number;
}

// Cả trang dùng chung một lần gọi, dù có hàng chục thẻ sản phẩm.
let pending: Promise<GiftRule | null> | null = null;
let cached: GiftRule | null = null;

function loadRule(): Promise<GiftRule | null> {
  if (!pending) {
    pending = get<{ program: GiftRule | null }>('/insurance/program')
      .then(({ program }) => {
        cached = program ? { minOrderKg: Number(program.minOrderKg) || 0, minBagKg: Number(program.minBagKg) || 0 } : null;
        return cached;
      })
      .catch(() => {
        pending = null;
        return null;
      });
  }
  return pending;
}

function useGiftRule(): GiftRule | null {
  const [rule, setRule] = React.useState<GiftRule | null>(cached);
  React.useEffect(() => {
    let alive = true;
    loadRule().then((next) => { if (alive) setRule(next); });
    return () => { alive = false; };
  }, []);
  return rule;
}

const kg = (n: number) => String(n).replace('.', ',') + 'kg';

const linesOf = (product: Product, qty: number) => [{ id: product.id, qty, weightKg: product.weightKg }];

/** Loại gạo này có được tính suất không (đủ khối lượng túi tối thiểu). */
function eligible(product: Product, rule: GiftRule): boolean {
  if (!(Number(product.weightKg) > 0)) return false;
  const totals = totalsOf(linesOf(product, 1), rule.minBagKg);
  return totals.perBagBags + totals.otherBags > 0;
}

/** Một túi đã đủ 1 suất (gạo tím than, túi to, hoặc chương trình không đặt mức kg). */
const oneBagEnough = (product: Product, rule: GiftRule) =>
  slotsFromTotals(totalsOf(linesOf(product, 1), rule.minBagKg), rule.minOrderKg) > 0;

/** Nhãn nhỏ ở chân ảnh sản phẩm — mọi loại gạo, kể cả giá liên hệ (khách đặt qua điện thoại vẫn đăng ký được từ bao bì). */
export function GiftTag({ product }: { product: Product }) {
  const rule = useGiftRule();
  if (!rule || !eligible(product, rule)) return null;
  return (
    <span className="pcard-gift">
      <Icon name="gift" size={12} />
      {oneBagEnough(product, rule) ? 'Tặng bảo hiểm' : 'Mua ' + kg(rule.minOrderKg) + ' tặng bảo hiểm'}
    </span>
  );
}

/** Dòng nhắc trên nút mua, đổi theo số túi khách đang chọn. */
export function GiftLine({ product, qty, maxQty, onPick, contact }: { product: Product; qty: number; maxQty: number; onPick: (qty: number) => void; contact?: boolean }) {
  const rule = useGiftRule();
  if (!rule || !eligible(product, rule)) return null;
  // Giá liên hệ: không có ô chọn số túi nên chỉ nêu điều kiện.
  if (contact) {
    return (
      <div className="pd-gift">
        <Icon name="gift" size={20} />
        <span>
          {oneBagEnough(product, rule)
            ? <>Mỗi túi được <b>tặng 1 suất bảo hiểm</b></>
            : <>Mua đủ <b>{kg(rule.minOrderKg)}</b> được <b>tặng 1 suất bảo hiểm</b><small>Có thể chọn chung với loại gạo khác</small></>}
        </span>
      </div>
    );
  }
  const totals = totalsOf(linesOf(product, qty), rule.minBagKg);
  const slots = slotsFromTotals(totals, rule.minOrderKg);
  if (slots > 0) {
    return (
      <div className="pd-gift ok" role="status">
        <Icon name="shield-check" size={20} />
        <span>
          Được tặng <b>{slots} suất bảo hiểm</b>
          {isPerBag(product.id) ? <small>Gạo tím than: mỗi túi 1 suất</small> : null}
        </span>
      </div>
    );
  }
  const need = Math.ceil(rule.minOrderKg / Number(product.weightKg) - 1e-9);
  const canPick = need <= maxQty;
  return (
    <div className="pd-gift" role="status">
      <Icon name="gift" size={20} />
      <span>
        {canPick
          ? <>Mua thêm <b>{need - qty} túi</b> (đủ {kg(rule.minOrderKg)}) để được <b>tặng bảo hiểm</b></>
          : <>Mua thêm <b>{kg(missingKg(totals, rule.minOrderKg))}</b> để được <b>tặng bảo hiểm</b></>}
        <small>Có thể chọn chung với loại gạo khác</small>
      </span>
      {canPick ? <button type="button" className="pd-gift-pick" onClick={() => onPick(need)}>Chọn {need} túi</button> : null}
    </div>
  );
}

/** Chữ ngắn ở ô "Tặng bảo hiểm" dưới nút mua. */
export function GiftPerkText({ product }: { product: Product }) {
  const rule = useGiftRule();
  if (isPerBag(product.id) || (rule && rule.minOrderKg <= 0)) return <>Mỗi túi 1 suất</>;
  return <>Khi mua từ {kg(rule ? rule.minOrderKg : 10)}</>;
}
