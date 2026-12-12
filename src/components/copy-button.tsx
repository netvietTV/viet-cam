import { toast } from '../features/toast/store.ts';

export interface CopyButtonProps {
  text: string;
  className?: string;
  children?: any;
  ariaLabel?: string;
}

/** Copies text to the clipboard and reports the result with the same toasts as before. */
export function CopyButton({ text, className, children, ariaLabel }: CopyButtonProps) {
  const copy = async (event: any) => {
    event.preventDefault();
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      toast('Đã sao chép', 'ok');
    } catch (_) {
      toast('Không sao chép được — vui lòng copy thủ công', 'err');
    }
  };

  return (
    <button type="button" className={className} onClick={copy} aria-label={ariaLabel}>
      {children}
    </button>
  );
}
