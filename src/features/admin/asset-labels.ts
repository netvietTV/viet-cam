// Nhãn & định dạng dùng chung cho màn Hồ sơ tài sản và bộ hồ sơ ngân hàng.
import type { AssetRecord, FolderKind } from '../../services/assets.ts';
import { money } from '../../lib/money.ts';

export const DOC_LABELS: Record<string, string> = {
  land_certificate: 'Giấy chứng nhận đất', contract: 'Hợp đồng', photo: 'Hình ảnh', legal: 'Hồ sơ pháp lý', financial: 'Tài chính / định giá', other: 'Khác',
};
const STATUS: Record<FolderKind, Record<string, string>> = {
  land: { active: 'Đang sở hữu / sử dụng', mortgaged: 'Đang thế chấp', pending: 'Đang làm thủ tục', closed: 'Đã chuyển nhượng' },
  stock: { active: 'Đang tồn kho', mortgaged: 'Đang thế chấp', closed: 'Đã xuất hết' },
  project: { planning: 'Chuẩn bị', active: 'Đang triển khai', paused: 'Tạm dừng', done: 'Hoàn thành' },
};
export const statusOptions = (kind: FolderKind) => Object.entries(STATUS[kind]);
export const statusLabel = (kind: FolderKind, key: string) => STATUS[kind][key] || key;
export const statusTone = (key: string) => ({ active: 'green', done: 'green', mortgaged: 'amber', pending: 'blue', planning: 'blue' } as Record<string, string>)[key] || 'grey';

export const UNIT_LABELS: Record<string, string> = { m2: 'm²', ha: 'ha', kg: 'kg', tan: 'tấn', bao: 'bao' };
export const UNITS_BY_KIND: Record<FolderKind, string[]> = { land: ['m2', 'ha'], stock: ['kg', 'tan', 'bao'], project: ['m2', 'ha'] };
export const VALUE_LABEL: Record<FolderKind, string> = { land: 'Giá trị', stock: 'Giá trị hàng', project: 'Tổng mức đầu tư' };
export const QTY_LABEL: Record<FolderKind, string> = { land: 'Diện tích', stock: 'Số lượng', project: 'Diện tích' };

export const DETAIL_LABELS: Record<FolderKind, [string, string][]> = {
  land: [['parcelNo', 'Số thửa'], ['mapSheet', 'Tờ bản đồ'], ['certificateNo', 'Số giấy chứng nhận'], ['certificateDate', 'Ngày cấp'], ['landUse', 'Mục đích sử dụng'], ['useTerm', 'Thời hạn sử dụng']],
  stock: [['batch', 'Lô / vụ mùa'], ['quality', 'Quy cách, chất lượng']],
  project: [['investor', 'Chủ đầu tư'], ['legalStatus', 'Tình trạng pháp lý']],
};

export const dmy = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '');
export const valueText = (v: number | null) => (v === null ? '' : money(v));
export const qtyText = (r: { quantity: number | null; unit: string }) =>
  r.quantity === null ? '' : r.quantity.toLocaleString('vi-VN', { maximumFractionDigits: 3 }) + ' ' + (UNIT_LABELS[r.unit] || r.unit);

/** Các dòng thông tin của một mục (bỏ ô trống) — dùng khi xem và khi in bộ hồ sơ. */
export function recordLines(r: AssetRecord, kind: FolderKind): [string, string][] {
  const lines: [string, string][] = [
    ['Trạng thái', statusLabel(kind, r.status)],
    [QTY_LABEL[kind], qtyText(r)],
    [VALUE_LABEL[kind], valueText(r.value)],
    ['Ngày xác định giá trị', dmy(r.valuedOn)],
    ['Đã giải ngân', valueText(r.spent)],
    ['Tiến độ', r.progress === null ? '' : r.progress + '%'],
    ['Bắt đầu', dmy(r.startOn)],
    ['Dự kiến hoàn thành', dmy(r.dueOn)],
    ['Địa điểm', r.location],
    [kind === 'land' ? 'Người đứng tên' : 'Người phụ trách', r.owner],
    ...DETAIL_LABELS[kind].map(([key, label]): [string, string] => [label, key === 'certificateDate' ? dmy(r.details[key]) : r.details[key] || '']),
  ];
  return lines.filter(([, text]) => !!text);
}
