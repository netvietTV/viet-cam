// Công cụ tạo mã QR cho đường dẫn bất kỳ (trang sản phẩm, bài viết, poster bảo hiểm, Zalo, Facebook…).
// Chạy hoàn toàn trên trình duyệt: không lưu gì vào cơ sở dữ liệu. Tải về PNG (in ấn, gửi Zalo) hoặc
// SVG (phóng to không vỡ). Sau khi tạo, nếu trình duyệt có BarcodeDetector thì quét thử ảnh PNG để
// chắc chắn mã đọc được và trỏ đúng link.

import { Icon } from '../../components/icon.tsx';
import { toast } from '../../features/toast/store.ts';
import { loadQrLib } from '../../lib/qr-code.ts';
import { ModuleHead } from './ui.tsx';

const PRESETS: [string, string][] = [
  ['Trang chủ', '/'],
  ['Mua gạo tặng bảo hiểm', '/bao-hiem'],
  ['Tin tức', '/tin-tuc'],
  ['Gạo đặc sản', '/danh-muc/gao-dac-san'],
  ['Liên hệ', '/trang/lien-he'],
];

const SIZES = [512, 1024, 2048];

function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** Kiểm tra & chuẩn hoá link: đường dẫn trong site (/...) → thêm tên miền; chỉ nhận http(s). */
function normalizeUrl(raw: string): { url: string; error: string } {
  const value = raw.trim();
  if (!value) return { url: '', error: 'Nhập đường dẫn cần tạo mã' };
  let candidate = value;
  if (value.startsWith('/')) candidate = location.origin + value;
  else if (!/^[a-z]+:\/\//i.test(value)) candidate = 'https://' + value;
  try {
    const u = new URL(candidate);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return { url: '', error: 'Chỉ hỗ trợ link http:// hoặc https://' };
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return { url: '', error: 'Tên miền không hợp lệ' };
    return { url: u.toString(), error: '' };
  } catch (_) {
    return { url: '', error: 'Đường dẫn không hợp lệ' };
  }
}

function withUtm(url: string, utm: { source: string; medium: string; campaign: string }): string {
  if (!url || (!utm.source && !utm.medium && !utm.campaign)) return url;
  const u = new URL(url);
  if (utm.source) u.searchParams.set('utm_source', utm.source.trim());
  if (utm.medium) u.searchParams.set('utm_medium', utm.medium.trim());
  if (utm.campaign) u.searchParams.set('utm_campaign', utm.campaign.trim());
  return u.toString();
}

interface Matrix { count: number; dark: (r: number, c: number) => boolean }

function buildMatrix(lib: any, text: string, level: string): Matrix {
  const qr = lib(0, level);
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  return { count, dark: (r, c) => qr.isDark(r, c) };
}

function svgOf(m: Matrix, fg: string, bg: string, caption: string): string {
  const margin = 4;
  const cell = 10;
  const side = (m.count + margin * 2) * cell;
  const capH = caption ? 70 : 0;
  let path = '';
  for (let r = 0; r < m.count; r += 1) {
    for (let c = 0; c < m.count; c += 1) {
      if (m.dark(r, c)) path += 'M' + (c + margin) * cell + ' ' + (r + margin) * cell + 'h' + cell + 'v' + cell + 'h-' + cell + 'z';
    }
  }
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + side + ' ' + (side + capH) + '" width="' + side + '" height="' + (side + capH) + '" shape-rendering="crispEdges">' +
    '<rect width="100%" height="100%" fill="' + bg + '"/>' +
    '<path d="' + path + '" fill="' + fg + '"/>' +
    (caption
      ? '<text x="' + side / 2 + '" y="' + (side + capH / 2) + '" text-anchor="middle" dominant-baseline="middle" font-family="Be Vietnam Pro, Arial, sans-serif" font-size="34" font-weight="700" fill="' + fg + '">' + esc(caption) + '</text>'
      : '') +
    '</svg>'
  );
}

async function pngOf(m: Matrix, fg: string, bg: string, caption: string, size: number): Promise<Blob> {
  const margin = 4;
  const cell = Math.max(1, Math.floor(size / (m.count + margin * 2)));
  const side = cell * (m.count + margin * 2);
  const capH = caption ? Math.round(side * 0.12) : 0;
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side + capH;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = fg;
  for (let r = 0; r < m.count; r += 1) {
    for (let c = 0; c < m.count; c += 1) {
      if (m.dark(r, c)) ctx.fillRect((c + margin) * cell, (r + margin) * cell, cell, cell);
    }
  }
  if (caption) {
    ctx.font = '700 ' + Math.round(capH * 0.45) + 'px "Be Vietnam Pro", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(caption, side / 2, side + capH / 2, side - cell * margin * 2);
  }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Không tạo được ảnh PNG'))), 'image/png'));
}

function save(blob: Blob, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function fileSlug(url: string): string {
  try {
    const u = new URL(url);
    const path = (u.pathname.replace(/\/+$/, '') || '/trang-chu').split('/').filter(Boolean).join('-');
    return ('qr-' + (u.hostname.includes(location.hostname) ? '' : u.hostname.replace(/\./g, '-') + '-') + path).slice(0, 60);
  } catch (_) {
    return 'qr-vietcam';
  }
}

export function QrToolModule() {
  const [input, setInput] = React.useState('/bao-hiem');
  const [utm, setUtm] = React.useState({ source: '', medium: '', campaign: '' });
  const [showUtm, setShowUtm] = React.useState(false);
  const [fg, setFg] = React.useState('#0f2b4c');
  const [bg, setBg] = React.useState('#ffffff');
  const [caption, setCaption] = React.useState('');
  const [size, setSize] = React.useState(1024);
  const [level, setLevel] = React.useState('M');
  const [lib, setLib] = React.useState<any>(() => (window as any).qrcode || null);
  const [libError, setLibError] = React.useState('');
  const [scan, setScan] = React.useState<{ state: 'idle' | 'checking' | 'ok' | 'fail' | 'na'; text?: string }>({ state: 'idle' });

  React.useEffect(() => {
    if (lib) return;
    loadQrLib().then((l) => setLib(() => l)).catch(() => setLibError('Không tải được bộ tạo mã QR. Kiểm tra mạng rồi tải lại trang.'));
  }, []);

  const norm = normalizeUrl(input);
  const finalUrl = norm.error ? '' : withUtm(norm.url, utm);
  const lowContrast = luminance(fg) > 0.35 || luminance(bg) < 0.6 || Math.abs(luminance(bg) - luminance(fg)) < 0.5;

  let matrix: Matrix | null = null;
  let buildError = '';
  if (lib && finalUrl) {
    try { matrix = buildMatrix(lib, finalUrl, level); } catch (_) { buildError = 'Đường dẫn quá dài để tạo mã QR'; }
  }
  const svg = matrix ? svgOf(matrix, fg, bg, caption.trim()) : '';

  // Quét thử: tạo PNG rồi đọc lại bằng BarcodeDetector (Chrome/Edge/Android). Trình duyệt khác → bỏ qua.
  React.useEffect(() => {
    if (!matrix) { setScan({ state: 'idle' }); return; }
    const Detector = (window as any).BarcodeDetector;
    if (!Detector) { setScan({ state: 'na' }); return; }
    let cancelled = false;
    setScan({ state: 'checking' });
    const timer = setTimeout(async () => {
      try {
        const blob = await pngOf(matrix!, fg, bg, '', 512);
        const bitmap = await createImageBitmap(blob);
        const found = await new Detector({ formats: ['qr_code'] }).detect(bitmap);
        if (cancelled) return;
        const text = found && found[0] ? String(found[0].rawValue) : '';
        setScan({ state: text === finalUrl ? 'ok' : 'fail', text });
      } catch (_) {
        if (!cancelled) setScan({ state: 'na' });
      }
    }, 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [finalUrl, fg, bg, level, !!lib]);

  const downloadPng = async () => {
    if (!matrix) return;
    try {
      save(await pngOf(matrix, fg, bg, caption.trim(), size), fileSlug(finalUrl) + '.png');
      toast('Đã tải mã QR (PNG ' + size + 'px)', 'ok');
    } catch (error: any) {
      toast(error && error.message ? error.message : 'Không tải được ảnh', 'err');
    }
  };
  const downloadSvg = () => {
    if (!svg) return;
    save(new Blob([svg], { type: 'image/svg+xml' }), fileSlug(finalUrl) + '.svg');
    toast('Đã tải mã QR (SVG)', 'ok');
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(finalUrl);
      toast('Đã chép link', 'ok');
    } catch (_) {
      toast('Trình duyệt không cho chép — hãy bôi đen link và chép tay', 'err');
    }
  };

  return (
    <div className="adm-stack">
      <ModuleHead
        title="Tạo mã QR"
        sub="Tạo mã QR cho link bất kỳ để in lên túi gạo, poster, danh thiếp hoặc gửi Zalo. Mã không lưu vào hệ thống — tạo lại bất cứ lúc nào."
      />
      <div className="qrt-grid">
        <section className="adm-panel">
          <div className="adm-panel-body">
            <div className="field">
              <label htmlFor="qrt-url">Đường dẫn</label>
              <input
                className={'input' + (norm.error && input.trim() ? ' input-error' : '')}
                id="qrt-url"
                value={input}
                placeholder="VD: /san-pham/gao-st25-lua-tom-5kg hoặc https://zalo.me/…"
                onChange={(e: any) => setInput(e.target.value)}
              />
              {norm.error && input.trim() ? <div className="field-error">{norm.error}</div> : <div className="tiny muted">Link trong website có thể gõ ngắn bắt đầu bằng "/".</div>}
              <div className="qrt-presets">
                {PRESETS.map(([label, path]) => (
                  <button key={path} type="button" className={'voucher-tab' + (input === path ? ' on' : '')} onClick={() => setInput(path)}>{label}</button>
                ))}
              </div>
            </div>

            <button type="button" className="qrt-toggle" onClick={() => setShowUtm(!showUtm)} aria-expanded={showUtm}>
              <Icon name={showUtm ? 'chevron-down' : 'chevron-right'} size={14} /> Gắn mã theo dõi (UTM) để biết khách đến từ đâu
            </button>
            {showUtm ? (
              <div className="qrt-utm qrt-3">
                <div className="field">
                  <label htmlFor="qrt-src">Nguồn</label>
                  <input className="input" id="qrt-src" placeholder="poster, tui-gao, zalo" value={utm.source} onChange={(e: any) => setUtm({ ...utm, source: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="qrt-med">Kênh</label>
                  <input className="input" id="qrt-med" placeholder="qr" value={utm.medium} onChange={(e: any) => setUtm({ ...utm, medium: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="qrt-camp">Chiến dịch</label>
                  <input className="input" id="qrt-camp" placeholder="tet-2027" value={utm.campaign} onChange={(e: any) => setUtm({ ...utm, campaign: e.target.value })} />
                </div>
              </div>
            ) : null}

            <div className="grid-2">
              <div className="field">
                <label htmlFor="qrt-fg">Màu mã</label>
                <span className="qrt-color"><input type="color" id="qrt-fg" value={fg} onChange={(e: any) => setFg(e.target.value)} /><code>{fg}</code></span>
              </div>
              <div className="field">
                <label htmlFor="qrt-bg">Màu nền</label>
                <span className="qrt-color"><input type="color" id="qrt-bg" value={bg} onChange={(e: any) => setBg(e.target.value)} /><code>{bg}</code></span>
              </div>
            </div>
            {lowContrast ? <div className="field-error" style={{ marginTop: -6, marginBottom: 10 }}>Màu mã cần đậm và nền cần sáng — độ tương phản thấp, nhiều điện thoại sẽ không quét được.</div> : null}

            <div className="field">
              <label htmlFor="qrt-cap">Chữ dưới mã (không bắt buộc)</label>
              <input className="input" id="qrt-cap" maxLength={40} placeholder="VD: Quét để nhận bảo hiểm" value={caption} onChange={(e: any) => setCaption(e.target.value)} />
            </div>

            <div className="grid-2">
              <div className="field">
                <label htmlFor="qrt-size">Kích thước PNG</label>
                <select className="select" id="qrt-size" value={size} onChange={(e: any) => setSize(Number(e.target.value))}>
                  {SIZES.map((s) => <option key={s} value={s}>{s + ' px' + (s === 1024 ? ' (in A5/A4)' : s === 2048 ? ' (in khổ lớn)' : ' (Zalo, web)')}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="qrt-level">Độ bền khi trầy xước</label>
                <select className="select" id="qrt-level" value={level} onChange={(e: any) => setLevel(e.target.value)}>
                  <option value="L">Thấp — mã thưa, dễ quét trên màn hình</option>
                  <option value="M">Vừa (khuyên dùng)</option>
                  <option value="Q">Cao — in trên bao bì</option>
                  <option value="H">Rất cao — bề mặt dễ trầy</option>
                </select>
              </div>
            </div>
          </div>
        </section>

        <section className="adm-panel qrt-preview">
          <div className="adm-panel-body">
            {libError ? <div className="form-error">{libError}</div> : null}
            {buildError ? <div className="form-error">{buildError}</div> : null}
            <div className="qrt-canvas" aria-label="Xem trước mã QR">
              {svg ? <div className="qrt-svg" dangerouslySetInnerHTML={{ __html: svg }} /> : <p className="tiny muted">{lib ? 'Nhập đường dẫn để xem mã' : 'Đang tải…'}</p>}
            </div>
            {finalUrl ? <div className="qrt-link" title={finalUrl}>{finalUrl}</div> : null}
            {matrix ? (
              <div className={'qrt-scan qrt-scan-' + scan.state}>
                {scan.state === 'checking' ? <><Icon name="loader" size={14} /> Đang quét thử…</> : null}
                {scan.state === 'ok' ? <><Icon name="circle-check" size={14} /> Đã quét thử: mã đọc được và mở đúng link</> : null}
                {scan.state === 'fail' ? <><Icon name="triangle-alert" size={14} /> Quét thử không đọc được — tăng độ tương phản màu</> : null}
                {scan.state === 'na' ? <><Icon name="smartphone" size={14} /> Hãy quét thử bằng camera điện thoại trước khi in</> : null}
              </div>
            ) : null}
            <div className="qrt-actions">
              <button className="btn" type="button" id="qrt-png" disabled={!matrix} onClick={downloadPng}><Icon name="download" size={15} /> Tải PNG</button>
              <button className="btn btn-ghost" type="button" id="qrt-svg" disabled={!matrix} onClick={downloadSvg}><Icon name="download" size={15} /> Tải SVG</button>
              <button className="btn btn-ghost" type="button" disabled={!finalUrl} onClick={copyLink}><Icon name="copy" size={15} /> Chép link</button>
              {finalUrl ? <a className="btn btn-ghost" href={finalUrl} target="_blank" rel="noopener noreferrer"><Icon name="external-link" size={15} /> Mở thử</a> : null}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
