// Biểu đồ cột tối giản bằng CSS — đủ để đọc xu hướng, không kéo thêm thư viện chart vào bundle.

export interface BarPoint {
  label: string;
  value: number;
  /** Giá trị phụ hiển thị khi rê chuột (vd. số đơn). */
  hint?: string;
}

export function BarChart({
  points,
  format,
  tone = '',
}: {
  points: BarPoint[];
  format?: (value: number) => string;
  tone?: '' | 'b' | 'bn';
}) {
  const max = points.reduce((peak, point) => Math.max(peak, point.value), 0);
  const formatValue = format || ((value: number) => String(value));

  if (!points.length) {
    return <p className="tiny muted center" style={{ padding: 24 }}>Chưa có dữ liệu trong khoảng thời gian này.</p>;
  }

  return (
    <div className="adm-bars">
      {points.map((point) => {
        const height = max > 0 ? Math.max(2, Math.round((point.value / max) * 100)) : 2;
        return (
          <div
            className={'bar' + (tone ? ' ' + tone : '')}
            key={point.label}
            title={formatValue(point.value) + (point.hint ? ' · ' + point.hint : '')}
          >
            <b>{point.value > 0 ? formatValue(point.value) : ''}</b>
            <i style={{ height: height + '%' }} />
            <span>{point.label}</span>
          </div>
        );
      })}
    </div>
  );
}
