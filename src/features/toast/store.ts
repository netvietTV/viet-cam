// Toast store — replaces the old DOM-appended toasts so the toast list survives re-renders.

export type ToastType = '' | 'ok' | 'err';

export interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
  leaving: boolean;
}

const VISIBLE_MS = 2600;
const FADE_MS = 260;
const listeners = new Set<() => void>();

let toasts: ToastItem[] = [];
let sequence = 0;

function emit(): void {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch (_) {
      /* ignore listener errors */
    }
  });
}

export function subscribeToasts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getToasts = (): ToastItem[] => toasts;

export function toast(message: string, type: ToastType = ''): void {
  const id = ++sequence;
  toasts = [...toasts, { id, message, type, leaving: false }];
  emit();

  setTimeout(() => {
    toasts = toasts.map((item) => (item.id === id ? { ...item, leaving: true } : item));
    emit();
  }, VISIBLE_MS);

  setTimeout(() => {
    toasts = toasts.filter((item) => item.id !== id);
    emit();
  }, VISIBLE_MS + FADE_MS);
}
