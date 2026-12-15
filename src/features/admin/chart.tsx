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

  const n = points.length;
  // Nhiều cột (30–90 ngày): chỉ ghi nhãn ngày cách quãng và chỉ ghi số trên cột cao nhất, tránh chữ đè nhau.
  const labelStep = Math.max(1, Math.ceil(n / 10));
  const showAllValues = n <= 14;
  const peakIndex = points.findIndex((point) => point.value === max && max > 0);

  return (
    <div className={'adm-bars-wrap' + (max === 0 ? ' is-empty' : '')}>
      <div className={'adm-bars' + (n > 14 ? ' dense' : '')}>
        {points.map((point, index) => {
          const height = max > 0 ? Math.max(2, Math.round((point.value / max) * 100)) : 0;
          const showLabel = index % labelStep === 0;
          const showValue = point.value > 0 && (showAllValues || index === peakIndex);
          return (
            <div
              className={'bar' + (tone ? ' ' + tone : '') + (point.value > 0 ? '' : ' zero')}
              key={point.label + index}
              title={point.label + ': ' + formatValue(point.value) + (point.hint ? ' · ' + point.hint : '')}
            >
              <b>{showValue ? formatValue(point.value) : ''}</b>
              <i style={{ height: height + '%' }} />
              <span>{showLabel ? point.label : ''}</span>
            </div>
          );
        })}
      </div>
      {max === 0 ? <p className="adm-bars-empty">Chưa có doanh thu trong khoảng thời gian này.</p> : null}
    </div>
  );
}
