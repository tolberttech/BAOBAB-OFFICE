/** Tells about new messages: a line on the page while it is in view, a notice of the device while it is not. */
import { t } from '../i18n.ts';
import { go } from '../router.ts';
import { toast } from '../ui/kit.tsx';
import type { Call, Chat, Message, TeamStore } from './store.ts';
import { flat } from './words.ts';

let shown: (() => void) | null = null;
export const mayNotify = () => typeof Notification !== 'undefined' && Notification.permission === 'granted';
export const askNotify = async () => typeof Notification !== 'undefined' && (await Notification.requestPermission()) === 'granted';
export function tellNews(store: TeamStore, m: Message, c: Chat) {
  const who = m.name ?? t('Deleted account'), title = c.kind === 'direct' ? who : `${who} · ${c.team ? `${store.team(c.team)?.name} › ` : ''}${store.nameOf(c)}`, body = flat(m.body).slice(0, 140) || t('sent a file'), path = `/teams/${c.id}`;
  if (document.visibilityState === 'visible' && document.hasFocus()) { /* In Teams itself the list shows it. */ if (!location.pathname.startsWith('/teams')) { shown?.(); shown = toast(`${title}: ${body.slice(0, 80)}`, { action: { label: t('Open'), run: () => go(path) } }); } return; }
  tell(title, { body, tag: m.id, icon: '/icon.svg', data: { path } });
}
export function tell(title: string, options: NotificationOptions & { data: { path: string } }) {
  if (!mayNotify()) return;
  // Phones show notices only through the service worker, which also opens the chat when one is touched.
  void navigator.serviceWorker?.getRegistration().then((r) => { if (r) return r.showNotification(title, options); const n = new Notification(title, options); n.onclick = () => { window.focus(); go(options.data.path); n.close(); }; }).catch(() => {});
}
/** What was said is in view now. */
export const newsSeen = () => { shown?.(); shown = null; };
/** Somebody calls while Baobab is behind another window. */
export function tellCall(store: TeamStore, call: Call, c: Chat) { if (document.visibilityState === 'visible' && document.hasFocus()) return; tell(t('{name} is calling', { name: call.people[0]?.name ?? store.nameOf(c) }), { body: c.kind === 'group' ? store.nameOf(c) : t('Touch to open Baobab'), tag: call.id, icon: '/icon.svg', requireInteraction: true, data: { path: `/teams/${c.id}` } }); }
/** The number on the icon of the installed app. */
export const badge = (n: number) => { const x = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void> }; void x.setAppBadge?.(n).catch(() => {}); };
