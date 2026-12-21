// Điền mẫu Word (.docx) ngay trên trình duyệt — dùng cho "Tải file Word" của giấy chứng nhận bảo hiểm.
//
// .docx là file ZIP. Không thêm thư viện: đọc ZIP bằng thư mục trung tâm (central directory), giải nén / nén lại
// bằng DecompressionStream / CompressionStream('deflate-raw') có sẵn trong trình duyệt. Chỉ các phần XML bị sửa
// mới nén lại; phần còn lại (ảnh, kiểu chữ…) chép nguyên byte đã nén.
//
// Trường trộn (MERGEFIELD) của Word: begin → instrText → separate → chữ hiển thị «Ten» → end. Hàm điền thay
// CẢ CỤM bằng một đoạn chữ thường (giữ định dạng của chữ hiển thị), nên mở bằng Word không còn là trường trộn
// và không bị "cập nhật trường" đổi về «Ten». Tra theo CHỮ HIỂN THỊ (không theo tên trường) vì mẫu gốc có trường
// mang tên chép nhầm (vd. «MoiquanhevoiBMBH» dùng trường GioiTinhNBH).

interface ZipEntry {
  name: string;
  nameBytes: Uint8Array;
  flags: number;
  method: number;
  time: number;
  date: number;
  crc: number;
  usize: number;
  data: Uint8Array; // dữ liệu đã nén (method 8) hoặc thô (method 0)
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function pipe(bytes: Uint8Array, stream: TransformStream<Uint8Array, Uint8Array>): Promise<Uint8Array> {
  const out = await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
  return new Uint8Array(out);
}

function readZip(buf: ArrayBuffer): ZipEntry[] {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('File mẫu không phải .docx hợp lệ');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('File mẫu .docx bị hỏng');
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const nameBytes = u8.slice(p + 46, p + 46 + nameLen);
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    entries.push({
      name: new TextDecoder().decode(nameBytes),
      nameBytes,
      flags,
      method,
      time: dv.getUint16(p + 12, true),
      date: dv.getUint16(p + 14, true),
      crc: dv.getUint32(p + 16, true),
      usize: dv.getUint32(p + 24, true),
      data: u8.subarray(start, start + csize),
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function writeZip(entries: ZipEntry[]): Blob {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const flags = e.flags & 0x0800; // giữ cờ UTF-8, bỏ "data descriptor" (đã ghi đủ crc/size ở header)
    const head = new Uint8Array(30 + e.nameBytes.length);
    const h = new DataView(head.buffer);
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, flags, true);
    h.setUint16(8, e.method, true);
    h.setUint16(10, e.time, true);
    h.setUint16(12, e.date, true);
    h.setUint32(14, e.crc, true);
    h.setUint32(18, e.data.length, true);
    h.setUint32(22, e.usize, true);
    h.setUint16(26, e.nameBytes.length, true);
    head.set(e.nameBytes, 30);

    const cd = new Uint8Array(46 + e.nameBytes.length);
    const c = new DataView(cd.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, flags, true);
    c.setUint16(10, e.method, true);
    c.setUint16(12, e.time, true);
    c.setUint16(14, e.date, true);
    c.setUint32(16, e.crc, true);
    c.setUint32(20, e.data.length, true);
    c.setUint32(24, e.usize, true);
    c.setUint16(28, e.nameBytes.length, true);
    c.setUint32(42, offset, true);
    cd.set(e.nameBytes, 46);

    parts.push(head, e.data);
    central.push(cd);
    offset += head.length + e.data.length;
  }
  const cdSize = central.reduce((n, x) => n + x.length, 0);
  const end = new Uint8Array(22);
  const d = new DataView(end.buffer);
  d.setUint32(0, 0x06054b50, true);
  d.setUint16(8, entries.length, true);
  d.setUint16(10, entries.length, true);
  d.setUint32(12, cdSize, true);
  d.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end] as BlobPart[], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

async function entryText(e: ZipEntry): Promise<string> {
  const raw = e.method === 0 ? e.data : await pipe(e.data, new DecompressionStream('deflate-raw' as CompressionFormat));
  return new TextDecoder().decode(raw);
}

async function setEntryText(e: ZipEntry, text: string): Promise<void> {
  const raw = new TextEncoder().encode(text);
  e.crc = crc32(raw);
  e.usize = raw.length;
  try {
    e.data = await pipe(raw, new CompressionStream('deflate-raw' as CompressionFormat));
    e.method = 8;
  } catch (_) {
    e.data = raw; // trình duyệt không nén được → lưu không nén, Word vẫn mở bình thường
    e.method = 0;
  }
}

export function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
}

const RUN_OPEN = '<w:r(?:\\s[^>]*)?>';
const NOT_RUN_END = '(?:(?!</w:r>)[\\s\\S])*?';
const FIELD_RE = new RegExp(
  RUN_OPEN + NOT_RUN_END + '<w:fldChar w:fldCharType="begin"/></w:r>' +
  '([\\s\\S]*?)' +
  RUN_OPEN + NOT_RUN_END + '<w:fldChar w:fldCharType="separate"/></w:r>' +
  '([\\s\\S]*?)' +
  RUN_OPEN + NOT_RUN_END + '<w:fldChar w:fldCharType="end"/></w:r>',
  'g',
);

/** Thay các trường trộn có chữ hiển thị «Ten» bằng values[Ten]. Trả về XML mới và danh sách «Ten» chưa có giá trị. */
export function fillMergeFields(xml: string, values: Record<string, string>): { xml: string; missing: string[] } {
  const missing: string[] = [];
  const out = xml.replace(FIELD_RE, (match, instr: string, result: string) => {
    if (!/MERGEFIELD/.test(instr)) return match;
    const shown = (result.match(/<w:t(?:\s[^>]*)?>[^<]*<\/w:t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join('');
    const key = shown.replace(/[«»]/g, '').trim();
    if (!(key in values)) {
      missing.push(key);
      return match;
    }
    const rPr = (/<w:rPr>[\s\S]*?<\/w:rPr>/.exec(result) || [''])[0];
    return '<w:r>' + rPr + '<w:t xml:space="preserve">' + escapeXml(values[key]) + '</w:t></w:r>';
  });
  return { xml: out, missing };
}

/**
 * Tải mẫu .docx từ `templateUrl`, điền trường trộn ở thân văn bản (và đầu/chân trang nếu có), rồi cho
 * `edit` chỉnh thêm XML thân văn bản (vd. chèn số giấy chứng nhận). Trả về Blob .docx.
 */
export async function fillDocxTemplate(
  templateUrl: string,
  values: Record<string, string>,
  edit?: (documentXml: string) => string,
): Promise<Blob> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Trình duyệt chưa hỗ trợ tạo file Word. Vui lòng cập nhật trình duyệt hoặc dùng "In / Lưu PDF".');
  }
  const res = await fetch(templateUrl, { cache: 'no-cache' });
  if (!res.ok) throw new Error('Không tải được mẫu giấy chứng nhận (' + res.status + ')');
  const entries = readZip(await res.arrayBuffer());
  for (const e of entries) {
    if (!/^word\/(document|header\d*|footer\d*)\.xml$/.test(e.name)) continue;
    const xml = await entryText(e);
    if (!xml.includes('MERGEFIELD') && e.name !== 'word/document.xml') continue;
    let next = fillMergeFields(xml, values).xml;
    if (e.name === 'word/document.xml' && edit) next = edit(next);
    if (next !== xml) await setEntryText(e, next);
  }
  return writeZip(entries);
}

/** Cho trình duyệt tải Blob về với tên file. */
export function saveBlob(blob: Blob, filename: string): void {
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 4000);
}
