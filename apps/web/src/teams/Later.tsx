/** Messages that are sent at a time chosen before. They wait on the server, so no device has to be open. */
import { CalendarClock, Clock, SendHorizontal, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { messageOf } from '../api.ts';
import { locale, t } from '../i18n.ts';
import { Button, Dialog, MenuItem, Popover, toast } from '../ui/kit.tsx';
import type { Plan, TeamStore } from './store.ts';

const oops = (e: unknown) => toast(messageOf(e), { error: true });
/** A date in the way the time fields of browsers want it, in local time. */
const field = (d: Date) => new Date(+d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
export const sayTime = (d: Date) => d.toLocaleString(locale, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
function ideas(now = new Date()): { name: string; at: Date }[] {
  const at = (days: number, h: number) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return d; }, monday = (8 - now.getDay()) % 7 || 7;
  return [{ name: t('In an hour'), at: new Date(+now + 3600_000) }, ...(now.getHours() < 16 ? [{ name: t('This evening'), at: at(0, 18) }] : []), { name: t('Tomorrow morning'), at: at(1, 8) }, ...(monday > 1 ? [{ name: t('Monday morning'), at: at(monday, 8) }] : [])];
}
export function SendLater({ disabled, onPlan }: { disabled: boolean; onPlan: (at: Date) => void }) {
  const [own, setOwn] = useState(false);
  return <><Popover menu align="right" label={t('Send later')} disabled={disabled} button={<Clock />}>{() => <>{ideas().map((x) => <MenuItem key={x.name} hint={x.at.toLocaleString(locale, { weekday: 'short', hour: 'numeric', minute: '2-digit' })} onClick={() => onPlan(x.at)}>{x.name}</MenuItem>)}<MenuItem icon={<CalendarClock />} onClick={() => setOwn(true)}>{t('Choose a time…')}</MenuItem></>}</Popover>
    {own && createPortal(<Own onClose={() => setOwn(false)} onPlan={(d) => { setOwn(false); onPlan(d); }} />, document.body)}</>;
}
function Own({ onClose, onPlan }: { onClose: () => void; onPlan: (at: Date) => void }) {
  const [at, setAt] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return field(d); });
  return <Dialog title={t('Send later')} onClose={onClose}><form className="choice" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); onPlan(new Date(at)); }}><label className="field">{t('Day and time')}<input type="datetime-local" required autoFocus value={at} min={field(new Date())} onChange={(e) => setAt(e.target.value)} /></label><footer><Button onClick={onClose}>{t('Cancel')}</Button><Button type="submit" look="primary">{t('Plan the message')}</Button></footer></form></Dialog>;
}
/** A line above the writing box while messages of this chat wait. */
export function Waiting({ store, chat }: { store: TeamStore; chat: string }) {
  const [open, setOpen] = useState(false), all = store.planned.filter((p) => p.chat === chat), bad = all.some((p) => p.problem); if (!all.length && !open) return null;
  return <>{all.length > 0 && <div className="about later"><Clock /><span>{bad ? <b>{t('A planned message was not sent.')}</b> : all.length === 1 ? t('One message will be sent {time}.', { time: sayTime(new Date(all[0]!.at)) }) : t('{n} messages are planned.', { n: all.length })}</span><Button look="quiet" onClick={() => setOpen(true)}>{t('Show')}</Button></div>}
    {open && createPortal(<Dialog title={t('Planned messages')} onClose={() => setOpen(false)}>{all.length ? <ul className="planned">{all.map((p) => <One key={`${p.id} ${p.at}`} store={store} p={p} />)}</ul> : <p className="hint">{t('Nothing is planned here.')}</p>}</Dialog>, document.body)}</>;
}
function One({ store, p }: { store: TeamStore; p: Plan }) {
  const [body, setBody] = useState(p.body), [at, setAt] = useState(field(new Date(p.at))), [busy, setBusy] = useState(false), changed = body !== p.body || at !== field(new Date(p.at)), work = (f: () => Promise<unknown>) => { setBusy(true); void f().catch(oops).finally(() => setBusy(false)); };
  return <li><form onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); work(() => store.plan({ ...p, body: body.trim(), at: new Date(at).toISOString() })); }}>
    {p.problem && <p className="error" role="alert">{t(p.problem)}</p>}<textarea aria-label={t('Message')} rows={Math.min(6, body.split('\n').length + 1)} maxLength={8000} value={body} onChange={(e) => setBody(e.target.value)} />{p.files.length > 0 && <small>{p.files.length === 1 ? t('With one file') : t('With {n} files', { n: p.files.length })}</small>}
    <label className="field">{t('Day and time')}<input type="datetime-local" required value={at} onChange={(e) => setAt(e.target.value)} /></label>
    <footer><Button icon={<Trash2 />} disabled={busy} onClick={() => work(() => store.unplan(p.id))}>{t('Delete')}</Button>{changed ? <Button type="submit" look="primary" disabled={busy || (!body.trim() && !p.files.length)}>{t('Save')}</Button> : <Button icon={<SendHorizontal />} disabled={busy} onClick={() => work(() => store.sendPlan(p))}>{t('Send now')}</Button>}</footer></form></li>;
}
