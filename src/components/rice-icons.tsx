// Bộ biểu tượng vẽ riêng cho Việt Cam (thay cho icon thư viện đặt trong ô màu pastel).
// Phong cách: nét mực đậm + mảng màu phẳng lấy từ bao bì (kem gạo, vàng lúa, xanh lá, đỏ Việt Cam),
// gợi hình ảnh quen thuộc của bữa cơm Việt: bao gạo, bát cơm, bánh nếp gói lá, khạp gạo…
// Mỗi icon 48×48, không phụ thuộc thư viện ngoài. Danh mục chưa có icon riêng → dùng bao gạo.

const INK = '#233142';
const RICE = '#fff4dc';
const SACK = '#f3e2bd';
const GOLD = '#f2a51a';
const LEAF = '#3f9a4a';
const LEAF_LIGHT = '#8cc63f';
const RED = '#e2231a';

const line = { fill: 'none', stroke: INK, strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
const shape = (fill: string) => ({ ...line, fill });

function Grain({ x, y, r = 0, fill = GOLD, size = 1 }: { x: number; y: number; r?: number; fill?: string; size?: number }) {
  return <ellipse cx={x} cy={y} rx={1.7 * size} ry={2.9 * size} transform={'rotate(' + r + ' ' + x + ' ' + y + ')'} {...shape(fill)} strokeWidth={1.3} />;
}

/** Bao gạo buộc dây, có bông lúa trên mặt bao. */
function Sack({ emblem = true }: { emblem?: boolean }) {
  return (
    <g>
      <path d="M17 10 L15 6.5 L19 8 L21.5 5 L24 8 L26.5 5 L29 8 L33 6.5 L31 10" {...shape(SACK)} />
      <path d="M15.5 13 C12.5 20 11.5 29 12.5 37.5 Q13.3 42 18.5 42 H29.5 Q34.7 42 35.5 37.5 C36.5 29 35.5 20 32.5 13 Z" {...shape(SACK)} />
      <rect x="15" y="9.5" width="18" height="3.6" rx="1.8" {...shape(GOLD)} />
      {emblem ? (
        <g>
          <path d="M24 37 V24" {...line} />
          <Grain x={21.6} y={27.5} r={-35} />
          <Grain x={26.4} y={27.5} r={35} />
          <Grain x={21.6} y={32} r={-35} />
          <Grain x={26.4} y={32} r={35} />
          <Grain x={24} y={22.6} />
        </g>
      ) : null}
    </g>
  );
}

const DRAWINGS: Record<string, () => any> = {
  // Gạo đặc sản — bao gạo có bông lúa
  sack: () => <Sack />,

  // Gạo hàng ngày — bát cơm nóng và đôi đũa
  bowl: () => (
    <g>
      <path d="M31 5 L40.5 23" {...line} stroke="#b7793a" strokeWidth={2.2} />
      <path d="M35.5 4 L43 21.5" {...line} stroke="#b7793a" strokeWidth={2.2} />
      <path d="M19 13 q2 -2.2 0 -4.4 q-2 -2.2 0 -4.4" {...line} strokeWidth={1.5} />
      <path d="M25.5 13 q2 -2.2 0 -4.4 q-2 -2.2 0 -4.4" {...line} strokeWidth={1.5} />
      <path d="M10.5 26 Q12.5 17 24 16.5 Q35.5 17 37.5 26 Z" {...shape(RICE)} />
      <path d="M7.5 26 H40.5 Q39.5 36.5 30 39.5 H18 Q8.5 36.5 7.5 26 Z" {...shape('#ffffff')} />
      <path d="M10.2 31 H37.8" {...line} stroke={RED} strokeWidth={2} />
      <path d="M19 39.5 V42.5 H29 V39.5" {...line} />
      <circle cx="18" cy="22" r="0.9" fill={INK} />
      <circle cx="24" cy="20.5" r="0.9" fill={INK} />
      <circle cx="30" cy="22" r="0.9" fill={INK} />
    </g>
  ),

  // Gạo lứt & gạo mầm — hạt gạo nâu nảy mầm
  sprout: () => (
    <g>
      <path d="M24 27 C24 20 24 16 24 13" {...line} />
      <path d="M24 18 Q17 17 15 10.5 Q22.5 10 24 18 Z" {...shape(LEAF)} />
      <path d="M24 15 Q30.5 12.5 33 6 Q25.5 6.5 24 15 Z" {...shape(LEAF_LIGHT)} />
      <Grain x={24} y={31} fill="#c98b4f" size={1.5} />
      <Grain x={15.5} y={36} r={-40} fill="#d9a066" size={1.4} />
      <Grain x={32.5} y={36} r={40} fill="#b9773f" size={1.4} />
      <path d="M10 42.5 H38" {...line} strokeWidth={1.5} />
    </g>
  ),

  // Gạo nếp — xôi/bánh nếp gói lá, buộc lạt
  parcel: () => (
    <g>
      <path d="M24 6 L41 23 L24 40 L7 23 Z" {...shape(LEAF)} />
      <path d="M24 11 L36 23 L24 35 L12 23 Z" {...line} stroke="#e7f3dd" strokeWidth={1.2} />
      <path d="M15.5 14.5 L32.5 31.5" {...line} stroke={SACK} strokeWidth={2.6} />
      <path d="M32.5 14.5 L15.5 31.5" {...line} stroke={SACK} strokeWidth={2.6} />
      <path d="M24 6 L41 23 L24 40 L7 23 Z" {...line} />
      <path d="M21 40.5 Q24 44.5 27 40.5" {...line} stroke={SACK} strokeWidth={2} />
    </g>
  ),

  // Combo tiết kiệm — hai bao gạo + nhãn giảm giá
  combo: () => (
    <g>
      <g transform="translate(-7 5) scale(0.82)">
        <Sack emblem={false} />
      </g>
      <g transform="translate(11 3) scale(0.82)">
        <Sack />
      </g>
      <circle cx="37" cy="12" r="7.2" {...shape(RED)} />
      <path d="M34 15 L40 9" {...line} stroke="#fff" strokeWidth={1.6} />
      <circle cx="34.6" cy="9.6" r="1.2" fill="#fff" />
      <circle cx="39.4" cy="14.4" r="1.2" fill="#fff" />
    </g>
  ),

  // Quà tặng & doanh nghiệp — hộp quà buộc nơ, có bông lúa
  gift: () => (
    <g>
      <rect x="9.5" y="21" width="29" height="20" rx="2" {...shape('#fde3e1')} />
      <rect x="7" y="15.5" width="34" height="7" rx="2" {...shape(RED)} />
      <rect x="21.8" y="15.5" width="4.4" height="25.5" {...shape(GOLD)} />
      <path d="M24 15.5 C19 6 11.5 9.5 15 13.5 C17 15.5 21 15.5 24 15.5 Z" {...shape(GOLD)} />
      <path d="M24 15.5 C29 6 36.5 9.5 33 13.5 C31 15.5 27 15.5 24 15.5 Z" {...shape(GOLD)} />
      <Grain x={14.5} y={31} r={-30} fill={SACK} />
      <Grain x={33.5} y={31} r={30} fill={SACK} />
    </g>
  ),

  // Hũ & phụ kiện bảo quản — khạp gạo có nắp
  jar: () => (
    <g>
      <rect x="20.5" y="4.5" width="7" height="3.5" rx="1.5" {...shape('#8a5a32')} />
      <rect x="13.5" y="8" width="21" height="5.5" rx="2.2" {...shape('#8a5a32')} />
      <path d="M16 13.5 H32 V16 Q38.5 19.5 38.5 28.5 Q38.5 40.5 28.5 41.5 H19.5 Q9.5 40.5 9.5 28.5 Q9.5 19.5 16 16 Z" {...shape('#d9a066')} />
      <path d="M11 24.5 H37" {...line} strokeWidth={1.4} />
      <path d="M10.5 33.5 H37.5" {...line} strokeWidth={1.4} />
      <Grain x={20} y={29} r={-30} fill={RICE} />
      <Grain x={24} y={28.5} fill={RICE} />
      <Grain x={28} y={29} r={30} fill={RICE} />
    </g>
  ),

  // Việt Cam Credit — thẻ thanh toán + đồng xu
  credit: () => (
    <g>
      <rect x="5" y="11" width="31" height="21" rx="3" {...shape(RICE)} />
      <path d="M5 17 H36" {...line} strokeWidth={3.2} stroke={INK} />
      <rect x="9" y="22.5" width="8" height="5" rx="1.2" {...shape(GOLD)} strokeWidth={1.3} />
      <circle cx="34" cy="32.5" r="9" {...shape(GOLD)} />
      <circle cx="34" cy="32.5" r="6" {...line} strokeWidth={1.2} />
      <text x="34" y="36" textAnchor="middle" fontSize="9" fontWeight="700" fill={INK} fontFamily="Arial, sans-serif">₫</text>
    </g>
  ),

  // Việt Cam Đầu tư — chồng xu và cây lúa vươn lên
  invest: () => (
    <g>
      <path d="M10 39.5 V42 Q19 45 28 42 V39.5" {...shape(GOLD)} />
      <ellipse cx="19" cy="39.5" rx="9" ry="3" {...shape(GOLD)} />
      <path d="M10 33.5 V36 Q19 39 28 36 V33.5" {...shape(GOLD)} />
      <ellipse cx="19" cy="33.5" rx="9" ry="3" {...shape(GOLD)} />
      <path d="M10 27.5 V30 Q19 33 28 30 V27.5" {...shape(GOLD)} />
      <ellipse cx="19" cy="27.5" rx="9" ry="3" {...shape(GOLD)} />
      <path d="M35 42 C35 32 35 22 33 12" {...line} />
      <path d="M35 30 Q41 27 42 21 Q36 22.5 35 30 Z" {...shape(LEAF)} />
      <path d="M34.5 23 Q28.5 21 28 15 Q33.8 16.5 34.5 23 Z" {...shape(LEAF_LIGHT)} />
      <Grain x={33} y={9} r={-10} />
      <Grain x={29.8} y={11.5} r={-45} />
      <Grain x={36.2} y={11.5} r={30} />
    </g>
  ),

  // Việt Cam Bảo hiểm — khiên bảo vệ, bên trong là mái nhà và trái tim
  shield: () => (
    <g>
      <path d="M24 5 L39 10.5 V22 Q39 35 24 43 Q9 35 9 22 V10.5 Z" {...shape('#e6f4e8')} />
      <path d="M24 9.5 L35 13.5 V22 Q35 32 24 38.5 Q13 32 13 22 V13.5 Z" {...line} stroke={LEAF} strokeWidth={1.3} />
      <path d="M24 31 C18 26.5 16.5 23.5 17.5 21 C18.6 18.2 22.3 17.8 24 20.6 C25.7 17.8 29.4 18.2 30.5 21 C31.5 23.5 30 26.5 24 31 Z" {...shape(RED)} />
    </g>
  ),

  // Gạo chọn từng lứa — bông lúa trĩu hạt
  ear: () => (
    <g>
      <path d="M17 43 C21 33 24 22 26 6" {...line} />
      <Grain x={22.5} y={31} r={-35} size={1.15} />
      <Grain x={28} y={28.5} r={40} size={1.15} />
      <Grain x={24} y={23} r={-30} size={1.15} />
      <Grain x={29.5} y={20.5} r={40} size={1.15} />
      <Grain x={25.2} y={15} r={-25} size={1.15} />
      <Grain x={30} y={12.5} r={40} size={1.05} />
      <Grain x={26.6} y={8.2} r={-10} size={1} />
      <path d="M19.5 37 Q11 35 8.5 27 Q16.5 28 19.5 37 Z" {...shape(LEAF)} />
    </g>
  ),

  // Freeship — xe tải chở bao gạo
  truck: () => (
    <g>
      <g transform="translate(5 3) scale(0.48)">
        <Sack emblem={false} />
      </g>
      <rect x="4" y="21" width="24" height="15" rx="1.5" {...shape(RED)} />
      <path d="M28 25 H36 L42 31 V36 H28 Z" {...shape('#ffffff')} />
      <path d="M31 25 V30.5 H41.5" {...line} strokeWidth={1.4} />
      <circle cx="12" cy="37.5" r="4" {...shape('#ffffff')} />
      <circle cx="35" cy="37.5" r="4" {...shape('#ffffff')} />
      <path d="M8 28.5 H20" {...line} stroke="#fff" strokeWidth={1.6} />
    </g>
  ),

  // Đổi trả tận nhà — ngôi nhà và mũi tên vòng
  home: () => (
    <g>
      <path d="M9 22 L24 9 L39 22" {...line} />
      <path d="M12.5 19.5 V39 H35.5 V19.5" {...shape(RICE)} />
      <rect x="20" y="28" width="8" height="11" rx="1" {...shape(GOLD)} />
      <path d="M41 33 A11 11 0 0 1 30 44" {...line} stroke={LEAF} strokeWidth={2.2} />
      <path d="M41 28.5 V33.5 H36" {...line} stroke={LEAF} strokeWidth={2.2} />
    </g>
  ),
};

/** Danh mục → hình vẽ. */
const BY_CATEGORY: Record<string, string> = {
  'gao-dac-san': 'sack',
  'gao-hang-ngay': 'bowl',
  'gao-lut-gao-mam': 'sprout',
  'gao-nep': 'parcel',
  'combo-tiet-kiem': 'combo',
  'qua-tang': 'gift',
  'phu-kien-bao-quan': 'jar',
  'vietcam-credit': 'credit',
  'vietcam-dau-tu': 'invest',
  'vietcam-bao-hiem': 'shield',
};

export function RiceIcon({ name, size = 48, title }: { name: string; size?: number; title?: string }) {
  const draw = DRAWINGS[name] || DRAWINGS.sack;
  return (
    <svg className="rice-icon" width={size} height={size} viewBox="0 0 48 48" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      {draw()}
    </svg>
  );
}

export function CategoryIcon({ slug, size = 48 }: { slug: string; size?: number }) {
  return <RiceIcon name={BY_CATEGORY[slug] || 'sack'} size={size} />;
}
