/** What this device is told, and when. */
import { Bell, BellOff } from 'lucide-react';
import { useState } from 'react';
import { api, messageOf } from './api.ts';
import { t } from './i18n.ts';
import { turnOff, turnOn, useNotices, want, type Kind, type State, type Wants } from './notices.ts';
import { go } from './router.ts';
import { Button, toast } from './ui/kit.tsx';

const says = (s: State) => ({ on: t('On. This device is told also when Baobab is closed.'), open: t('This device is told while Baobab is open, also behind other windows.'), off: t('Off. This device can tell you about messages, calls and reminders, also when Baobab is closed.'), refused: t('This browser was told not to show notices from Baobab. You can change that in the settings of the browser.'), none: t('This browser has no notices. On an iPhone or iPad, first add Baobab to the home screen and open it there.') })[s];
function useSwitch() { const [busy, setBusy] = useState(false), run = async (work: () => Promise<string | null | void>, done?: string) => { setBusy(true); const wrong = await work(); setBusy(false); if (wrong) toast(wrong, { error: true }); else if (done) toast(done); }; return { busy, run }; }
const On = ({ state }: { state: State }) => { const { busy, run } = useSwitch(); return state === 'off' ? <Button look="primary" disabled={busy} onClick={() => void run(turnOn, t('This device will tell you.'))}>{t('Turn on')}</Button> : null; };

/** One line for the other apps. */
export function NoticeLine() { const { state } = useNotices(); return <div className="notice-line">{state === 'on' || state === 'open' ? <Bell /> : <BellOff />}<p className="hint">{says(state)}</p><On state={state} />{(state === 'on' || state === 'open') && <Button onClick={() => go('/settings')}>{t('Choose what')}</Button>}</div>; }

/** The part of the settings. */
export function NoticeSettings() {
  const { state, wants } = useNotices(), { busy, run } = useSwitch(), told = state === 'on' || state === 'open', q = wants.quiet, set = (part: Partial<Wants>) => void run(() => want(part));
  const kinds: [Kind, string, string?][] = [['messages', t('Messages')], ['calls', t('Calls')], ['events', t('Reminders and invitations')], ['shares', t('Files shared with me')], ['forms', t('New answers to my forms')], ['tasks', t('Tasks for me, and what is due each morning')]];
  const tick = (on: boolean, change: (on: boolean) => void, label: string, about?: string) => <label className="forms-switch" key={label}><input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} /><span>{label}{about && <small>{about}</small>}</span></label>;
  return <section id="notices"><h2>{t('Notices on this device')}</h2><p>{says(state)}</p>
    {!told ? <On state={state} /> : <><div className="notice-kinds">{kinds.map(([k, label]) => tick(wants[k], (on) => set({ [k]: on }), label))}</div>
      <div className="notice-kinds">{tick(wants.words, (words) => set({ words }), t('Show names and words'), t('Turned off, a locked screen says only that something is new.'))}{tick(!!q, (on) => set({ quiet: on ? { from: '22:00', to: '06:00' } : null }), t('Quiet hours'), t('Only reminders still come.'))}
        {q && <div className="notice-hours">{(['from', 'to'] as const).map((k) => <label className="field" key={k}>{k === 'from' ? t('From') : t('To')}<input type="time" required key={q[k]} defaultValue={q[k]} onBlur={(e) => { const v = e.target.value.slice(0, 5); if (v && v !== q[k]) set({ quiet: { ...q, [k]: v } }); }} /></label>)}</div>}</div>
      {state === 'on' && <div className="row"><Button disabled={busy} onClick={() => void run(async () => { try { return (await api<{ sent: boolean }>('POST', '/me/notices/test')).sent ? null : t('The notice could not be sent. Turn notices off and on again.'); } catch (e) { return messageOf(e); } }, t('Sent. It should appear in a moment.'))}>{t('Send a test')}</Button><Button disabled={busy} onClick={() => void run(turnOff, t('This device is not told any more while Baobab is closed.'))}>{t('Turn off')}</Button></div>}</>}
  </section>;
}
