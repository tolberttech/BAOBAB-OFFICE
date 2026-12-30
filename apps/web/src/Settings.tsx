import { ArrowLeft, Download, MonitorDown } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, messageOf, request, type User } from './api.ts';
import { t, when } from './i18n.ts';
import { install, useInstall } from './install.ts';
import { LanguageChoice, NumbersChoice } from './Language.tsx';
import { NoticeSettings } from './Notices.tsx';
import { go } from './router.ts';
import { applyTheme, theme, type Theme } from './theme.ts';
import { Button, Dialog, download, Field, IconButton, toast } from './ui/kit.tsx';

interface Device { id: string; createdAt: string; seenAt: string; agent: string; ip: string }
interface Event { at: string; action: string; detail: Record<string, unknown>; ip: string; title: string | null }
export const ACTIONS: Record<string, string> = {
  file_uploaded: 'Uploaded', file_moved: 'Moved', folder_created: 'Folder made', folder_deleted: 'Folder deleted', folder_restored: 'Folder restored', folder_shared: 'Folder shared', folder_trashed: 'Folder put in the trash', folder_unshared: 'Folder no longer shared', link_made: 'Link made', link_removed: 'Link turned off', trash_emptied: 'Trash emptied', virus_found: 'Refused a file with a virus',
  registered: 'Account created', signed_in: 'Signed in', signed_out: 'Signed out', login_failed: 'Failed attempt to sign in', password_changed: 'Password changed', mfa_on: 'Two-step sign-in turned on', mfa_off: 'Two-step sign-in turned off',
  password_reset_by_operator: 'Password reset by the server’s operator', mfa_reset_by_operator: 'Two-step sign-in reset by the server’s operator', file_created: 'Made a document', file_imported: 'Imported a document', file_trashed: 'Moved a document to the trash', file_restored: 'Restored a document',
  file_deleted: 'Deleted a document for ever', shared: 'Shared a document', unshared: 'Stopped sharing a document', version_saved: 'Saved a version', exported: 'Downloaded a document', data_exported: 'Downloaded all data',
  sent_in_chat: 'Sent in a chat', form_opened: 'Opened a form for answers', form_closed: 'Closed a form', flow_started: 'Let answers arrive in a spreadsheet', flow_stopped: 'Stopped answers arriving in a spreadsheet', calendar_address: 'Made an address for a calendar', team_made: 'Made a team', team_deleted: 'Deleted a team', team_people_added: 'Added people to a team', team_person_removed: 'Took somebody out of a team',
  password_reset_by_admin: 'An administrator gave a new password', mfa_reset_by_admin: 'An administrator reset two-step sign-in', org_made: 'Started the organisation', org_renamed: 'Named the organisation', org_rules: 'Changed the rules', org_group_made: 'Made a group', org_group_changed: 'Changed a group', org_group_removed: 'Deleted a group', org_room_made: 'Added to what can be booked', org_room_removed: 'Took out of what can be booked', org_room_ended: 'Ended a booking', org_invited: 'Made an invitation', org_joined: 'Joined the organisation', org_left: 'Left the organisation',
  org_role: 'Changed the role', org_suspended: 'Locked out', org_restored: 'Unlocked', org_password_reset: 'Gave a new password', org_mfa_reset: 'Reset two-step sign-in', org_removed: 'Took out of the organisation', org_deleted: 'Deleted the account', org_outside_ended: 'Ended sharing outside',
};
const device = (a: string) => { const b = /Edg\//.test(a) ? 'Edge' : /Firefox\//.test(a) ? 'Firefox' : /OPR\//.test(a) ? 'Opera' : /Chrome\//.test(a) ? 'Chrome' : /Safari\//.test(a) ? 'Safari' : t('Browser'), o = /Android/.test(a) ? 'Android' : /iPhone|iPad/.test(a) ? 'iOS' : /Windows/.test(a) ? 'Windows' : /Mac OS/.test(a) ? 'macOS' : /Linux/.test(a) ? 'Linux' : ''; return o ? t('{browser} on {system}', { browser: b, system: o }) : b; };
const values = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };

export function Settings({ user, onUser, onSignOut, onDeleted }: { user: User; onUser: (u: User) => void; onSignOut: () => void; onDeleted: () => void }) {
  const [devices, setDevices] = useState<{ current: string; sessions: Device[] } | null>(null), [events, setEvents] = useState<Event[]>([]), [look, setLook] = useState<Theme>(theme), [mfa, setMfa] = useState<'on' | 'off' | null>(null), [deleting, setDeleting] = useState(false), [busy, setBusy] = useState(false);
  const load = useCallback(() => { api<typeof devices>('GET', '/me/sessions').then(setDevices).catch(() => {}); api<Event[]>('GET', '/me/activity').then(setEvents).catch(() => {}); }, []);
  useEffect(() => { document.title = `${t('Settings')} · Baobab Office`; load(); }, [load]);
  const act = async (work: () => Promise<unknown>, done: string) => { setBusy(true); try { await work(); toast(done); load(); return true; } catch (e) { toast(messageOf(e), { error: true }); return false; } finally { setBusy(false); } };
  const code = user.mfa && <Field label={t('Code from your authenticator app')} name="code" required autoComplete="one-time-code" />;
  return (
    <main className="settings">
      <header><IconButton label={t('Back')} onClick={() => go('/')}><ArrowLeft /></IconButton><h1>{t('Settings')}</h1><Button onClick={onSignOut}>{t('Sign out')}</Button></header>
      <section><h2>{t('You')}</h2>
        <form onSubmit={(e) => { const { name } = values(e); void act(async () => onUser((await api<{ user: User }>('PATCH', '/me', { name })).user), t('Saved.')); }}><Field label={t('Name')} name="name" defaultValue={user.name} required maxLength={100} hint={user.email} /><Button type="submit" disabled={busy}>{t('Save name')}</Button></form>
        <fieldset className="choices"><legend>{t('Appearance')}</legend>{([['system', 'Same as this device'], ['light', 'Light'], ['dark', 'Dark']] as const).map(([id, label]) => <label key={id}><input type="radio" name="look" checked={look === id} onChange={() => { applyTheme(id); setLook(id); }} />{t(label)}</label>)}</fieldset>
        <LanguageChoice /><NumbersChoice /><Button onClick={() => dispatchEvent(new Event('baobab-keys'))}>{t('See all keyboard shortcuts')}</Button>
      </section>
      <NoticeSettings />
      <AsApp />
      {user.org ? <section><h2>{t('Organisation')}</h2><p>{t('You are in {name}.', { name: user.org.name })} {user.org.managed && t('Your account belongs to it: its administrators can lock it or give you a new password.')}</p><Button onClick={() => go('/organisation')}>{user.org.role === 'member' ? t('See who is in it') : t('Manage it')}</Button></section>
        : <section><h2>{t('Organisation')}</h2><p>{t('For a school, a clinic or a company: invite people, and decide together how things are shared.')}</p><Button onClick={() => go('/organisation')}>{t('Start one')}</Button></section>}
      <section><h2>{t('Two-step sign-in')}</h2><p>{user.mfa ? t('On. Signing in needs your password and a code from your phone.') : t('Off. Turn it on so that a stolen password is not enough to get in.')}</p><Button look={user.mfa ? 'plain' : 'primary'} onClick={() => setMfa(user.mfa ? 'off' : 'on')}>{user.mfa ? t('Turn off') : t('Turn on')}</Button></section>
      <section><h2>{t('Password')}</h2>
        <form onSubmit={(e) => { const form = e.currentTarget, v = values(e); void act(() => api('POST', '/me/password', { password: v.password, next: v.next, code: v.code }), t('Password changed. Other devices were signed out.')).then((ok) => { if (ok) form.reset(); }); }}>
          <Field label={t('Password now')} name="password" type="password" required autoComplete="current-password" /><Field label={t('New password')} name="next" type="password" required minLength={10} autoComplete="new-password" hint={t('At least 10 characters.')} />{code}<Button type="submit" disabled={busy}>{t('Change password')}</Button>
        </form></section>
      <section><h2>{t('Where you are signed in')}</h2>
        <ul className="rows">{devices?.sessions.map((d) => <li key={d.id}><span><b>{device(d.agent)}</b><small>{d.ip} · {when(d.seenAt)}</small></span>{d.id === devices.current ? <em>{t('This device')}</em> : <Button onClick={() => act(() => api('DELETE', `/me/sessions/${d.id}`), t('Signed out there.'))}>{t('Sign out')}</Button>}</li>)}</ul></section>
      <section><h2>{t('Your data')}</h2><p>{t('Download every document you own as Word files and as open JSON, with the files you imported and your activity.')}</p>
        <Button icon={<Download />} disabled={busy} onClick={() => act(async () => { download(await (await request('GET', '/me/export')).blob(), 'Baobab Office export.zip'); }, t('Your data was downloaded.'))}>{t('Download my data')}</Button></section>
      <section><h2>{t('Activity')}</h2><ul className="rows activity" tabIndex={0} aria-label={t('Recent activity')}>{events.map((e, i) => <li key={i}><span>{t(ACTIONS[e.action] ?? e.action)}{(e.title ?? e.detail.title ?? e.detail.name) ? <b> {String(e.title ?? e.detail.title ?? e.detail.name)}</b> : null}</span><small>{when(e.at)}</small></li>)}</ul></section>
      {!user.org?.managed && <section className="danger-zone"><h2>{t('Delete account')}</h2><p>{t('Deletes your account and every document you own, for everyone. Download your data first.')}</p><Button look="danger" onClick={() => setDeleting(true)}>{t('Delete my account')}</Button></section>}
      {mfa === 'on' && <MfaSetup onClose={() => setMfa(null)} onDone={() => { onUser({ ...user, mfa: true }); load(); }} />}
      {mfa === 'off' && <Dialog title={t('Turn off two-step sign-in')} onClose={() => setMfa(null)}><form onSubmit={(e) => { const v = values(e); void act(() => api('POST', '/me/mfa/off', v), t('Two-step sign-in is off.')).then((ok) => { if (ok) { setMfa(null); onUser({ ...user, mfa: false }); } }); }}><Field label={t('Password')} name="password" type="password" required autoComplete="current-password" />{code}<footer><Button type="submit" look="danger" disabled={busy}>{t('Turn off')}</Button></footer></form></Dialog>}
      {deleting && <Dialog title={t('Delete your account?')} onClose={() => setDeleting(false)}><form onSubmit={(e) => { const v = values(e); void act(() => api('POST', '/me/delete', v), t('Your account was deleted.')).then((ok) => { if (ok) onDeleted(); }); }}><p>{t('This cannot be undone. Enter your password to go ahead.')}</p><Field label={t('Password')} name="password" type="password" required autoComplete="current-password" />{code}<footer><Button onClick={() => setDeleting(false)}>{t('Keep my account')}</Button><Button type="submit" look="danger" disabled={busy}>{t('Delete everything')}</Button></footer></form></Dialog>}
    </main>
  );
}

export function MfaSetup({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [setup, setSetup] = useState<{ secret: string; url: string } | null>(null), [codes, setCodes] = useState<string[] | null>(null), [error, setError] = useState('');
  const run = async (work: () => Promise<void>) => { setError(''); try { await work(); } catch (e) { setError(messageOf(e)); } };
  const qr = (url: string) => { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createDataURL(5, 12); };
  return (
    <Dialog title={t('Turn on two-step sign-in')} onClose={onClose}>
      {codes ? <><p>{t('It is on. Keep these recovery codes somewhere safe, away from your phone. Each one works once if you lose your phone.')}</p><ul className="codes">{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
        <footer><Button icon={<Download />} onClick={() => download(new Blob([codes.join('\r\n')], { type: 'text/plain' }), 'Baobab recovery codes.txt')}>{t('Download')}</Button><Button look="primary" onClick={onClose}>{t('I have kept them')}</Button></footer></>
        : setup ? <form onSubmit={(e) => { const v = values(e); void run(async () => { setCodes((await api<{ codes: string[] }>('POST', '/me/mfa/confirm', v)).codes); onDone(); }); }}>
          <p>{t('Scan this with an authenticator app, such as Google Authenticator or Aegis.')}</p><img className="qr" src={qr(setup.url)} alt={t('Code to scan')} /><p><small>{t('Cannot scan? Type this key:')} <code>{setup.secret.match(/.{4}/g)!.join(' ')}</code></small></p>
          <Field label={t('6-digit code from the app')} name="code" required inputMode="numeric" autoComplete="one-time-code" autoFocus error={error || undefined} /><footer><Button type="submit" look="primary">{t('Turn on')}</Button></footer></form>
          : <form onSubmit={(e) => { const v = values(e); void run(async () => setSetup(await api('POST', '/me/mfa', v))); }}><Field label={t('Your password')} name="password" type="password" required autoComplete="current-password" autoFocus error={error || undefined} /><footer><Button type="submit" look="primary">{t('Continue')}</Button></footer></form>}
    </Dialog>
  );
}
function AsApp() {
  const state = useInstall(), says = { here: t('You are using it as an app now.'), done: t('Baobab is installed. Its icon is with your other apps.'), offer: t('Baobab gets its own icon and window, and opens without a connection.'), apple: t('In Safari, touch Share and then “Add to Home Screen”. Baobab gets its own icon and window, and opens without a connection.'), menu: t('Look for “Install” or “Add to Home screen” in the menu of your browser. Baobab gets its own icon and window, and opens without a connection.') }[state];
  return <section aria-labelledby="as-app"><h2 id="as-app">{t('Baobab as an app')}</h2><p>{says}</p>{state !== 'apple' && <p className="hint">{t('On a computer it can then open Word, Excel, PowerPoint, CSV and PDF files. On a phone with Android it is in the list when you share something.')}</p>}{state === 'offer' && <Button look="primary" icon={<MonitorDown />} onClick={() => void install()}>{t('Install Baobab')}</Button>}</section>;
}
