// Đọc bảng tính ngay trong trình duyệt, không thư viện ngoài:
//  - .csv (UTF-8, có/không BOM; dấu phân cách , ; hoặc tab — tự nhận)
//  - .xlsx (Excel 2007+): giải nén ZIP bằng DecompressionStream, đọc sheet đầu tiên + sharedStrings
//  - .xls dạng XML Spreadsheet 2003 (chính là file "Xuất Excel" của trang quản trị)
// File .xls nhị phân đời cũ (Excel 97–2003) không đọc được → báo người dùng lưu lại thành .xlsx/.csv.

export type SheetRows = string[][];

export async function readSheet(file: File): Promise<SheetRows> {
  const name = file.name.toLowerCase();
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf.length > 5 * 1024 * 1024) throw new Error('File quá lớn (tối đa 5MB)');
  // ZIP (xlsx) bắt đầu bằng "PK"
  if (buf[0] === 0x50 && buf[1] === 0x4b) return readXlsx(buf);
  // OLE2 (.xls nhị phân cũ)
  if (buf[0] === 0xd0 && buf[1] === 0xcf) {
    throw new Error('File .xls định dạng cũ chưa đọc được. Mở bằng Excel và "Lưu thành" .xlsx hoặc .csv rồi nhập lại.');
  }
  const text = new TextDecoder('utf-8').decode(buf).replace(/^﻿/, '');
  if (/^\s*<\?xml|<Workbook[\s>]/i.test(text.slice(0, 500))) return readSpreadsheetMl(text);
  if (name.endsWith('.xlsx')) throw new Error('File .xlsx bị hỏng hoặc không đúng định dạng');
  return readCsv(text);
}

// ---------------------------------------------------------------- CSV
export function readCsv(text: string): SheetRows {
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const counts = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length] as [string, number]);
  counts.sort((a, b) => b[1] - a[1]);
  const delim = counts[0][1] > 1 ? counts[0][0] : ',';
  const rows: SheetRows = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === '') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// ---------------------------------------------------------------- XML Spreadsheet 2003
function readSpreadsheetMl(text: string): SheetRows {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('File Excel XML bị lỗi định dạng');
  const table = doc.getElementsByTagNameNS('*', 'Table')[0];
  if (!table) return [];
  const rows: SheetRows = [];
  const rowEls = table.getElementsByTagNameNS('*', 'Row');
  for (let r = 0; r < rowEls.length; r += 1) {
    const out: string[] = [];
    const cells = rowEls[r].getElementsByTagNameNS('*', 'Cell');
    for (let c = 0; c < cells.length; c += 1) {
      const idx = cells[c].getAttribute('ss:Index') || cells[c].getAttributeNS('urn:schemas-microsoft-com:office:spreadsheet', 'Index');
      if (idx) while (out.length < Number(idx) - 1) out.push('');
      const data = cells[c].getElementsByTagNameNS('*', 'Data')[0];
      out.push(data ? data.textContent || '' : '');
    }
    rows.push(out);
  }
  return rows;
}

// ---------------------------------------------------------------- XLSX (ZIP)
async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const DS = (globalThis as any).DecompressionStream;
  if (!DS) throw new Error('Trình duyệt chưa hỗ trợ đọc .xlsx — hãy lưu file thành .csv');
  const stream = new Blob([data]).stream().pipeThrough(new DS('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzip(buf: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('File .xlsx bị hỏng (không đọc được cấu trúc ZIP)');
  const count = view.getUint16(eocd + 10, true);
  let ptr = view.getUint32(eocd + 16, true);
  const files = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n += 1) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localOff = view.getUint32(ptr + 42, true);
    const name = dec.decode(buf.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;
    if (!/^xl\/(sharedStrings\.xml|workbook\.xml|worksheets\/sheet\d+\.xml|_rels\/workbook\.xml\.rels)$/.test(name)) continue;
    const lNameLen = view.getUint16(localOff + 26, true);
    const lExtraLen = view.getUint16(localOff + 28, true);
    const start = localOff + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(start, start + compSize);
    files.set(name, method === 0 ? raw : await inflateRaw(raw));
  }
  return files;
}

function colIndex(ref: string): number {
  const letters = (ref.match(/^[A-Z]+/) || [''])[0];
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

async function readXlsx(buf: Uint8Array): Promise<SheetRows> {
  const files = await unzip(buf);
  const dec = new TextDecoder('utf-8');
  const parse = (name: string) => {
    const data = files.get(name);
    return data ? new DOMParser().parseFromString(dec.decode(data), 'application/xml') : null;
  };
  // Sheet đầu tiên theo workbook.xml (không mặc định sheet1 — thứ tự có thể khác).
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const wb = parse('xl/workbook.xml');
  const rels = parse('xl/_rels/workbook.xml.rels');
  const first = wb && wb.getElementsByTagNameNS('*', 'sheet')[0];
  if (first && rels) {
    const rid = first.getAttribute('r:id') || first.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const relEls = rels.getElementsByTagNameNS('*', 'Relationship');
    for (let i = 0; i < relEls.length; i += 1) {
      if (relEls[i].getAttribute('Id') === rid) {
        const target = String(relEls[i].getAttribute('Target') || '').replace(/^\/?xl\//, '').replace(/^\//, '');
        sheetPath = 'xl/' + target;
      }
    }
  }
  const sheet = parse(sheetPath);
  if (!sheet) throw new Error('Không tìm thấy trang tính trong file .xlsx');
  const shared: string[] = [];
  const ss = parse('xl/sharedStrings.xml');
  if (ss) {
    const items = ss.getElementsByTagNameNS('*', 'si');
    for (let i = 0; i < items.length; i += 1) {
      const ts = items[i].getElementsByTagNameNS('*', 't');
      let s = '';
      for (let k = 0; k < ts.length; k += 1) s += ts[k].textContent || '';
      shared.push(s);
    }
  }
  const rows: SheetRows = [];
  const rowEls = sheet.getElementsByTagNameNS('*', 'row');
  for (let r = 0; r < rowEls.length; r += 1) {
    const rowNum = Number(rowEls[r].getAttribute('r')) || rows.length + 1;
    while (rows.length < rowNum - 1) rows.push([]);
    const out: string[] = [];
    const cells = rowEls[r].getElementsByTagNameNS('*', 'c');
    for (let c = 0; c < cells.length; c += 1) {
      const cell = cells[c];
      const idx = colIndex(cell.getAttribute('r') || '');
      while (out.length < idx) out.push('');
      const type = cell.getAttribute('t');
      const v = cell.getElementsByTagNameNS('*', 'v')[0];
      let value = v ? v.textContent || '' : '';
      if (type === 's') value = shared[Number(value)] || '';
      else if (type === 'inlineStr') {
        const ts = cell.getElementsByTagNameNS('*', 't');
        value = '';
        for (let k = 0; k < ts.length; k += 1) value += ts[k].textContent || '';
      } else if (type === 'b') value = value === '1' ? 'TRUE' : 'FALSE';
      out.push(value);
    }
    rows.push(out);
  }
  return rows;
}
