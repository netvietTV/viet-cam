// Vercel Function: mọi request /api/* được rewrite về đây (xem vercel.json).
// request.url vẫn giữ đường dẫn gốc nên server.js định tuyến như trước.

import { handle } from '../server.js';
import { getEnv } from '../server/platform/env.js';

async function run(request) {
  let env;
  try {
    env = getEnv();
  } catch (error) {
    console.error('[api] cấu hình thiếu: ' + error.message);
    return Response.json({ error: 'Máy chủ chưa được cấu hình' }, { status: 503 });
  }
  return handle(request, env);
}

export const GET = run;
export const POST = run;
export const PUT = run;
export const PATCH = run;
export const DELETE = run;
export const HEAD = run;
export const OPTIONS = run;
