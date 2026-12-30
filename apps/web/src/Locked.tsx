/** Files with a password: asking for it when one is opened, and choosing one when one is saved. The password stays on this device and is kept nowhere. */
import { useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { isLocked, lock, LockedError, unlock, WrongPassword } from '@baobab/docs/locked';
import { t } from './i18n.ts';
import { Button, Dialog, Field } from './ui/kit.tsx';

/** Shows a window from outside any screen, until it says that it is done. */
const ask = <T,>(show: (done: (v: T | null) => void) => ReactNode) => new Promise<T | null>((answer) => { const place = document.body.appendChild(document.createElement('div')), root = createRoot(place); root.render(show((v) => { answer(v); setTimeout(() => { root.unmount(); place.remove(); }); })); });

function Unlock({ bytes, name, done }: { bytes: Uint8Array; name: string; done: (b: Uint8Array | null) => void }) {
  const [password, setPassword] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const open = async () => { if (busy) return; setBusy(true); setError(''); try { done(await unlock(bytes, password)); } catch (e) { setError(t(e instanceof LockedError ? e.message : 'This file could not be opened.')); setBusy(false); if (!(e instanceof WrongPassword)) return; document.querySelector<HTMLInputElement>('.open-locked input')?.select(); } };
  return <Dialog title={t('This file is locked with a password')} onClose={() => done(null)}><form className="open-locked" onSubmit={(e) => { e.preventDefault(); void open(); }}><p>{name}</p><Field label={t('Password of the file')} type="password" autoComplete="off" required autoFocus value={password} error={error || undefined} onChange={(e) => setPassword(e.target.value)} /><p className="hint">{t('It is opened on this device. The password is not sent or kept.')}</p><footer><Button onClick={() => done(null)}>{t('Cancel')}</Button><Button type="submit" look="primary" disabled={busy}>{busy ? t('Opening…') : t('Open')}</Button></footer></form></Dialog>;
}
/** The file inside a locked one, or the file itself when it is not locked. Null when the person gave up. */
export const opened = (bytes: Uint8Array, name: string): Promise<Uint8Array | null> => (isLocked(bytes) ? ask<Uint8Array>((done) => <Unlock bytes={bytes} name={name} done={done} />) : Promise.resolve(bytes));

type Chosen = { password: string; pdf: boolean };
function Choose({ office, pdf: both, done }: { /** What the Office file is called, when there can be one. */ office?: string; pdf: boolean; done: (c: Chosen | null) => void }) {
  const [pdf, setPdf] = useState(!office), [one, setOne] = useState(''), [two, setTwo] = useState(''), [seen, setSeen] = useState(false), [error, setError] = useState(''), type = seen ? 'text' : 'password';
  return <Dialog title={t('Save with a password')} onClose={() => done(null)}><form onSubmit={(e) => { e.preventDefault(); if (one !== two) setError(t('The two are not the same.')); else if (!pdf && one.length > 15) setError(t('Word, Excel and PowerPoint take 15 letters or signs at most.')); else done({ password: one, pdf }); }}>
    <p>{t('Whoever opens the file is asked for the password. What you have in Baobab stays as it is.')}</p>
    {office && both && <label className="field">{t('Kind of file')}<select value={pdf ? 'pdf' : 'office'} onChange={(e) => { setPdf(e.target.value === 'pdf'); setError(''); }}><option value="office">{office}</option><option value="pdf">{t('PDF')}</option></select></label>}
    <Field label={t('Password')} type={type} autoComplete="new-password" required autoFocus={!both || !office} maxLength={60} hint={pdf ? t('Capital and small letters count.') : t('15 letters or signs at most, because Word takes no more. Capital and small letters count.')} value={one} onChange={(e) => { setOne(e.target.value); setError(''); }} /><Field label={t('The same password again')} type={type} autoComplete="new-password" required maxLength={60} error={error || undefined} value={two} onChange={(e) => { setTwo(e.target.value); setError(''); }} />
    <label className="check"><input type="checkbox" checked={seen} onChange={(e) => setSeen(e.target.checked)} />{t('Show the password')}</label><p className="notice">{t('Write it down. If it is lost, nobody can open the file, and Baobab cannot help.')}</p>
    <footer><Button onClick={() => done(null)}>{t('Cancel')}</Button><Button type="submit" look="primary">{t('Save the file')}</Button></footer></form></Dialog>;
}
export const choosePassword = (what: { office?: string; pdf: boolean }) => ask<Chosen>((done) => <Choose {...what} done={done} />);
export { lock };
