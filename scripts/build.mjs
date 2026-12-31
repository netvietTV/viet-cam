// Build frontend ra dist/ (Vercel phục vụ thư mục này như file tĩnh):
//  - GỘP mã nguồn thành 1 file JS cho cửa hàng (src/main.tsx) và 1 file cho quản trị (src/admin/main.tsx)
//    → dist/assets/<tên>-<hash>.js. Trước đây mỗi file .ts(x) là một module riêng (≈110 file): trình duyệt
//    phải tải nối đuôi theo chuỗi import nên giao diện hiện chậm (khách thấy HTML dựng sẵn chưa có giao diện).
//  - CSS chép sang dist/styles/<tên>-<hash>.css. Tên file đổi theo nội dung → cache 1 năm (vercel.json).
//  - index.html / admin.html được viết lại để trỏ đúng tên file có hash (index.html → dist/app.html, xem buildHtml).
//  - Thư viện UMD (React, ReactDOM, lucide) vào dist/vendor/*, font tự host vào dist/fonts/.
import * as esbuild from 'esbuild';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist');
const watch = process.argv.includes('--watch');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

const hashOf = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);

// Ba điểm vào: trang bán hàng, trang quản trị, website đầu tư. Khoá = tên file đầu ra.
const ENTRIES = { main: 'src/main.tsx', admin: 'src/admin/main.tsx', invest: 'src/invest/main.tsx' };
const assetNames = {}; // 'main' → 'assets/main-ab12cd34ef.js', 'styles/main.css' → 'styles/main-….css'

async function buildScripts() {
  const assets = path.join(out, 'assets');
  fs.rmSync(assets, { recursive: true, force: true });
  fs.mkdirSync(assets, { recursive: true });
  // Luôn nén khi build (Vercel không nhất thiết đặt NODE_ENV); chỉ chế độ --watch khi phát triển mới giữ mã dễ đọc + sourcemap.
  const prod = !watch && process.env.NODE_ENV !== 'development';
  for (const [name, entry] of Object.entries(ENTRIES)) {
    const result = await esbuild.build({
      entryPoints: [path.join(root, entry)],
      bundle: true,
      write: false,
      format: 'esm',
      target: 'es2020',
      jsx: 'transform',
      jsxFactory: 'React.createElement',
      jsxFragment: 'React.Fragment',
      minify: prod,
      sourcemap: prod ? false : 'inline',
      legalComments: 'none',
      logLevel: 'warning',
    });
    const code = result.outputFiles[0].contents;
    const file = 'assets/' + name + '-' + hashOf(code) + '.js';
    fs.writeFileSync(path.join(out, file), code);
    assetNames[name] = file;
  }
}

function buildStyles() {
  const dir = path.join(out, 'styles');
  fs.mkdirSync(dir, { recursive: true });
  // Xoá bản có hash cũ (giữ fonts.css do buildFonts sinh ra).
  for (const f of fs.readdirSync(dir)) if (/-[0-9a-f]{10}\.css$/.test(f)) fs.rmSync(path.join(dir, f));
  const sources = walk(path.join(root, 'styles')).map((f) => ['styles/' + path.relative(path.join(root, 'styles'), f).replace(/\\/g, '/'), fs.readFileSync(f)]);
  sources.push(['styles/fonts.css', fs.readFileSync(path.join(dir, 'fonts.css'))]);
  for (const [rel, buf] of sources) {
    if (!rel.endsWith('.css')) continue;
    const file = rel.replace(/\.css$/, '-' + hashOf(buf) + '.css');
    fs.writeFileSync(path.join(out, file), buf);
    assetNames[rel] = file;
  }
}

function buildHtml() {
  // index.html = trang bán hàng, admin.html = trang quản trị (/admin).
  for (const [page, entry] of [['index.html', 'main'], ['admin.html', 'admin'], ['invest.html', 'invest']]) {
    let html = fs.readFileSync(path.join(root, page), 'utf8');
    html = html.replace(/<script type="module" src="\/src\/[^"]+"><\/script>/, '<script type="module" src="/' + assetNames[entry] + '"></script>');
    html = html.replace(/href="\/(styles\/[^"]+\.css)"/g, (m, rel) => (assetNames[rel] ? 'href="/' + assetNames[rel] + '"' : m));
    if (!html.includes(assetNames[entry])) throw new Error('Không tìm thấy thẻ <script type="module" src="/src/…"> trong ' + page);
    // Trang bán hàng ghi ra dist/app.html, KHÔNG phải dist/index.html: Vercel ưu tiên file tĩnh, nên có
    // index.html thì "/" không qua function → không đổi được canonical theo tên miền (chạy song song
    // vietcam360.vn + vtvvietcam.vn). "/" do server/seo.js dựng, các đường dẫn SPA khác rewrite về /app.html.
    fs.writeFileSync(path.join(out, page === 'index.html' ? 'app.html' : page), html);
  }
  fs.rmSync(path.join(out, 'index.html'), { force: true });
}

function buildCdn() {
  const nm = path.join(root, 'node_modules');
  const cdn = path.join(out, 'vendor');
  copy(path.join(nm, 'react/umd/react.production.min.js'), path.join(cdn, 'react/umd/react.production.min.js'));
  copy(path.join(nm, 'react-dom/umd/react-dom.production.min.js'), path.join(cdn, 'react-dom/umd/react-dom.production.min.js'));
  copy(path.join(nm, 'lucide/dist/umd/lucide.min.js'), path.join(cdn, 'lucide/dist/umd/lucide.min.js'));
  // Tạo mã QR ngay trên trình duyệt (poster bảo hiểm, phân hệ QR) — tự phục vụ, không phụ thuộc CDN ngoài.
  copy(path.join(nm, 'qrcode-generator/qrcode.js'), path.join(cdn, 'qrcode-generator/qrcode.js'));
  // Đăng ký bảo hiểm (/kich-hoat): đọc mã QR trên CCCD (jsQR) và xem trước Bản yêu cầu .docx (JSZip + docx-preview).
  // Chỉ nạp khi khách tới bước cần dùng (src/lib/vendor-script.ts).
  copy(path.join(nm, 'jszip/dist/jszip.min.js'), path.join(cdn, 'jszip/jszip.min.js'));
  copy(path.join(nm, 'docx-preview/dist/docx-preview.min.js'), path.join(cdn, 'docx-preview/docx-preview.min.js'));
  const jsqr = esbuild.transformSync(fs.readFileSync(path.join(nm, 'jsqr/dist/jsQR.js'), 'utf8'), { minify: true, legalComments: 'none' }).code;
  fs.mkdirSync(path.join(cdn, 'jsqr'), { recursive: true });
  fs.writeFileSync(path.join(cdn, 'jsqr/jsQR.min.js'), jsqr);
}

// Font Be Vietnam Pro tự host (không gọi Google Fonts): chép woff2 các cỡ 400–800 và sinh
// dist/styles/fonts.css từ CSS của @fontsource (giữ unicode-range → trình duyệt chỉ tải bộ chữ cần dùng).
const FONT_WEIGHTS = [400, 500, 600, 700, 800, 900];
function buildFonts() {
  const pkg = path.join(root, 'node_modules/@fontsource/be-vietnam-pro');
  const dest = path.join(out, 'fonts/be-vietnam-pro');
  let css = '/* Be Vietnam Pro — sinh tự động bởi scripts/build.mjs, không sửa tay */\n';
  for (const weight of FONT_WEIGHTS) {
    const source = fs.readFileSync(path.join(pkg, weight + '.css'), 'utf8');
    css += source
      .replace(/,\s*url\(\.\/files\/[^)]+\.woff\) format\('woff'\)/g, '')
      .replace(/url\(\.\/files\/([^)]+\.woff2)\)/g, (_, file) => {
        copy(path.join(pkg, 'files', file), path.join(dest, file));
        return 'url(/fonts/be-vietnam-pro/' + file + ')';
      });
  }
  fs.mkdirSync(path.join(out, 'styles'), { recursive: true });
  fs.writeFileSync(path.join(out, 'styles/fonts.css'), css);
}

// public/: favicon, icon, manifest… chép nguyên vào gốc dist/.
function buildPublic() {
  const dir = path.join(root, 'public');
  if (!fs.existsSync(dir)) return;
  for (const f of walk(dir)) copy(f, path.join(out, path.relative(dir, f)));
}

async function buildAll() {
  fs.rmSync(out, { recursive: true, force: true });
  buildCdn();
  buildFonts();
  buildPublic();
  buildStyles();
  await buildScripts();
  buildHtml();
  console.log('[build] xong →', path.relative(root, out), Object.values(assetNames).filter((n) => n.endsWith('.js')).join(', '));
}

await buildAll();

if (watch) {
  console.log('[build] đang theo dõi src/, styles/, index.html …');
  let timer = null;
  const rebuild = (what) => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        if (what === 'styles') buildStyles();
        else await buildScripts();
        buildHtml();
        console.log('[build] cập nhật', what);
      } catch (e) {
        console.error('[build] lỗi:', e.message);
      }
    }, 120);
  };
  fs.watch(path.join(root, 'src'), { recursive: true }, () => rebuild('src'));
  fs.watch(path.join(root, 'styles'), { recursive: true }, () => rebuild('styles'));
  fs.watch(path.join(root, 'index.html'), () => rebuild('html'));
  fs.watch(path.join(root, 'admin.html'), () => rebuild('html'));
  fs.watch(path.join(root, 'invest.html'), () => rebuild('html'));
}
