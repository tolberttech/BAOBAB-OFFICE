/** Who may answer, when, and the address to send to them. */
import './look.css';
import { Copy, Download, ExternalLink, RefreshCw } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { useRef, useState } from 'react';
import { api, messageOf } from '../api.ts';
import { t } from '../i18n.ts';
import { sendAll } from '../outbox.ts';
import { mayNotify, turnOn } from '../notices.ts';
import { Button, Dialog, download, toast } from '../ui/kit.tsx';

export interface Settings { open: boolean; signed: boolean; once: boolean; named: boolean; opens: string | null; closes: string | null; most: number | null; notify: boolean }
export interface Info { settings: Settings; token: string; answers: number }
export const addressOf = (token: string) => `${location.origin}/r/${token}`;
/** For a field that shows local time. */
const local = (iso: string | null) => (iso ? new Date(+new Date(iso) - new Date(iso).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');
export const codeOf = (text: string, cell = 6) => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: cell, margin: cell * 4, scalable: true }); };

export function Collect({ file, title, info, empty, files, onInfo, onClose }: { file: string; title: string; info: Info | null; empty: boolean; /** The form asks for files, so only people with an account can answer. */ files: boolean; onInfo: (i: Info) => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), /** What was just chosen, shown before the server has answered. */ [want, setWant] = useState<Partial<Settings>>({}), /** One after the other, so that the last choice is the one that stays. */ line = useRef(Promise.resolve()), s = info && { ...info.settings, ...want }, url = info ? addressOf(info.token) : '';
  const set = async (part: Partial<Settings> & { fresh?: boolean }, said?: string) => { const { fresh: _, ...now } = part; setBusy(true); setError(''); setWant((w) => ({ ...w, ...now })); const mine = line.current = line.current.then(async () => { try { await sendAll(); onInfo((await api<{ form: Info }>('PUT', `/files/${file}/form`, part)).form); if (said) toast(said); } catch (e) { setError(messageOf(e)); } }); await mine; if (line.current === mine) { setBusy(false); setWant({}); } };
  const tick = (key: 'once' | 'named' | 'notify', label: string, about?: string, off = false) => <label className="forms-switch"><input type="checkbox" checked={s![key]} disabled={off} onChange={(e) => { void set({ [key]: e.target.checked }); if (key === 'notify' && e.target.checked && !mayNotify()) void turnOn(); }} /><span>{label}{about && <small>{about}</small>}</span></label>;
  const time = (key: 'opens' | 'closes', label: string) => <label className="field">{label}<input type="datetime-local" key={s![key] ?? ''} defaultValue={local(s![key])} onBlur={(e) => { const v = e.target.value; if (v !== local(s![key])) void set({ [key]: v ? new Date(v).toISOString() : null }); }} /></label>;
  return <Dialog title={t('Collect answers')} onClose={onClose}>
    {!s || (!s.open && !info!.answers) ? <><p>{files ? t('People answer at an address you send them, on any phone or computer. They need a Baobab account, because the form asks for files.') : t('People answer at an address you send them, on any phone or computer. Most need no account.')}</p>{empty && <p className="notice">{t('Add a question first.')}</p>}{error && <p className="error" role="alert">{t(error)}</p>}<footer><Button look="primary" disabled={busy || empty} onClick={() => void set({ open: true })}>{t('Open for answers')}</Button></footer></> : <div className="forms-collect">
      <label className="forms-switch big"><input type="checkbox" role="switch" checked={s.open} onChange={(e) => void set({ open: e.target.checked })} /><span>{s.open ? t('Open for answers') : t('Closed')}<small>{s.open ? t('Changes to the questions are seen at once.') : t('The address shows that no more answers are taken.')}</small></span></label>
      {error && <p className="error" role="alert">{t(error)}</p>}
      <div className="forms-address"><div className="forms-code" role="img" aria-label={t('Code to scan')} dangerouslySetInnerHTML={{ __html: codeOf(url) }} /><div><label className="field">{t('Address for people who answer')}<input readOnly value={url} onFocus={(e) => e.target.select()} /></label><div><Button look="primary" icon={<Copy />} onClick={() => navigator.clipboard.writeText(url).then(() => toast(t('Copied.')), () => toast(url))}>{t('Copy')}</Button><Button icon={<ExternalLink />} onClick={() => window.open(url, '_blank', 'noopener')}>{t('Open')}</Button><Button icon={<Download />} onClick={() => download(new Blob([codeOf(url, 12)], { type: 'image/svg+xml' }), `${title} (code).svg`)}>{t('Code as a picture')}</Button></div></div></div>
      <fieldset><legend>{t('Who can answer')}</legend><label className="forms-switch"><input type="radio" name="who" checked={!s.signed && !files} disabled={files} onChange={() => void set({ signed: false, once: false })} /><span>{t('Everyone who has the address')}<small>{files ? t('Not possible, because the form asks for files.') : t('They need no account, and no name is kept.')}</small></span></label><label className="forms-switch"><input type="radio" name="who" checked={s.signed || files} onChange={() => void set({ signed: true })} /><span>{t('Only people with a Baobab account')}</span></label>{(s.signed || files) && <div className="forms-inside">{tick('once', t('Each person can answer only once'))}{tick('named', t('Keep name and email address with the answers'), t('People are told before they answer. A change counts for new answers.'))}</div>}</fieldset>
      <fieldset><legend>{t('When')}</legend><div className="forms-options">{time('opens', t('Opens'))}{time('closes', t('Closes'))}<label className="field">{t('Most answers')}<input type="number" min={1} max={50_000} key={s.most ?? ''} defaultValue={s.most ?? ''} onBlur={(e) => { const v = e.target.value ? Math.round(Number(e.target.value)) : null; if (v !== s.most) void set({ most: v }); }} /></label></div></fieldset>
      {tick('notify', t('Tell the owner about new answers'), t('On devices with notices turned on.'))}
      <footer><Button look="quiet" icon={<RefreshCw />} disabled={busy} onClick={() => void set({ fresh: true }, t('The old address no longer works.'))}>{t('Change the address')}</Button><span className="space" /><Button onClick={onClose}>{t('Done')}</Button></footer></div>}
  </Dialog>;
}
