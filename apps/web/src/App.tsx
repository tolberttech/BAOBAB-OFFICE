import { localTime } from '@baobab/calendar';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { api, ApiError, messageOf, whenNeeds, whenSignedOut, type User } from './api.ts';
import { AuthScreen } from './AuthScreen.tsx';
import { Reminders } from './calendar/Soon.tsx';
import './forms/waiting.ts';
import { calendarStore, endCalendar, here } from './calendar/store.ts';
import { clock } from './calendar/say.ts';
import { t } from './i18n.ts';
import { pendingCount, useOwner, wipe } from './local.ts';
import { sendAll, startOutbox } from './outbox.ts';
import { checkNotices, forget } from './notices.ts';
import { askOlder, newDocument, newForm, newNotebook, newPlan, newPresentation, newSpreadsheet } from './actions.ts';
import { Arrivals } from './Arrivals.tsx';
import { go, usePath } from './router.ts';
import { badge, tell, tellCall, tellNews } from './teams/notify.ts';
import { endTeams, teamStore, type TeamStore } from './teams/store.ts';
import { Button, Dialog, Field, Toasts } from './ui/kit.tsx';

/** Not needed by anybody who signs in, so they come when they are opened. */
const Settings = lazy(() => import('./Settings.tsx').then((m) => ({ default: m.Settings }))), MfaSetup = lazy(() => import('./Settings.tsx').then((m) => ({ default: m.MfaSetup })));
// Who signs in, fills in a form or opens a link that was shared does not need these. They are fetched as soon as somebody is signed in.
const fetchHome = () => import('./Home.tsx'), fetchPalette = () => import('./CommandPalette.tsx').then((m) => { ready = m.CommandPalette; return m; });
/** The command window when it is there already. It opens at once then, so that no letter is lost of somebody who goes on typing. */
let ready: typeof import('./CommandPalette.tsx').CommandPalette | undefined;
const Home = lazy(() => fetchHome().then((m) => ({ default: m.Home }))), LatePalette = lazy(() => fetchPalette().then((m) => ({ default: m.CommandPalette })));
const Shortcuts = lazy(() => import('./Shortcuts.tsx'));
const Writer = lazy(() => import('./Writer.tsx'));
const Sheets = lazy(() => import('./sheets/Sheets.tsx'));
const Slides = lazy(() => import('./slides/Slides.tsx'));
const Calendar = lazy(() => import('./calendar/Calendar.tsx'));
const CallView = lazy(() => import('./teams/Call.tsx'));
const Teams = lazy(() => import('./teams/Teams.tsx'));
const Viewer = lazy(() => import('./Viewer.tsx'));
const Forms = lazy(() => import('./forms/Forms.tsx'));
const Notes = lazy(() => import('./notes/Notes.tsx'));
const Planner = lazy(() => import('./plans/Planner.tsx')), MyTasks = lazy(() => import('./plans/Mine.tsx'));
const Answer = lazy(() => import('./forms/Answer.tsx'));
const Meet = lazy(() => import('./teams/Meet.tsx'));
const Visit = lazy(() => import('./Visit.tsx'));
const Org = lazy(() => import('./org/Org.tsx'));
const Join = lazy(() => import('./org/Org.tsx').then((m) => ({ default: m.Join })));
const Speaker = lazy(() => import('./slides/Show.tsx').then((m) => ({ default: m.Speaker })));
const remembered = (): User | null => { try { return JSON.parse(localStorage.getItem('baobab-user') ?? 'null'); } catch { return null; } };

/** People with a link need no account, and nothing of theirs is loaded or kept. */
export function App() { const path = usePath(), link = /^\/l\/([\w-]{20,100})(\/.*)?$/.exec(path), form = /^\/[re]\/([\w-]{20,100})$/.exec(path)?.[1], meet = /^\/c\/([\w-]{20,100})$/.exec(path)?.[1]; return meet ? <><Suspense fallback={<div className="splash" aria-busy="true"><img src="/icon.svg" alt={t('Opening')} width="72" /></div>}><Meet key={meet} token={meet} /></Suspense><Toasts /></> : form ? <><Suspense fallback={<div className="splash" aria-busy="true"><img src="/icon.svg" alt={t('Opening')} width="72" /></div>}><Answer key={form} token={form} /></Suspense><Toasts /></> : link ? <><Suspense fallback={<div className="splash" aria-busy="true"><img src="/icon.svg" alt={t('Opening')} width="72" /></div>}><Visit key={link[1]} token={link[1]!} at={link[2] ?? ''} /></Suspense><Toasts /></> : <Office path={path} />; }

/** Calls are heard everywhere in the app. Their screen is loaded with the first one. */
function CallHere({ store }: { store: TeamStore }) { const line = store.line, busy = useSyncExternalStore(line.subscribe, () => line.state !== 'none' || line.ringing.length > 0), large = useSyncExternalStore(line.subscribe, () => line.state !== 'none' && line.big);
  // What lies behind a large call can be neither reached nor read.
  useEffect(() => { document.querySelector('.under')?.toggleAttribute('inert', large); }, [large]); return busy ? <Suspense fallback={null}><CallView store={store} /></Suspense> : null; }

/** An invitation, opened by somebody who is not signed in. Those who have an account sign in and are asked then. */
function Invited({ token, onUser }: { token: string; onUser: (u: User) => void }) {
  const [to, setTo] = useState<string | null>(null), [bad, setBad] = useState(''); useEffect(() => { api<{ name: string }>('GET', `/join/${token}`).then((i) => setTo(i.name)).catch((e) => setBad(messageOf(e))); }, [token]);
  if (bad) return <AuthScreen why={bad} onUser={(u) => { go('/', true); onUser(u); }} />;
  return to === null ? <div className="splash" aria-busy="true"><img src="/icon.svg" alt={t('Opening')} width="72" /></div> : <AuthScreen invite={token} why={t('{name} invites you to Baobab Office. A new account belongs to {name}: its administrators can lock it or give you a new password. If you have an account already, sign in to join with it.', { name: to })} onUser={(u) => { if (u.org) go('/', true); onUser(u); }} />;
}
/** What an organisation asks for before somebody can go on. */
function First({ user, again, onSignOut }: { user: User; again: () => Promise<void>; onSignOut: () => void }) {
  const [setup, setSetup] = useState(false), [error, setError] = useState(''), check = () => { setSetup(false); void again().catch((e) => setError(messageOf(e))); };
  return <main className="sorry org-first">{user.needs === 'mfa' ? <><ShieldCheck /><h1>{t('One more step to stay safe')}</h1><p>{t('{name} needs two-step sign-in for everyone: a code from your phone together with your password. It takes a minute.', { name: user.org?.name ?? '' })}</p>{error && <p className="error" role="alert">{t(error)}</p>}<Button look="primary" onClick={() => setSetup(true)}>{t('Set it up')}</Button>{setup && <Suspense fallback={null}><MfaSetup onClose={check} onDone={() => {}} /></Suspense>}</>
    : <><KeyRound /><h1>{t('Choose a password of your own')}</h1><p>{t('You signed in with a password that somebody gave you. Nobody but you should know the next one.')}</p>
      <form onSubmit={(e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.currentTarget)); setError(''); void api('POST', '/me/password', v).then(again).catch((x) => setError(messageOf(x))); }}><Field label={t('The password you were given')} name="password" type="password" required autoComplete="current-password" /><Field label={t('New password')} name="next" type="password" required minLength={10} autoComplete="new-password" hint={t('At least 10 characters. A few unrelated words work well.')} />{user.mfa && <Field label={t('Code from your authenticator app')} name="code" required autoComplete="one-time-code" />}{error && <p className="error" role="alert">{t(error)}</p>}<Button type="submit" look="primary">{t('Save and go on')}</Button></form></>}
    <button type="button" className="plain-link" onClick={onSignOut}>{t('Sign out')}</button></main>;
}

function Office({ path }: { path: string }) {
  // Someone who signed in here before can go on working without a connection.
  const [user, setUserState] = useState<User | null>(remembered), [checked, setChecked] = useState(user !== null), [leaving, setLeaving] = useState(0), [palette, setPalette] = useState(false), [keys, setKeys] = useState(false);
  const setUser = useCallback((u: User | null) => { if (u) localStorage.setItem('baobab-user', JSON.stringify(u)); else localStorage.removeItem('baobab-user'); setUserState(u); }, []);
  if (user) useOwner(user.id);
  const again = useCallback(async () => setUser((await api<{ user: User }>('GET', '/me')).user), [setUser]), invite = /^\/join\/([\w-]{20,100})$/.exec(path)?.[1];

  useEffect(() => {
    whenSignedOut(() => setUser(null)); let asking = false; whenNeeds(() => { if (asking) return; asking = true; void again().catch(() => {}).finally(() => { asking = false; }); });
    api<{ user: User }>('GET', '/me').then((r) => setUser(r.user)).catch((e) => { if (!(e instanceof ApiError) || !e.offline) setUser(null); }).finally(() => setChecked(true));
  }, [setUser]);
  const id = user && !user.needs ? user.id : undefined, name = user?.name;
  useEffect(() => { if (!id) { endCalendar(); endTeams(); return; } void checkNotices(); const store = teamStore({ id, name: name ?? '' }); store.onNews = (m, c) => tellNews(store, m, c); store.onAnswered = (file, title) => { if (document.visibilityState !== 'visible' || !document.hasFocus()) tell('forms', t('New answers'), { body: title, tag: file, data: { path: `/q/${file}` } }, t('New answers to a form')); }; store.onRing = (call, c) => tellCall(store, call, c); calendarStore({ id, name: name ?? '' }, store).onRemind = ({ id: tag, what: w }) => { if (document.visibilityState !== 'visible' || !document.hasFocus()) tell('events', w.title || t('Event'), { body: [w.allDay ? '' : clock(localTime(w.from, here)), w.place].filter(Boolean).join(', '), tag, data: { path: `/calendar/${w.event.id}` } }, t('A reminder')); }; let last = -1; return store.subscribe(() => { if (store.unread !== last) badge(last = store.unread); }); }, [id, name]);
  // From the icon of the installed app: something new at once.
  useEffect(() => { const make = user && !user.needs && /^\/new\/(document|spreadsheet|presentation|form|plan|notebook)$/.exec(path)?.[1]; if (!make || location.pathname !== path) return; go('/', true); void ({ document: newDocument, spreadsheet: newSpreadsheet, presentation: newPresentation, form: newForm, plan: newPlan, notebook: newNotebook } as Record<string, (u: User) => Promise<void>>)[make]!(user); }, [path, user]);
  useEffect(() => { if (id) { void fetchHome().catch(() => {}); void fetchPalette().catch(() => {}); askOlder(); startOutbox(); void sendAll(); /* Work kept here should outlast a full disk. The browser decides. */ void navigator.storage?.persist?.().catch(() => {}); } }, [id]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); } if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === '/' || e.key === '?')) { e.preventDefault(); setKeys((k) => !k); } };
    const show = () => setKeys(true); addEventListener('keydown', key); addEventListener('baobab-keys', show);
    return () => { removeEventListener('keydown', key); removeEventListener('baobab-keys', show); };
  }, []);

  const leave = async () => {
    await forget().catch(() => {}); await api('POST', '/logout').catch(() => {});
    setUser(null);
    endCalendar(); endTeams(); await wipe();
    go('/');
    // A clean start: nothing of this person stays in memory.
    location.reload();
  };
  const signOut = async () => { await sendAll(); const n = await pendingCount().catch(() => 0); if (n) setLeaving(n); else await leave(); };

  if (!checked) return <div className="splash" aria-busy="true"><img src="/icon.svg" alt="Baobab Office" width="72" /></div>;
  if (!user) return <>{invite ? <Invited token={invite} onUser={setUser} /> : <AuthScreen onUser={setUser} />}<Toasts /></>;
  if (user.needs) return <><First user={user} again={again} onSignOut={leave} /><Toasts /></>;
  const Palette = ready ?? LatePalette, [, kind, doc, speaker] = /^\/([dspfq])\/([0-9a-f-]{36})(\/speaker)?$/.exec(path) ?? [], [, book, leaf] = /^\/n\/([0-9a-f-]{36})(?:\/([\w.~-]{1,64}))?$/.exec(path) ?? [], [, plan, task] = /^\/t\/([0-9a-f-]{36})(?:\/([\w.~-]{1,64}))?$/.exec(path) ?? [];
  return (
    <>
      <div className="under"><Suspense fallback={<div className="splash" aria-busy="true"><img src="/icon.svg" alt={t('Opening')} width="72" /></div>}>
        {book ? <Notes key={book} file={book} page={leaf ?? null} user={user} /> : plan ? <Planner key={plan} file={plan} task={task ?? null} user={user} /> : path === '/tasks' ? <MyTasks user={user} /> : doc ? (kind === 'f' ? <Viewer key={doc} file={doc} user={user} /> : kind === 'q' ? <Forms key={doc} file={doc} user={user} /> : kind === 's' ? <Sheets key={doc} file={doc} user={user} /> : kind === 'p' ? (speaker ? <Speaker key={doc} file={doc} /> : <Slides key={doc} file={doc} user={user} />) : <Writer key={doc} file={doc} user={user} />) : /^\/calendar(\/|$)/.test(path) ? <Calendar user={user} path={path} /> : /^\/teams(\/|$)/.test(path) ? <Teams user={user} path={path} /> : invite ? <Join token={invite} user={user} onUser={setUser} /> : path === '/organisation' ? <Org user={user} onUser={setUser} /> : path === '/settings' ? <Settings user={user} onUser={setUser} onSignOut={signOut} onDeleted={leave} /> : <Home user={user} view={path.slice(1)} onSignOut={signOut} onSearch={() => setPalette(true)} />}
      </Suspense></div>
      {!speaker && <><CallHere store={teamStore(user)} /><Reminders store={calendarStore(user, teamStore(user))} teams={teamStore(user)} /></>}
      <Arrivals user={user} path={path} />
      {palette && <Suspense><Palette user={user} onClose={() => setPalette(false)} onSignOut={signOut} onKeys={() => setKeys(true)} /></Suspense>}
      {keys && <Suspense><Shortcuts kind={path.split('/')[1] ?? ''} onClose={() => setKeys(false)} /></Suspense>}
      {leaving > 0 && (
        <Dialog title={t('Some work is only on this device')} onClose={() => setLeaving(0)}>
          <p>{t('{n} files or messages have not reached the server yet. Signing out deletes them from this device.', { n: leaving })}</p>
          <footer><Button onClick={() => setLeaving(0)}>{t('Stay signed in')}</Button><Button look="danger" onClick={leave}>{t('Sign out and lose the changes')}</Button></footer>
        </Dialog>
      )}
      <Toasts />
    </>
  );
}
