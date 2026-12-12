// Trình soạn thảo nội dung bài viết (WYSIWYG) — contentEditable + thanh công cụ.
//
// Hỗ trợ: đoạn văn, H2, H3, đậm, nghiêng, gạch chân, danh sách, trích dẫn, liên kết, chèn ảnh (tải
// lên kho ảnh), đường kẻ, xoá định dạng, hoàn tác / làm lại, chế độ xem/sửa mã HTML.
// Dán nội dung từ Word / trang web: tự lọc chỉ giữ cấu trúc (không mang theo font, màu, class…).
// Server vẫn làm sạch lại toàn bộ khi lưu (server/lib/html.js) — đây chỉ là lớp tiện lợi.

import { Icon } from '../../components/icon.tsx';
import { errorMessage } from '../../lib/api.ts';
import { uploadImage } from '../../services/admin.ts';
import { toast } from '../toast/store.ts';
import { promptDialog } from './ui.tsx';

const KEEP = new Set([
  'P', 'BR', 'HR', 'H2', 'H3', 'H4', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'A', 'UL', 'OL', 'LI', 'BLOCKQUOTE',
  'FIGURE', 'FIGCAPTION', 'IMG', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'CODE', 'PRE', 'SUB', 'SUP',
]);
const RENAME: Record<string, string> = { H1: 'H2', H5: 'H4', H6: 'H4', DIV: 'P' };
const DROP = new Set(['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'IFRAME', 'OBJECT', 'SVG', 'NOSCRIPT', 'TEMPLATE', 'FORM', 'BUTTON', 'INPUT']);
const ATTRS: Record<string, string[]> = { A: ['href', 'title', 'target'], IMG: ['src', 'alt', 'width', 'height'], TH: ['colspan', 'rowspan'], TD: ['colspan', 'rowspan'] };

/** Lọc HTML dán vào: giữ cấu trúc, bỏ style/class/font… (dùng DOMParser, không chạy script). */
export function cleanPastedHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const walk = (node: Node, out: Node) => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === 3) {
        out.appendChild(document.createTextNode(child.textContent || ''));
        return;
      }
      if (child.nodeType !== 1) return;
      const element = child as HTMLElement;
      const tag = RENAME[element.tagName] || element.tagName;
      if (DROP.has(tag)) return;
      if (!KEEP.has(tag)) {
        walk(element, out); // bỏ thẻ (span, font…), giữ chữ
        return;
      }
      const copy = document.createElement(tag);
      (ATTRS[tag] || []).forEach((name) => {
        const value = element.getAttribute(name);
        if (value === null) return;
        if ((name === 'href' || name === 'src') && !/^(https?:|mailto:|tel:|\/|#)/i.test(value.trim())) return;
        copy.setAttribute(name, value);
      });
      if (tag === 'IMG' && !copy.getAttribute('src')) return;
      if (tag === 'A' && !copy.getAttribute('href')) {
        walk(element, out); // link không hợp lệ → giữ chữ
        return;
      }
      walk(element, copy);
      out.appendChild(copy);
    });
  };
  const container = document.createElement('div');
  walk(doc.body, container);
  return container.innerHTML.replace(/<p>(\s|&nbsp;|<br>)*<\/p>/g, '');
}

function exec(command: string, value?: string) {
  document.execCommand(command, false, value);
}

interface ToolButton {
  icon: string;
  label: string;
  run: () => void;
  state?: string; // queryCommandState / formatBlock để tô sáng nút đang bật
}

export function RichEditor({
  value,
  onChange,
  placeholder = 'Bắt đầu viết nội dung…',
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const savedRange = React.useRef<Range | null>(null);
  const [source, setSource] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [, force] = React.useState(0);
  const fileRef = React.useRef<HTMLInputElement | null>(null);

  // Nạp nội dung ban đầu / khi giá trị ngoài đổi (vd mở bài khác) — không ghi đè lúc đang gõ.
  React.useEffect(() => {
    const element = ref.current;
    // Luôn lọc trước khi đưa vào khung soạn thảo (mã HTML gõ tay có thể chứa onerror=…)
    if (element && !source && element.innerHTML !== value) element.innerHTML = cleanPastedHtml(value || '');
  }, [value, source]);

  React.useEffect(() => {
    // Enter tạo <p> thay vì <div>
    try {
      document.execCommand('defaultParagraphSeparator', false, 'p');
    } catch (_) { /* trình duyệt cũ */ }
  }, []);

  const emit = () => {
    if (ref.current) onChange(ref.current.innerHTML);
  };

  const saveSelection = () => {
    const selection = window.getSelection();
    if (selection && selection.rangeCount && ref.current && ref.current.contains(selection.anchorNode)) {
      savedRange.current = selection.getRangeAt(0).cloneRange();
    }
  };
  const restoreSelection = () => {
    const element = ref.current;
    if (!element) return;
    element.focus();
    const selection = window.getSelection();
    if (savedRange.current && selection) {
      selection.removeAllRanges();
      selection.addRange(savedRange.current);
    }
  };

  const run = (fn: () => void) => {
    restoreSelection();
    fn();
    emit();
    force((n) => n + 1);
  };

  const block = (tag: string) => () => {
    const current = String(document.queryCommandValue('formatBlock') || '').toLowerCase();
    exec('formatBlock', current === tag ? '<p>' : '<' + tag + '>');
  };

  const addLink = async () => {
    saveSelection();
    const selection = window.getSelection();
    const hasText = !!(selection && String(selection).trim());
    const url = await promptDialog({
      title: 'Chèn liên kết',
      message: hasText ? 'Liên kết cho đoạn chữ đang chọn.' : 'Chọn một đoạn chữ trước để gắn liên kết; nếu không, địa chỉ sẽ được chèn làm chữ.',
      label: 'Địa chỉ (link nội bộ bắt đầu bằng / , vd /san-pham/... — hoặc https://...)',
      placeholder: '/tin-tuc/... hoặc https://...',
      required: true,
      confirmLabel: 'Chèn liên kết',
    });
    if (!url) return;
    if (!/^(https?:\/\/|\/(?!\/)|mailto:|tel:|#)/i.test(url)) {
      toast('Địa chỉ phải bắt đầu bằng / (link nội bộ) hoặc https://', 'err');
      return;
    }
    run(() => {
      if (hasText) exec('createLink', url);
      else exec('insertHTML', '<a href="' + url.replace(/"/g, '&quot;') + '">' + url.replace(/</g, '&lt;') + '</a>');
      // Link ra ngoài mở tab mới
      if (/^https?:\/\//i.test(url) && ref.current) {
        ref.current.querySelectorAll('a[href="' + CSS.escape(url) + '"]').forEach((a) => a.setAttribute('target', '_blank'));
      }
    });
  };

  const pickImage = () => {
    saveSelection();
    if (fileRef.current) fileRef.current.click();
  };

  const onFile = async (event: any) => {
    const file: File | undefined = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
      toast('Chỉ nhận ảnh JPG, PNG, WEBP hoặc GIF', 'err');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast('Ảnh tối đa 5MB — hãy nén ảnh trước khi tải lên', 'err');
      return;
    }
    setUploading(true);
    try {
      const result = await uploadImage(file);
      const alt = await promptDialog({
        title: 'Mô tả ảnh (alt)',
        message: 'Mô tả ngắn nội dung ảnh — giúp Google hiểu ảnh và hỗ trợ người khiếm thị.',
        label: 'Mô tả ảnh',
        placeholder: 'VD: Hạt gạo ST25 dài, trắng trong',
        initial: file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' '),
        maxLength: 150,
        confirmLabel: 'Chèn ảnh',
      });
      const safeAlt = String(alt || '').replace(/"/g, '&quot;').replace(/</g, '&lt;');
      run(() =>
        exec('insertHTML', '<figure><img src="' + result.url + '" alt="' + safeAlt + '"><figcaption>' + (safeAlt || '') + '</figcaption></figure><p><br></p>'),
      );
    } catch (uploadError) {
      toast(errorMessage(uploadError), 'err');
    } finally {
      setUploading(false);
    }
  };

  const onPaste = (event: any) => {
    const html = event.clipboardData && event.clipboardData.getData('text/html');
    if (!html) return; // dán chữ thường: để trình duyệt tự xử lý
    event.preventDefault();
    exec('insertHTML', cleanPastedHtml(html));
    emit();
  };

  const formatBlock = String((typeof document !== 'undefined' && document.queryCommandValue && document.queryCommandValue('formatBlock')) || '').toLowerCase();
  const active = (state?: string) => {
    if (!state) return false;
    if (state.startsWith('block:')) return formatBlock === state.slice(6);
    try {
      return document.queryCommandState(state);
    } catch (_) {
      return false;
    }
  };

  const groups: ToolButton[][] = [
    [
      { icon: 'pilcrow', label: 'Đoạn văn', run: () => exec('formatBlock', '<p>'), state: 'block:p' },
      { icon: 'heading-2', label: 'Tiêu đề mục (H2)', run: block('h2'), state: 'block:h2' },
      { icon: 'heading-3', label: 'Tiêu đề con (H3)', run: block('h3'), state: 'block:h3' },
    ],
    [
      { icon: 'bold', label: 'In đậm (Ctrl+B)', run: () => exec('bold'), state: 'bold' },
      { icon: 'italic', label: 'In nghiêng (Ctrl+I)', run: () => exec('italic'), state: 'italic' },
      { icon: 'underline', label: 'Gạch chân (Ctrl+U)', run: () => exec('underline'), state: 'underline' },
    ],
    [
      { icon: 'list', label: 'Danh sách chấm', run: () => exec('insertUnorderedList'), state: 'insertUnorderedList' },
      { icon: 'list-ordered', label: 'Danh sách số', run: () => exec('insertOrderedList'), state: 'insertOrderedList' },
      { icon: 'quote', label: 'Trích dẫn', run: block('blockquote'), state: 'block:blockquote' },
      { icon: 'minus', label: 'Đường kẻ ngang', run: () => exec('insertHorizontalRule') },
    ],
    [
      { icon: 'remove-formatting', label: 'Xoá định dạng', run: () => { exec('removeFormat'); exec('formatBlock', '<p>'); } },
      { icon: 'undo-2', label: 'Hoàn tác (Ctrl+Z)', run: () => exec('undo') },
      { icon: 'redo-2', label: 'Làm lại (Ctrl+Y)', run: () => exec('redo') },
    ],
  ];

  const words = (value || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').split(/\s+/).filter(Boolean).length;

  return (
    <div className={'rte' + (source ? ' rte-source' : '')}>
      <div className="rte-toolbar" role="toolbar" aria-label="Định dạng nội dung" onMouseDown={(event: any) => {
        // Giữ vùng chọn trong khung soạn thảo khi bấm nút
        if (event.target.closest('button')) event.preventDefault();
      }}>
        {groups.map((group, index) => (
          <div className="rte-group" key={index}>
            {group.map((tool) => (
              <button
                key={tool.label}
                type="button"
                className={active(tool.state) ? 'on' : ''}
                title={tool.label}
                aria-label={tool.label}
                disabled={source}
                onClick={() => run(tool.run)}
              >
                <Icon name={tool.icon} size={16} />
              </button>
            ))}
          </div>
        ))}
        <div className="rte-group">
          <button type="button" title="Chèn liên kết" aria-label="Chèn liên kết" disabled={source} onClick={addLink}>
            <Icon name="link" size={16} />
          </button>
          <button type="button" title="Chèn ảnh" aria-label="Chèn ảnh" disabled={source || uploading} onClick={pickImage}>
            <Icon name={uploading ? 'loader' : 'image-plus'} size={16} className={uploading ? 'spin' : undefined} />
          </button>
        </div>
        <div className="rte-group rte-right">
          <button
            type="button"
            className={source ? 'on' : ''}
            title={source ? 'Quay lại soạn thảo' : 'Xem / sửa mã HTML'}
            aria-label="Chế độ mã HTML"
            onClick={() => {
              if (!source) emit();
              setSource(!source);
            }}
          >
            <Icon name="code-xml" size={16} />
          </button>
        </div>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={onFile} />
      </div>
      {source ? (
        <textarea
          className="rte-code"
          value={value}
          spellCheck={false}
          onChange={(event: any) => onChange(event.target.value)}
          aria-label="Mã HTML của bài viết"
        />
      ) : (
        <div
          ref={ref}
          className="rte-area article-body"
          contentEditable
          suppressContentEditableWarning
          data-placeholder={placeholder}
          role="textbox"
          aria-multiline="true"
          aria-label="Nội dung bài viết"
          onInput={emit}
          onBlur={() => {
            saveSelection();
            emit();
          }}
          onKeyUp={() => {
            saveSelection();
            force((n) => n + 1);
          }}
          onMouseUp={() => {
            saveSelection();
            force((n) => n + 1);
          }}
          onPaste={onPaste}
        />
      )}
      <div className="rte-foot">
        <span>{words.toLocaleString('vi-VN')} từ · khoảng {Math.max(1, Math.round(words / 220))} phút đọc</span>
        <span>Dùng H2 cho các mục chính, H3 cho mục con — giúp Google hiểu cấu trúc bài.</span>
      </div>
    </div>
  );
}
