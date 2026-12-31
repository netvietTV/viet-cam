// Server local mô phỏng Vercel: phục vụ dist/ như file tĩnh, chuyển /api/* vào cùng handler
// mà Vercel Function (api/index.js) dùng. Biến môi trường đọc từ .env.local.
//
//   npm run dev     → build frontend + chạy server (tự khởi động lại khi sửa server/)
//   npm run watch   → (terminal khác) build lại frontend khi sửa src/, styles/, index.html

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from '../server.js';
import { isSeoPath } from '../server/seo.js';
import { isInvestPath } from '../server/invest-page.js';
import { getEnv } from '../server/platform/env.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const port = Number(process.env.PORT) || 3333;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function serveApi(req, res, url) {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (Array.isArray(v)) v.forEach((x) => headers.append(k, x));
    else if (v !== undefined) headers.set(k, v);
  }
  headers.set('x-real-ip', req.socket.remoteAddress || '127.0.0.1');
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req);
  const request = new Request(url, { method: req.method, headers, body });

  const response = await handle(request, getEnv());
  const out = {};
  response.headers.forEach((v, k) => { out[k] = v; });
  res.writeHead(response.status, out);
  res.end(req.method === 'HEAD' ? undefined : Buffer.from(await response.arrayBuffer()));
}

function serveStatic(req, res, url) {
  let file = path.join(dist, decodeURIComponent(url.pathname));
  if (!file.startsWith(dist)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'app.html');
  // Giống rewrite trong vercel.json: /admin/* → admin.html, còn lại → app.html.
  if (!fs.existsSync(file)) {
    const isAdmin = url.pathname === '/admin' || url.pathname.startsWith('/admin/');
    file = path.join(dist, isAdmin ? 'admin.html' : 'app.html');
  }
  res.writeHead(200, {
    'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(file).pipe(res);
}

const server = http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost:' + port));
    try {
      // Giống vercel.json: /api/* và các trang SEO dựng sẵn (server/seo.js) đi qua function.
      if (url.pathname === '/api' || url.pathname.startsWith('/api/') || isInvestPath(url) || isSeoPath(url.pathname)) await serveApi(req, res, url);
      else serveStatic(req, res, url);
    } catch (error) {
      console.error('[dev] ' + req.method + ' ' + url.pathname + ' → ' + (error.stack || error));
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: String(error.message || error) }));
    }
  })
  .listen(port, () => console.log('[dev] Việt Cam chạy tại http://localhost:' + port));

// Giữ kết nối keep-alive lâu hơn client (mặc định Node đóng sau 5s đúng lúc fetch đang tái dùng
// kết nối → lỗi "fetch failed / ECONNRESET" ngẫu nhiên khi chạy smoke test hoặc script).
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
