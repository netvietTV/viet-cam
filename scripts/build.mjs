// Build frontend ra dist/ (Vercel phục vụ thư mục này như file tĩnh):
// biên dịch từng file src/**/*.ts(x) sang .js, đổi đường dẫn import .ts/.tsx → .js,
// chép CSS, index.html và thư viện UMD (React, ReactDOM, lucide) vào dist/vendor/*.
import * as esbuild from 'esbuild';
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

const rewriteImports = (code) =>
  code.replace(/((?:from|import)\s*\(?\s*['"])(\.{1,2}\/[^'"]+?)\.tsx?(['"])/g, '$1$2.js$3');

async function buildFile(file) {
  // File .js thuần trong src (dữ liệu dùng chung với server, vd src/lib/brand-data.js): chép nguyên.
  if (file.endsWith('.js')) {
    const destJs = path.join(out, path.relative(root, file));
    fs.mkdirSync(path.dirname(destJs), { recursive: true });
    fs.copyFileSync(file, destJs);
    return;
  }
  if (file.endsWith('.d.ts') || !/\.tsx?$/.test(file)) return;
  const src = fs.readFileSync(file, 'utf8');
  const result = await esbuild.transform(src, {
    loader: file.endsWith('.tsx') ? 'tsx' : 'ts',
    jsx: 'transform',
    jsxFactory: 'React.createElement',
    jsxFragment: 'React.Fragment',
    format: 'esm',
    target: 'es2020',
    sourcefile: path.relative(root, file),
    sourcemap: process.env.NODE_ENV === 'production' ? false : 'inline',
    minify: process.env.NODE_ENV === 'production',
  });
  const dest = path.join(out, path.relative(root, file)).replace(/\.tsx?$/, '.js');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, rewriteImports(result.code));
}

function buildStatic() {
  for (const f of walk(path.join(root, 'styles'))) copy(f, path.join(out, path.relative(root, f)));
  // index.html = trang bán hàng, admin.html = trang quản trị (/admin).
  for (const page of ['index.html', 'admin.html']) {
    const html = fs
      .readFileSync(path.join(root, page), 'utf8')
      .replace(/(\/src\/[^"']+)\.tsx(["'])/g, '$1.js$2');
    fs.writeFileSync(path.join(out, page), html);
  }
}

function buildCdn() {
  const nm = path.join(root, 'node_modules');
  const cdn = path.join(out, 'vendor');
  copy(path.join(nm, 'react/umd/react.production.min.js'), path.join(cdn, 'react/umd/react.production.min.js'));
  copy(path.join(nm, 'react-dom/umd/react-dom.production.min.js'), path.join(cdn, 'react-dom/umd/react-dom.production.min.js'));
  copy(path.join(nm, 'lucide/dist/umd/lucide.min.js'), path.join(cdn, 'lucide/dist/umd/lucide.min.js'));
  // Tạo mã QR ngay trên trình duyệt (poster bảo hiểm, phân hệ QR) — tự phục vụ, không phụ thuộc CDN ngoài.
  copy(path.join(nm, 'qrcode-generator/qrcode.js'), path.join(cdn, 'qrcode-generator/qrcode.js'));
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
  buildStatic();
  await Promise.all(walk(path.join(root, 'src')).map(buildFile));
  console.log('[build] xong →', path.relative(root, out));
}

await buildAll();

if (watch) {
  console.log('[build] đang theo dõi src/, styles/, index.html …');
  const onChange = (file) => async () => {
    try {
      if (file && /\.tsx?$/.test(file)) await buildFile(file);
      else buildStatic();
      console.log('[build] cập nhật', file ? path.relative(root, file) : 'static');
    } catch (e) {
      console.error('[build] lỗi:', e.message);
    }
  };
  fs.watch(path.join(root, 'src'), { recursive: true }, (_, name) => name && onChange(path.join(root, 'src', name))());
  fs.watch(path.join(root, 'styles'), { recursive: true }, () => onChange(null)());
  fs.watch(path.join(root, 'index.html'), () => onChange(null)());
  fs.watch(path.join(root, 'admin.html'), () => onChange(null)());
}
