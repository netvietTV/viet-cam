// Giấy chứng nhận bảo hiểm Bảo Minh dạng Word: điền mẫu gốc (public/files/mau-giay-chung-nhan-bao-minh.docx)
// ngay trên trình duyệt. Dùng chung cho trang giấy chứng nhận của khách và trang admin "Đăng ký bảo hiểm".

import { escapeXml, fillDocxTemplate, saveBlob } from './docx-fill.ts';
import { formatDate } from './format.ts';

const WORD_TEMPLATE = '/files/mau-giay-chung-nhan-bao-minh.docx';

/** Dữ liệu tối thiểu để điền mẫu — trùng dạng với GET .../certificate. */
export interface BmCertificateData {
  code: string;
  insured: { name: string; dob: string; birthYear?: number; idNumber: string; gender: string; relation: 'self' | 'relative' | string; relationText?: string; phone: string; email: string };
  startAt: number;
  endAt: number;
  issuedAt: number;
}

/** '1990-05-20' → '20/05/1990'; không có ngày sinh → năm sinh suy ra từ CCCD. */
export function bmDobText(c: BmCertificateData): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(c.insured.dob || '');
  if (m) return m[3] + '/' + m[2] + '/' + m[1];
  return c.insured.birthYear ? 'Năm ' + c.insured.birthYear : '—';
}

export function bmRelationText(relation: string): string {
  return relation === 'relative' ? 'Người thân của khách hàng mua gạo Việt Cam' : 'Khách hàng mua gạo Việt Cam';
}

/** Điền mẫu + thêm dòng "Số: <mã suất>" dưới tiêu đề, rồi tải về. */
export async function downloadBmWord(c: BmCertificateData): Promise<void> {
  const i = c.insured;
  const blob = await fillDocxTemplate(
    WORD_TEMPLATE,
    {
      'HoTenNĐBH': (i.name || '').toUpperCase(),
      'NgaySinhNĐBH': bmDobText(c),
      'SoCCCD/HochieuNĐBH': i.idNumber || '',
      'GioiTinhBMBH': i.gender || '',
      'MoiquanhevoiBMBH': i.relationText || bmRelationText(i.relation),
      'DienThoaiNĐBH': i.phone || '',
      'EmailNĐBH': i.email || '',
      'NgayBatDauThoiHanBH': c.startAt ? formatDate(c.startAt, true) : '',
      'NgayKetThucThoiHanBH': c.endAt ? formatDate(c.endAt, true) : '',
      'NgayCap': c.issuedAt ? formatDate(c.issuedAt) : '',
    },
    (xml) => {
      const title = 'SỨC KHỎE TOÀN DIỆN</w:t></w:r></w:p>';
      const at = xml.indexOf(title);
      if (at < 0) return xml;
      const no = '<w:p><w:pPr><w:jc w:val="center"/></w:pPr>'
        + '<w:r><w:rPr><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr><w:t xml:space="preserve">Số: </w:t></w:r>'
        + '<w:r><w:rPr><w:b/><w:bCs/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr><w:t>' + escapeXml(c.code) + '</w:t></w:r></w:p>';
      return xml.slice(0, at + title.length) + no + xml.slice(at + title.length);
    },
  );
  saveBlob(blob, 'Giay-chung-nhan-bao-hiem-' + c.code + '.docx');
}
