import { Building2, CalendarDays, ChevronDown, ChevronUp, Clock, CloudOff, FilePlus2, FileSpreadsheet, FileText, FolderOpen, ListChecks, ListTodo, NotebookText, LogOut, Menu, MessagesSquare, Presentation, Search, Settings as Gear, SquareKanban, Star, Trash2, Upload, Users } from 'lucide-react';
import { Soon } from './calendar/Soon.tsx';
import { calendarStore } from './calendar/store.ts';
import { lazy, Suspense, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { TEMPLATES } from '@baobab/docs/templates';
import { SHEET_TEMPLATES } from '@baobab/sheets/templates';
import { FORM_TEMPLATES } from '@baobab/forms/templates';
import { NOTEBOOK_TEMPLATES } from '@baobab/notes/templates';
import { PLAN_TEMPLATES } from '@baobab/plans/templates';
import { THEMES } from '@baobab/slides';
import { SLIDE_TEMPLATES } from '@baobab/slides/templates';
import { importFile, importPicked, isOffice, newDocument, newForm, newNotebook, newPlan, newPresentation, newSpreadsheet, workIn } from './actions.ts';
import { api, messageOf, type User, type View } from './api.ts';
import { droppedFiles, upload } from './drive.ts';
import { Files, Uploads, useFiles } from './Files.tsx';
import { size, t } from './i18n.ts';
import { outbox } from './outbox.ts';
import { go } from './router.ts';
import { teamStore } from './teams/store.ts';
import { Avatar, IconButton, Logo, MenuItem, Popover, toast } from './ui/kit.tsx';

const MineSoon = lazy(() => import('./plans/Mine.tsx').then((m) => ({ default: m.MineSoon })));
type Kinds = 'notebook' | 'plan' | 'all' | 'document' | 'spreadsheet' | 'presentation' | 'form';
const VIEWS: { id: View; label: string; icon: ReactNode; empty: string }[] = [
  { id: 'recent', label: 'Recent', icon: <Clock />, empty: 'Files you make or open will appear here.' }, { id: 'mine', label: 'My files', icon: <FolderOpen />, empty: 'You have not made a file yet.' },
  { id: 'shared', label: 'Shared with me', icon: <Users />, empty: 'When someone shares a file with you, it appears here.' }, { id: 'starred', label: 'Starred', icon: <Star />, empty: 'Star a file to keep it close at hand.' },
  { id: 'trash', label: 'Trash', icon: <Trash2 />, empty: 'The trash is empty.' },
];

export function Home({ user, view: path, onSignOut, onSearch }: { user: User; view: string; onSignOut: () => void; onSearch: () => void }) {
  const at = /^folder\/([0-9a-f-]{36})$/.exec(path)?.[1] ?? null, view = VIEWS.find((v) => v.id === (at ? 'mine' : path)) ?? VIEWS[0]!, listing = useFiles(view.id, at), { files, offline, load } = listing;
  const teams = teamStore(user), called = useSyncExternalStore(teams.subscribe, () => teams.unread);
  const pending = useSyncExternalStore(outbox.subscribe, outbox.pending), problem = useSyncExternalStore(outbox.subscribe, outbox.problem);
  const [storage, setStorage] = useState<{ used: number; limit: number } | null>(null), [nav, setNav] = useState(false), [kinds, setKinds] = useState<Kinds>(() => (localStorage.getItem('baobab-templates') as Kinds | null) ?? 'all'), [over, setOver] = useState(false), [every, setEvery] = useState(false);
  useEffect(() => { workIn(at); return () => workIn(null); }, [at]);
  useEffect(() => { document.title = `${t(view.label)} · Baobab Office`; setNav(false); }, [view]);
  useEffect(() => { void load(); }, [pending, load]);
  useEffect(() => { api<{ storage: typeof storage }>('GET', '/me').then((r) => setStorage(r.storage)).catch(() => {}); }, [files.length, pending]);

  const only = (k: Kinds) => kinds === 'all' || kinds === k;
  const drop = async (data: DataTransfer) => {
    // One Office file opens to be edited, as before. Anything else is kept as it is.
    try { const some = await droppedFiles(data); if (some.length === 1 && !some[0]!.path.length && isOffice(some[0]!.file.name)) await importFile(user, some[0]!.file); else if (some.length) { await upload(user.name, some, at); await load(); if (view.id !== 'mine') go('/mine'); } } catch (e) { toast(messageOf(e), { error: true }); }
  };
  return (
    <div className="home" onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.types.includes('Files')) void drop(e.dataTransfer); }}>
      <nav className={nav ? 'side open' : 'side'} aria-label={t('Main')}>
        <Logo />
        <div className="make" role="group" aria-label={t('Make something new')}>{([['New document', 'Document', <FileText key="i" />, newDocument], ['New spreadsheet', 'Spreadsheet', <FileSpreadsheet key="i" />, newSpreadsheet], ['New presentation', 'Presentation', <Presentation key="i" />, newPresentation], ['New form', 'Form', <ListChecks key="i" />, newForm], ['New plan', 'Plan', <SquareKanban key="i" />, newPlan], ['New notebook', 'Notebook', <NotebookText key="i" />, newNotebook]] as const).map(([label, word, icon, make]) => <button key={word} type="button" aria-label={t(label)} title={t(label)} data-kind={word} onClick={() => make(user)}>{icon}<span aria-hidden="true">{t(word)}</span></button>)}</div>
        <ul>{VIEWS.map((v) => <li key={v.id}><a href={v.id === 'recent' ? '/' : `/${v.id}`} aria-current={v === view && !(at && listing.folder && listing.folder.role !== 'owner') ? 'page' : undefined} onClick={(e) => { if (!e.ctrlKey && !e.metaKey) { e.preventDefault(); go(v.id === 'recent' ? '/' : `/${v.id}`); setNav(false); } }}>{v.icon}{t(v.label)}</a></li>)}<li className="apart"><a href="/teams" onClick={(e) => { if (!e.ctrlKey && !e.metaKey) { e.preventDefault(); go('/teams'); } }}><MessagesSquare />{t('Teams')}{called > 0 && <span className="news-count" aria-label={t('{n} new', { n: called })}>{called > 99 ? '99+' : called}</span>}</a></li><li><a href="/calendar" onClick={(e) => { if (!e.ctrlKey && !e.metaKey) { e.preventDefault(); go('/calendar'); } }}><CalendarDays />{t('Calendar')}</a></li><li><a href="/tasks" onClick={(e) => { if (!e.ctrlKey && !e.metaKey) { e.preventDefault(); go('/tasks'); } }}><ListTodo />{t('My tasks')}</a></li>{user.org && <li><a href="/organisation" onClick={(e) => { if (!e.ctrlKey && !e.metaKey) { e.preventDefault(); go('/organisation'); } }}><Building2 />{t('Organisation')}</a></li>}</ul>
        {storage && <div className="storage"><meter min={0} max={storage.limit} high={storage.limit * 0.9} value={storage.used} aria-label={t('Storage used')} /><small>{t('{used} of {limit} used', { used: size(storage.used), limit: size(storage.limit) })}</small></div>}
      </nav>
      {nav && <button type="button" className="scrim" aria-label={t('Close menu')} onClick={() => setNav(false)} />}
      <div className="page">
        <header className="top">
          <IconButton label={t('Menu')} className="only-small" onClick={() => setNav(true)}><Menu /></IconButton>
          <button type="button" className="search" onClick={onSearch}><Search /><span>{t('Search files and commands')}</span><kbd>Ctrl K</kbd></button>
          <Popover menu align="right" label={t('Account')} button={<Avatar decorative name={user.name} />}>{() => <><div className="who"><b>{user.name}</b><small>{user.email}</small></div><MenuItem icon={<Gear />} onClick={() => go('/settings')}>{t('Settings')}</MenuItem><MenuItem icon={<LogOut />} onClick={onSignOut}>{t('Sign out')}</MenuItem></>}</Popover>
        </header>
        <main>
          {(offline || pending > 0) && <p className="notice"><CloudOff />{offline ? t('You are offline. Files you have opened on this device still work.') : pending === 1 ? t('1 change is waiting to reach the server.') : t('{n} changes are waiting to reach the server.', { n: pending })}</p>}
          {problem && <p className="notice error">{problem}</p>}
          {view.id === 'recent' && <Soon store={calendarStore(user, teamStore(user))} teams={teamStore(user)} />}
          {view.id === 'recent' && files.some((f) => f.kind === 'plan') && <Suspense fallback={null}><MineSoon user={user} /></Suspense>}
          {view.id === 'recent' && (
            <><div className="starting"><h2>{t('Start something new')}</h2><button type="button" className="more" aria-expanded={every} onClick={() => setEvery(!every)}>{every ? t('Show fewer') : t('Show all templates')}{every ? <ChevronUp /> : <ChevronDown />}</button></div>
            <div className="kinds" role="group" aria-label={t('What to start')}>{([['all', t('All')], ['document', t('Documents')], ['spreadsheet', t('Spreadsheets')], ['presentation', t('Presentations')], ['form', t('Forms')], ['plan', t('Plans')], ['notebook', t('Notebooks')]] as [Kinds, string][]).map(([k, name]) => <button key={k} type="button" aria-pressed={kinds === k} onClick={() => { localStorage.setItem('baobab-templates', k); setKinds(k); }}>{name}</button>)}</div>
            <section className={every ? 'start every' : 'start'} aria-label={t('Start something new')}>
              {only('document') && <button type="button" onClick={() => newDocument(user)}><span className="thumb blank"><FilePlus2 /></span><b>{t('Blank document')}</b></button>}
              {only('spreadsheet') && <button type="button" onClick={() => newSpreadsheet(user)}><span className="thumb blank sheet"><FileSpreadsheet /></span><b>{t('Blank spreadsheet')}</b></button>}
              {only('presentation') && <button type="button" onClick={() => newPresentation(user)}><span className="thumb blank deck"><Presentation /></span><b>{t('Blank presentation')}</b></button>}
              <button type="button" onClick={() => importPicked(user)}><span className="thumb open"><Upload /></span><b>{t('Open an Office file')}</b></button>
              {only('document') && TEMPLATES.map((x) => <button type="button" key={x.id} onClick={() => newDocument(user, x.id)} title={t(x.about)}><span className={`thumb t-${x.id}`} aria-hidden="true"><i /><i /><i /><i /><i /></span><b>{t(x.name)}</b></button>)}
              {only('spreadsheet') && SHEET_TEMPLATES.filter((x) => x.id !== 'blank').map((x) => <button type="button" key={x.id} onClick={() => newSpreadsheet(user, x.id)} title={t(x.about)}><span className={`thumb table s-${x.id}`} aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} />)}</span><b>{t(x.name)}</b></button>)}
              {only('presentation') && SLIDE_TEMPLATES.filter((x) => x.id !== 'blank').map((x) => { const c = THEMES.find((h) => h.id === x.theme)!.colors; return <button type="button" key={x.id} onClick={() => newPresentation(user, x.id)} title={t(x.about)}><span className="thumb deck" aria-hidden="true" style={{ '--d': c.dk2, '--a': c.a1, '--b': c.a3 } as React.CSSProperties}><i /><i /><i /></span><b>{t(x.name)}</b></button>; })}
              {only('form') && <button type="button" onClick={() => newForm(user)}><span className="thumb blank forms-blank"><ListChecks /></span><b>{t('Blank form')}</b></button>}
              {only('form') && FORM_TEMPLATES.filter((x) => x.id !== 'blank').map((x) => <button type="button" key={x.id} onClick={() => newForm(user, x.id)} title={t(x.about)}><span className="thumb forms-thumb" data-color={x.color} aria-hidden="true"><i /><i /><i /><i /></span><b>{t(x.name)}</b></button>)}
              {only('notebook') && NOTEBOOK_TEMPLATES.map((x) => <button type="button" key={x.id} onClick={() => newNotebook(user, x.id)} title={t(x.about)}><span className="thumb note-thumb" data-color={x.color} aria-hidden="true"><i /><b /><b /><b /></span><b>{t(x.name)}</b></button>)}
              {only('plan') && <button type="button" onClick={() => newPlan(user)}><span className="thumb blank plan-blank"><SquareKanban /></span><b>{t('Blank plan')}</b></button>}
              {only('plan') && PLAN_TEMPLATES.filter((x) => x.id !== 'blank').map((x) => <button type="button" key={x.id} onClick={() => newPlan(user, x.id)} title={t(x.about)}><span className="thumb plan-thumb" data-color={x.color} aria-hidden="true">{[3, 2, 1].map((n) => <i key={n}>{Array.from({ length: n }, (_, k) => <b key={k} />)}</i>)}</span><b>{t(x.name)}</b></button>)}
            </section></>
          )}
          <Files user={user} view={view.id} at={at} label={t(view.label)} empty={t(view.empty)} icon={view.icon} listing={listing} />
        </main>
      </div>
      {over && <div className="drop">{t('Drop one Office file to open it, or any files to upload them')}</div>}
      <Uploads />
    </div>
  );
}
