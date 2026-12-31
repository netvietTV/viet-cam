// Xuất dữ liệu từ dashboard — Excel (.xls đọc được bằng Excel/Numbers/Sheets) và PDF (in).
//
// Excel: SpreadsheetML 2003 — một file XML, không cần thư viện nén, giữ nguyên tiếng Việt có dấu.
// PDF: dựng bản in trong iframe ẩn rồi gọi hộp thoại in của trình duyệt ("Lưu thành PDF").
//       Chọn cách này vì font PDF mặc định không có dấu tiếng Việt — in qua trình duyệt thì
//       dấu hiển thị đúng trên mọi máy.

export interface ExportColumn {
  key: string;
  label: string;
  /** 'number' để Excel hiểu ô là số (mặc định là text). */
  type?: 'text' | 'number';
}

export type ExportRow = Record<string, string | number | null | undefined>;

export function esc(value: unknown): string {
  return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, (character) => {
    const map: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return map[character];
  });
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** CSV (UTF-8 có BOM để Excel đọc đúng tiếng Việt), phân tách bằng dấu phẩy. */
export function downloadCsv(filename: string, columns: ExportColumn[], rows: ExportRow[]): void {
  const cell = (value: unknown): string => {
    const text = String(value === null || value === undefined ? '' : value);
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };
  const lines = [columns.map((column) => cell(column.label)).join(',')];
  rows.forEach((row) => lines.push(columns.map((column) => cell(row[column.key])).join(',')));
  download(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), filename + '.csv');
}

function cellXml(column: ExportColumn, row: ExportRow): string {
  const raw = row[column.key];
  const value = raw === null || raw === undefined ? '' : raw;
  if (column.type === 'number' && value !== '' && Number.isFinite(Number(value))) {
    return '<Cell><Data ss:Type="Number">' + Number(value) + '</Data></Cell>';
  }
  return '<Cell><Data ss:Type="String">' + esc(value) + '</Data></Cell>';
}

export function downloadExcel(
  filename: string,
  title: string,
  columns: ExportColumn[],
  rows: ExportRow[],
): void {
  const header = columns.map((column) => '<Cell ss:StyleID="head"><Data ss:Type="String">' + esc(column.label) + '</Data></Cell>').join('');
  const body = rows
    .map((row) => '<Row>' + columns.map((column) => cellXml(column, row)).join('') + '</Row>')
    .join('');

  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n' +
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"' +
    ' xmlns:o="urn:schemas-microsoft-com:office:office"' +
    ' xmlns:x="urn:schemas-microsoft-com:office:excel"' +
    ' xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
    '<Styles>' +
    '<Style ss:ID="title"><Font ss:Bold="1" ss:Size="14"/></Style>' +
    '<Style ss:ID="head"><Font ss:Bold="1"/><Interior ss:Color="#F1F3F6" ss:Pattern="Solid"/></Style>' +
    '</Styles>' +
    '<Worksheet ss:Name="' + esc(title.slice(0, 28) || 'Du lieu') + '">' +
    '<Table>' +
    '<Row><Cell ss:StyleID="title"><Data ss:Type="String">' + esc(title) + '</Data></Cell></Row>' +
    '<Row><Cell><Data ss:Type="String">Xuất lúc: ' + esc(new Date().toLocaleString('vi-VN')) + '</Data></Cell></Row>' +
    '<Row></Row>' +
    '<Row>' + header + '</Row>' +
    body +
    '</Table>' +
    '</Worksheet>' +
    '</Workbook>';

  download(new Blob(['\ufeff' + xml], { type: 'application/vnd.ms-excel;charset=utf-8' }), filename + '.xls');
}

export interface PrintOptions {
  title: string;
  subtitle?: string;
  columns: ExportColumn[];
  rows: ExportRow[];
  summary?: [string, string][];
}

/** Mở hộp thoại in của trình duyệt với bảng báo cáo đã định dạng (chọn "Lưu thành PDF"). */
export function printReport(options: PrintOptions): void {
  const { title, subtitle, columns, rows, summary } = options;

  const summaryHtml = summary && summary.length
    ? '<table class="sum">' + summary.map(([key, value]) => '<tr><th>' + esc(key) + '</th><td>' + esc(value) + '</td></tr>').join('') + '</table>'
    : '';

  const head = columns.map((column) => '<th>' + esc(column.label) + '</th>').join('');
  const body = rows
    .map((row) => '<tr>' + columns.map((column) => '<td>' + esc(row[column.key]) + '</td>').join('') + '</tr>')
    .join('');

  const html =
    '<!doctype html><html lang="vi"><head><meta charset="utf-8" /><title>' + esc(title) + '</title><style>' +
    'body{font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#1d2129;margin:24px;font-size:12px}' +
    'h1{font-size:17px;margin:0 0 2px;color:#e2231a}' +
    '.sub{font-size:11px;color:#6b7280;margin-bottom:14px}' +
    'table{width:100%;border-collapse:collapse;font-size:11px}' +
    'th{background:#f1f3f6;text-align:left;padding:6px 7px;border:1px solid #dfe3e8;font-size:10.5px;text-transform:uppercase;letter-spacing:.03em}' +
    'td{padding:5px 7px;border:1px solid #e6e8ec}' +
    'tr:nth-child(even) td{background:#fafbfc}' +
    '.sum{margin:0 0 14px;width:auto;min-width:320px}' +
    '.sum th{background:#fff;border:0;text-align:left;color:#6b7280;font-weight:500;padding:3px 12px 3px 0}' +
    '.sum td{border:0;font-weight:700;padding:3px 0}' +
    '.foot{margin-top:14px;font-size:10px;color:#6b7280}' +
    '@page{size:A4;margin:12mm}' +
    '</style></head><body>' +
    '<h1>' + esc(title) + '</h1>' +
    '<div class="sub">' + esc(subtitle || '') + ' · In lúc ' + esc(new Date().toLocaleString('vi-VN')) + '</div>' +
    summaryHtml +
    '<table><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>' +
    '<div class="foot">Việt Cam — báo cáo quản trị (' + rows.length + ' dòng)</div>' +
    '</body></html>';

  printHtml(html);
}

/** In một trang HTML hoàn chỉnh qua khung ẩn (hộp thoại in của trình duyệt → "Lưu thành PDF"). */
export function printHtml(html: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);

  const doc = frame.contentWindow && frame.contentWindow.document;
  if (!doc) {
    frame.remove();
    window.print();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } catch (_) {
      window.print();
    }
    setTimeout(() => frame.remove(), 1500);
  }, 220);
}
