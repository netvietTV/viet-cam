import { useStore } from '../hooks/use-store.ts';
import { getToasts, subscribeToasts } from '../features/toast/store.ts';

export function Toasts() {
  const toasts = useStore(subscribeToasts, getToasts);

  return (
    <div className="toast-wrap" id="toasts" aria-live="polite">
      {toasts.map((item) => (
        <div
          key={item.id}
          className={'toast ' + item.type}
          style={item.leaving ? { transition: 'opacity .25s', opacity: 0 } : undefined}
        >
          {item.message}
        </div>
      ))}
    </div>
  );
}
