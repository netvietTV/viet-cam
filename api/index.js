// Vercel Function: mọi request /api/* được rewrite về đây (xem vercel.json).
// request.url vẫn giữ đường dẫn gốc nên server.js định tuyến như trước.
//
// Code server được nạp bằng import động bên trong try/catch: nếu nạp lỗi (thiếu file khi đóng gói,
// sai phiên bản Node…) function vẫn trả JSON nói rõ lỗi gì thay vì sập với "Internal Server Error".

let modules = null;

function load() {
  if (!modules) {
    modules = Promise.all([import('../server.js'), import('../server/platform/env.js')]).catch((error) => {
      modules = null; // lần sau thử nạp lại
      throw error;
    });
  }
  return modules;
}

const errorText = (error) => String((error && (error.stack || error.message)) || error).slice(0, 600);

async function run(request) {
  let server;
  let platform;
  try {
    [server, platform] = await load();
  } catch (error) {
    console.error('[api] nạp mã máy chủ thất bại:', error);
    return Response.json({ error: 'Máy chủ khởi động lỗi', detail: errorText(error) }, { status: 500 });
  }

  let env;
  try {
    env = platform.getEnv();
  } catch (error) {
    console.error('[api] cấu hình thiếu: ' + error.message);
    return Response.json({ error: 'Máy chủ chưa được cấu hình', detail: error.message }, { status: 503 });
  }

  try {
    return await server.handle(request, env);
  } catch (error) {
    console.error('[api] lỗi chưa xử lý:', error);
    // Chỉ trả mã lỗi (ENOTFOUND, 28P01…) — không lộ chuỗi kết nối hay chi tiết hệ thống.
    const code = String((error && (error.code || error.errno)) || 'UNKNOWN').slice(0, 40);
    const body = { error: 'Đã có lỗi xảy ra, vui lòng thử lại', code };
    // Lỗi của bộ chia kết nối Supabase (XX000: "max clients reached", "Tenant or user not found"…) không
    // chứa bí mật — trả kèm để chẩn đoán được ngay. Vẫn lọc mọi thứ trông như chuỗi kết nối.
    if (code === 'XX000' && error && error.message && !/postgres(ql)?:\/\//i.test(error.message)) body.detail = String(error.message).slice(0, 160);
    return Response.json(body, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
export const PUT = run;
export const PATCH = run;
export const DELETE = run;
export const HEAD = run;
export const OPTIONS = run;

export default { fetch: run };
