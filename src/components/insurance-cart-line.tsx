// Dòng quà tặng bảo hiểm ở giỏ hàng: đủ kg → số suất được tặng; chưa đủ → còn thiếu mấy kg. Server tính theo chương trình đang chạy.
import { post } from '../lib/api.ts';
import type { InsuranceOffer } from '../types/index.ts';

export function CartInsuranceLine({ items }: { items: { id: string; qty: number }[] }) {
  const [offer, setOffer] = React.useState<InsuranceOffer | null>(null);
  const key = items.map((i) => i.id + ':' + i.qty).join(',');
  React.useEffect(() => {
    let alive = true;
    // Chờ khách ngừng bấm +/- rồi mới hỏi server.
    const timer = setTimeout(() => {
      post<{ offer: InsuranceOffer | null }>('/insurance/offer', { items: items.map((i) => ({ id: i.id, qty: i.qty })) })
        .then((r) => { if (alive) setOffer(r.offer || null); })
        .catch(() => { if (alive) setOffer(null); });
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
  }, [key]);
  if (offer && offer.bags > 0) return <span>Giỏ hàng được tặng <b>{offer.bags} suất bảo hiểm</b></span>;
  if (offer && offer.missingKg) return <span>Mua thêm <b>{String(offer.missingKg).replace('.', ',')}kg</b> để được tặng 1 suất bảo hiểm</span>;
  return <span>Mua từ 10kg gạo được tặng bảo hiểm</span>;
}
