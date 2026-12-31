// Bộ hồ sơ trình ngân hàng: danh mục (in / lưu PDF, Word) + tệp đính kèm, đóng gói ZIP ngay trên trình duyệt.
// Dữ liệu lấy từ ảnh chụp lúc tạo bộ hồ sơ nên xuất lại vẫn đúng nội dung đã trình.

import { BRAND } from './brand.ts';
import { printHtml } from './export.ts';
import { loadVendorScript } from './vendor-script.ts';
import { DOC_LABELS, recordLines } from '../features/admin/asset-labels.ts';
import { loadAssetFile, type AssetFile, type AssetFolder, type Dossier } from '../services/assets.ts';

type Block = { h: 1 | 2 | 3; text: string } | { p: string; center?: boolean; small?: boolean } | { rows: string[][]; head?: boolean; widths: number[] };

const esc = (s: unknown) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cleanName = (s: string) => s.replace(/[\u0000-\u001f\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 90) || 'tai-lieu';
const day = (unix: number) => new Date(unix * 1000).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** Đường dẫn của từng tệp trong ZIP: "1. Hồ sơ đất đai…/01 - Hợp đồng - ten.pdf". */
function filePaths(dossier: Dossier, folders: AssetFolder[]): Map<string, string> {
  const out = new Map<string, string>();
  folders.forEach((folder, i) => {
    dossier.content.files.filter((f) => f.folder === folder.key).forEach((f, n) => {
      const ext = ({ 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png' } as Record<string, string>)[f.contentType] || '';
      const base = cleanName(f.name.replace(/\.(pdf|jpe?g|png)$/i, ''));
      out.set(f.id, `${i + 1}. ${cleanName(folder.name)}/${String(n + 1).padStart(2, '0')} - ${cleanName(DOC_LABELS[f.docType] || 'Khác')} - ${base}${ext}`);
    });
  });
  return out;
}

function build(dossier: Dossier, folders: AssetFolder[]): Block[] {
  const { records, files, purpose } = dossier.content;
  const paths = filePaths(dossier, folders);
  const blocks: Block[] = [
    { h: 1, text: 'BỘ HỒ SƠ TÀI SẢN & ĐẦU TƯ' },
    { p: 'Kính gửi: ' + dossier.bank, center: true },
    { p: 'Mã bộ hồ sơ: ' + dossier.code + ' · Ngày lập: ' + day(dossier.createdAt), center: true, small: true },
    { rows: [['Doanh nghiệp', BRAND.companyName], ['Mã số thuế', BRAND.taxId], ['Địa chỉ', BRAND.companyAddress || BRAND.address], ['Điện thoại', BRAND.hotline], ['Email', BRAND.email], ...(purpose ? [['Mục đích', purpose]] : [])], widths: [28, 72] },
  ];
  folders.forEach((folder, i) => {
    const mine = records.filter((r) => r.folder === folder.key);
    const docs = files.filter((f) => f.folder === folder.key);
    if (!mine.length && !docs.length) return;
    blocks.push({ h: 2, text: `${i + 1}. ${folder.name}` });
    mine.forEach((r, n) => {
      blocks.push({ h: 3, text: `${i + 1}.${n + 1}. ${r.title}` });
      blocks.push({ rows: recordLines(r, folder.kind), widths: [32, 68] });
    });
    if (docs.length) {
      blocks.push({ h: 3, text: 'Tài liệu đính kèm' });
      blocks.push({
        head: true, widths: [7, 27, 66],
        rows: [['STT', 'Loại tài liệu', 'Tên tệp trong bộ hồ sơ'], ...docs.map((f, n) => [String(n + 1), DOC_LABELS[f.docType] || 'Khác', (paths.get(f.id) || '').split('/').pop() || f.name])],
      });
    }
  });
  blocks.push({ p: 'Số liệu trong bộ hồ sơ do doanh nghiệp tự kê khai tại ngày lập.', small: true });
  blocks.push({ p: 'ĐẠI DIỆN DOANH NGHIỆP', center: true });
  blocks.push({ p: '(Ký, ghi rõ họ tên, đóng dấu)', center: true, small: true });
  return blocks;
}

function toHtml(blocks: Block[], title: string): string {
  const body = blocks.map((b) => {
    if ('h' in b) return `<h${b.h}>${esc(b.text)}</h${b.h}>`;
    if ('p' in b) return `<p class="${b.center ? 'c ' : ''}${b.small ? 's' : ''}">${esc(b.p)}</p>`;
    return '<table>' + b.rows.map((row, i) => {
      const tag = b.head && i === 0 ? 'th' : 'td';
      return '<tr>' + row.map((cell, c) => `<${tag} style="width:${b.widths[c]}%"${!b.head && c === 0 ? ' class="k"' : ''}>${esc(cell)}</${tag}>`).join('') + '</tr>';
    }).join('') + '</table>';
  }).join('');
  return '<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>'
    + 'body{font-family:"Times New Roman",serif;color:#111;font-size:13px;line-height:1.45;margin:0}h1{font-size:21px;text-align:center;margin:0 0 8px}'
    + 'h2{font-size:16px;margin:20px 0 6px;border-bottom:1px solid #111;padding-bottom:3px}h3{font-size:14px;margin:12px 0 5px}h2,h3{break-after:avoid}'
    + 'p{margin:4px 0}.c{text-align:center}.s{font-size:12px;font-style:italic}table{width:100%;border-collapse:collapse;margin:6px 0}'
    + 'td,th{border:1px solid #888;padding:5px 7px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th,.k{background:#f2f2f2;font-weight:bold}tr{break-inside:avoid}'
    + '@page{size:A4;margin:18mm 16mm 18mm 20mm}</style></head><body>' + body + '</body></html>';
}

/** Word tối giản (OOXML) từ cùng nội dung với bản in. */
function documentXml(blocks: Block[]): string {
  const run = (text: string, size: number, bold: boolean, italic = false) =>
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>${bold ? '<w:b/>' : ''}${italic ? '<w:i/>' : ''}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
  const para = (inner: string, center = false, before = 60, keep = false) =>
    `<w:p><w:pPr>${keep ? '<w:keepNext/>' : ''}<w:spacing w:before="${before}" w:after="60"/>${center ? '<w:jc w:val="center"/>' : ''}</w:pPr>${inner}</w:p>`;
  const WIDTH = 9600;
  const body = blocks.map((b) => {
    if ('h' in b) return para(run(b.text, b.h === 1 ? 34 : b.h === 2 ? 28 : 26, true), b.h === 1, b.h === 2 ? 300 : 140, true);
    if ('p' in b) return para(run(b.p, b.small ? 22 : 26, false, b.small), b.center);
    const cols = b.widths.map((w) => Math.round((WIDTH * w) / 100));
    const border = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="888888"/>`).join('');
    return `<w:tbl><w:tblPr><w:tblW w:w="${WIDTH}" w:type="dxa"/><w:tblBorders>${border}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${cols.map((c) => `<w:gridCol w:w="${c}"/>`).join('')}</w:tblGrid>`
      + b.rows.map((row, i) => '<w:tr><w:trPr><w:cantSplit/></w:trPr>' + row.map((cell, c) => {
        const strong = (b.head && i === 0) || (!b.head && c === 0);
        return `<w:tc><w:tcPr><w:tcW w:w="${cols[c]}" w:type="dxa"/>${strong ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>' : ''}</w:tcPr>${para(run(cell, 24, strong), false, 40)}</w:tc>`;
      }).join('') + '</w:tr>').join('') + '</w:tbl>' + para('', false, 0);
  }).join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body
    + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1000" w:bottom="1134" w:left="1300" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>';
}

async function toDocx(JSZip: any, blocks: Block[]): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', documentXml(blocks));
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export function printDossier(dossier: Dossier, folders: AssetFolder[]): void {
  printHtml(toHtml(build(dossier, folders), 'Bộ hồ sơ ' + dossier.code));
}

/** Tải ZIP: danh mục Word + mọi tệp còn trong kho. Trả về tên các tệp đã bị gỡ sau khi lập bộ hồ sơ. */
export async function downloadDossierZip(dossier: Dossier, folders: AssetFolder[], available: AssetFile[], onProgress: (text: string) => void): Promise<string[]> {
  await loadVendorScript('/vendor/jszip/jszip.min.js');
  const JSZip = (window as any).JSZip;
  const zip = new JSZip();
  const paths = filePaths(dossier, folders);
  const missing: string[] = [];
  const files = dossier.content.files;
  zip.file('00 - Danh mục hồ sơ.docx', await toDocx(JSZip, build(dossier, folders)));
  for (let i = 0; i < files.length; i += 1) {
    onProgress(`Đang lấy tệp ${i + 1}/${files.length}…`);
    if (!available.some((f) => f.id === files[i].id)) missing.push(files[i].name);
    else zip.file(paths.get(files[i].id), await loadAssetFile(files[i]));
  }
  onProgress('Đang đóng gói…');
  const blob: Blob = await zip.generateAsync({ type: 'blob' }); // PDF / ảnh đã nén sẵn → không nén lại
  saveBlob(blob, `Ho so ${cleanName(dossier.bank)} - ${dossier.code}.zip`);
  return missing;
}

export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
