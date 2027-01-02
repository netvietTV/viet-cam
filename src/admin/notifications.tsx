// Chuông thông báo trên thanh trên cùng của Admin.
//
// Server (Vercel serverless) không giữ kết nối lâu, nên trình duyệt hỏi thông báo mới mỗi POLL_MS khi tab đang mở;
// tab ẩn thì hỏi thưa hơn, quay lại tab thì hỏi ngay. Có thông báo mới: hiện toast, phát tiếng "ting" (nếu bật),
// hiện thông báo của hệ điều hành khi tab đang ẩn (nếu nhân viên cho phép), và số chưa đọc trên tiêu đề tab.
// Danh sách đã được server lọc theo phân hệ nhân viên được xem.

import { Icon } from '../components/icon.tsx';
import { navigate } from '../lib/router.ts';
import { toast } from '../features/toast/store.ts';
import { fetchNotifications, markNotificationsSeen } from '../services/admin.ts';
import type { AdminNotification } from '../services/admin.ts';

const POLL_MS = 15000;
const POLL_HIDDEN_MS = 60000;
const SOUND_KEY = 'vc-admin-notif-sound';

const TYPE_ICONS: Record<string, string> = {
  'customer.new': 'user-plus',
  'order.new': 'shopping-bag',
  'order.paid': 'badge-check',
  'order.cancelled': 'file-x',
  'refund.new': 'wallet',
  'refund.approved': 'wallet',
  'refund.withdrawn': 'file-x',
  'payment.review': 'alert-triangle',
  'quote.new': 'file-text',
  'quote.accepted': 'file-check',
  'quote.declined': 'file-x',
  'quote.cancelled': 'file-x',
  'partner.new': 'handshake',
  'credit.new': 'wallet',
  'credit.resubmitted': 'wallet',
  'insurance.activated': 'shield-check',
  'affiliate.new': 'megaphone',
  'review.new': 'star',
};
const TONES: Record<string, string> = {
  'order.new': 'brand', 'order.paid': 'ok', 'payment.review': 'warn', 'order.cancelled': 'muted', 'refund.new': 'warn', 'refund.approved': 'warn', 'refund.withdrawn': 'muted', 'quote.declined': 'muted', 'quote.cancelled': 'muted',
};

function timeAgo(ts: number, now: number): string {
  const s = Math.max(0, now - ts);
  if (s < 45) return 'Vừa xong';
  if (s < 3600) return Math.round(s / 60) + ' phút trước';
  if (s < 86400) return Math.round(s / 3600) + ' giờ trước';
  if (s < 7 * 86400) return Math.round(s / 86400) + ' ngày trước';
  return new Date(ts * 1000).toLocaleDateString('vi-VN');
}

let audioCtx: AudioContext | null = null;
function ding(): void {
  try {
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    audioCtx = audioCtx || new Ctx();
    const ctx = audioCtx as AudioContext;
    if (ctx.state === 'suspended') ctx.resume();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + i * 0.14;
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  } catch (_) { /* trình duyệt chặn âm thanh → bỏ qua */ }
}

function systemNotify(item: AdminNotification): void {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const n = new Notification(item.title, { body: item.body, tag: item.id, icon: '/favicon-32.png' });
    n.onclick = () => { window.focus(); if (item.link) navigate(item.link); n.close(); };
  } catch (_) { /* một số trình duyệt di động không hỗ trợ */ }
}

export function NotificationBell() {
  const [items, setItems] = React.useState<AdminNotification[]>([]);
  const [unread, setUnread] = React.useState(0);
  const [seenAt, setSeenAt] = React.useState(0);
  const [now, setNow] = React.useState(Math.floor(Date.now() / 1000));
  const [open, setOpen] = React.useState(false);
  const [mobileTop, setMobileTop] = React.useState(0);
  const [sound, setSound] = React.useState(() => localStorage.getItem(SOUND_KEY) !== 'off');
  const [permission, setPermission] = React.useState(() => ('Notification' in window ? Notification.permission : 'unsupported'));
  const known = React.useRef<Set<string>>(new Set());
  const lastTs = React.useRef(0);
  const loaded = React.useRef(false);
  const soundRef = React.useRef(sound);
  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  soundRef.current = sound;

  const poll = React.useCallback(async () => {
    try {
      const data = await fetchNotifications(loaded.current ? lastTs.current : 0);
      setNow(data.now);
      setSeenAt(data.seenAt);
      setUnread(data.unread);
      const fresh = data.items.filter((item) => !known.current.has(item.id));
      fresh.forEach((item) => known.current.add(item.id));
      data.items.forEach((item) => { if (item.createdAt > lastTs.current) lastTs.current = item.createdAt; });
      if (!lastTs.current) lastTs.current = data.now;
      if (fresh.length) {
        setItems((prev) => [...fresh, ...prev].sort((a, b) => b.createdAt - a.createdAt).slice(0, 60));
        // Lần tải đầu chỉ hiện danh sách; từ lần sau mới báo "có thông báo mới".
        if (loaded.current) {
          fresh.slice(0, 3).forEach((item) => toast(item.title + (item.body ? ' — ' + item.body : ''), 'ok'));
          if (soundRef.current) ding();
          if (document.hidden) fresh.slice(0, 3).forEach(systemNotify);
        }
      }
      loaded.current = true;
    } catch (_) { /* lỗi mạng tạm thời → lần hỏi sau thử lại */ }
  }, []);

  React.useEffect(() => {
    let timer = 0;
    let stopped = false;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => { await poll(); if (!stopped) schedule(); }, document.hidden ? POLL_HIDDEN_MS : POLL_MS);
    };
    poll().then(() => { if (!stopped) schedule(); });
    const onVisible = () => { if (!document.hidden) { poll(); schedule(); } };
    document.addEventListener('visibilitychange', onVisible);
    return () => { stopped = true; window.clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [poll]);

  // Số chưa đọc trên tiêu đề tab: "(3) Quản trị Việt Cam".
  React.useEffect(() => {
    const base = document.title.replace(/^\(\d+\+?\)\s*/, '');
    document.title = unread > 0 ? '(' + (unread > 99 ? '99+' : unread) + ') ' + base : base;
  }, [unread]);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const markSeen = async () => {
    setUnread(0);
    try { await markNotificationsSeen(); } catch (_) { /* lần hỏi sau sẽ đồng bộ lại */ }
  };

  const toggle = () => {
    const next = !open;
    // Điện thoại: menu bên nằm trên thanh tiêu đề → cuộn để thanh tiêu đề (dính) lên đầu màn hình, danh sách mở ngay dưới nó.
    if (next && window.innerWidth <= 720) {
      const main = document.querySelector('.adm-main') as HTMLElement | null;
      if (main && main.getBoundingClientRect().top > 0) window.scrollTo({ top: main.getBoundingClientRect().top + window.scrollY, behavior: 'instant' as ScrollBehavior });
      const head = document.querySelector('.adm-top') as HTMLElement | null;
      setMobileTop(head ? Math.round(Math.max(0, head.getBoundingClientRect().bottom)) + 6 : 64);
    }
    setOpen(next);
    setNow(Math.floor(Date.now() / 1000));
    // Mở danh sách = đã xem; chấm "mới" vẫn giữ trong lần mở này (so với mốc cũ seenAt).
    if (next && unread > 0) markSeen();
  };

  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
    if (next) ding();
  };

  const askPermission = async () => {
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === 'granted') toast('Đã bật thông báo trên máy tính này', 'ok');
    } catch (_) { /* bỏ qua */ }
  };

  const go = (item: AdminNotification) => {
    setOpen(false);
    if (item.link) navigate(item.link);
  };

  return (
    <div className="adm-bell-wrap" ref={wrapRef}>
      <button
        type="button"
        id="adm-bell"
        className={'adm-bell' + (unread > 0 ? ' has-unread' : '')}
        onClick={toggle}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={unread > 0 ? unread + ' thông báo chưa đọc' : 'Thông báo'}
        title="Thông báo"
      >
        <Icon name="bell" size={18} />
        {unread > 0 ? <span className="adm-bell-count">{unread > 99 ? '99+' : unread}</span> : null}
      </button>
      {open ? (
        <div className="adm-notif" role="dialog" aria-label="Thông báo" style={mobileTop && window.innerWidth <= 720 ? { top: mobileTop, maxHeight: 'calc(100vh - ' + (mobileTop + 10) + 'px)' } : undefined}>
          <div className="adm-notif-head">
            <b>Thông báo</b>
            <div className="adm-notif-tools">
              <button type="button" className={'adm-notif-sound' + (sound ? ' on' : '')} onClick={toggleSound} title={sound ? 'Tắt âm báo' : 'Bật âm báo'}>
                <Icon name={sound ? 'volume-2' : 'volume-x'} size={15} />
              </button>
            </div>
          </div>
          {permission === 'default' ? (
            <button type="button" className="adm-notif-perm" onClick={askPermission}>
              <Icon name="monitor-smartphone" size={15} /> Bật thông báo trên máy (khi đang mở tab khác)
            </button>
          ) : null}
          <div className="adm-notif-list">
            {!items.length ? (
              <p className="adm-notif-empty">Chưa có thông báo. Khi khách đăng ký, đặt hàng, gửi báo giá… thông báo sẽ hiện ở đây.</p>
            ) : items.map((item) => (
              <button
                type="button"
                key={item.id}
                className={'adm-notif-item tone-' + (TONES[item.type] || 'info') + (item.createdAt > seenAt ? ' is-new' : '')}
                onClick={() => go(item)}
              >
                <span className="adm-notif-ico"><Icon name={TYPE_ICONS[item.type] || 'bell'} size={16} /></span>
                <span className="adm-notif-text">
                  <b>{item.title}</b>
                  {item.body ? <span>{item.body}</span> : null}
                  <small>{timeAgo(item.createdAt, now)}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
