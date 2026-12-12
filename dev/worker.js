// Worker dùng cho môi trường local: bọc server.js (handle) + phục vụ file tĩnh đã build.
// Không dùng trên production (Nexrall tự cung cấp phần này).
import { handle } from '../server.js';

// D1 local tách exec() theo từng dòng → migration nhiều dòng sẽ lỗi. Chuyển exec sang prepare().run().
function wrapDb(db) {
  return new Proxy(db, {
    get(target, prop) {
      if (prop === 'exec') return async (sql) => target.prepare(sql).run();
      const value = target[prop];
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === '/__nexrall/ratelimit') return Response.json({ allowed: true });

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      const appEnv = {
        ...env,
        DB: wrapDb(env.DB),
        USER_ID: env.DEV_AS_OWNER === '1' ? env.OWNER_ID : 'anon',
      };
      return handle(request, appEnv, ctx);
    }

    const res = await env.ASSETS.fetch(request);
    if (res.status !== 404) return res;
    return env.ASSETS.fetch(new Request(new URL('/index.html', url), request));
  },
};
