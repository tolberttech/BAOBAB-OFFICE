import { Clock, CloudOff, Copy, Ellipsis, FilePlus2, FileText, FileSpreadsheet, FolderOpen, LogOut, Menu, Presentation, RotateCcw, Search, Settings as Gear, Star, Trash2, Upload, Users } from 'lucide-react';
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { TEMPLATES } from '@baobab/docs/templates';
import { SHEET_TEMPLATES } from '@baobab/sheets/templates';
import { THEMES } from '@baobab/slides';
import { SLIDE_TEMPLATES } from '@baobab/slides/templates';
import { importFile, importPicked, newDocument, newPresentation, newSpreadsheet } from './actions.ts';
import { api, ApiError, messageOf, pathOf, type FileInfo, type User, type View } from './api.ts';
import { size, t, when } from './i18n.ts';
import { forget, keepInfo, local } from './local.ts';
import { outbox } from './outbox.ts';
import { go } from './router.ts';
import { Avatar, Button, Dialog, IconButton, Logo, MenuItem, Popover, toast } from './ui/kit.tsx';

const VIEWS: { id: View; label: string; icon: ReactNode; empty: string }[] = [
  { id: 'recent', label: 'Recent', icon: <Clock />, empty: 'Files you make or open will appear here.' }, { id: 'mine', label: 'My files', icon: <FolderOpen />, empty: 'You have not made a file yet.' },
  { id: 'shared', label: 'Shared with me', icon: <Users />, empty: 'When someone shares a file with you, it appears here.' }, { id: 'starred', label: 'Starred', icon: <Star />, empty: 'Star a file to keep it close at hand.' },
  { id: 'trash', label: 'Trash', icon: <Trash2 />, empty: 'The trash is empty.' },
];

function useFiles(view: View) {
  const [state, setState] = useState<{ files: FileInfo[]; more: boolean; loaded: boolean; offline: boolean; waiting: Set<string> }>({ files: [], more: false, loaded: false, offline: false, waiting: new Set() });
  const load = useCallback(async (offset = 0) => {
    const d = await local();
    const [kept, unsent, creates] = await Promise.all([d.getAll('files'), d.getAllKeys('unsent'), d.getAllKeys('creates')]), waiting = new Set([...unsent, ...creates]);
    const fits = (f: FileInfo) => (view === 'trash' ? !!f.trashedAt : !f.trashedAt && (view === 'recent' || (view === 'mine' ? f.role === 'owner' : view === 'shared' ? f.role !== 'owner' : f.starred)));
    const by = (f: FileInfo) => (view === 'recent' && f.openedAt && f.openedAt > f.updatedAt ? f.openedAt : f.updatedAt);
    const here = kept.filter(fits).sort((a, b) => by(b).localeCompare(by(a)));
    // Show what is on the device at once; the server's list replaces it when it arrives.
    if (!offset) setState((s) => (s.loaded ? s : { files: here, more: false, loaded: here.length > 0, offline: false, waiting }));
    try {
      const got = await api<{ files: FileInfo[]; more: boolean }>('GET', `/files?view=${view}&offset=${offset}`);
      got.files = await keepInfo(got.files);
      const fresh = here.filter((f) => creates.includes(f.id) && !got.files.some((g) => g.id === f.id));
      setState((s) => ({ files: [...(offset ? s.files : fresh), ...got.files], more: got.more, loaded: true, offline: false, waiting }));
    } catch (e) {
      if (!(e instanceof ApiError && e.offline)) toast(messageOf(e), { error: true });
      if (!offset) setState({ files: here, more: false, loaded: true, offline: true, waiting });
    }
  }, [view]);
  useEffect(() => {
    void load();
    const again = () => { if (document.visibilityState === 'visible') void load(); };
    addEventListener('online', again); addEventListener('focus', again);
    const timer = setInterval(again, 60_000);
    return () => { clearInterval(timer); removeEventListener('online', again); removeEventListener('focus', again); };
  }, [load]);
  return { ...state, load };
}

export function Home({ user, view: path, onSignOut, onSearch }: { user: User; view: string; onSignOut: () => void; onSearch: () => void }) {
  const view = VIEWS.find((v) => v.id === path) ?? VIEWS[0]!, { files, more, loaded, offline, waiting, load } = useFiles(view.id);
  const pending = useSyncExternalStore(outbox.subscribe, outbox.pending), problem = useSyncExternalStore(outbox.subscribe, outbox.problem);
  const [storage, setStorage] = useState<{ used: number; limit: number } | null>(null), [nav, setNav] = useState(false), [removing, setRemoving] = useState<FileInfo | null>(null), [over, setOver] = useState(false);
  useEffect(() => { document.title = `${t(view.label)} · Baobab Office`; setNav(false); }, [view]);
  useEffect(() => { void load(); }, [pending, load]);
  useEffect(() => { api<{ storage: typeof storage }>('GET', '/me').then((r) => setStorage(r.storage)).catch(() => {}); }, [files.length]);

  const act = async (work: () => Promise<unknown>, done?: string) => { try { await work(); if (done) toast(done); await load(); } catch (e) { toast(messageOf(e), { error: true }); } };
  const patch = (f: FileInfo, body: object) => api<FileInfo>('PATCH', `/files/${f.id}`, body).then((n) => keepInfo([n]));
  return (
    <div className="home" onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void importFile(user, f); }}>
      <nav className={nav ? 'side open' : 'side'} aria-label={t('Main')}>
        <Logo />
        <div className="make"><Button look="gold" icon={<FilePlus2 />} onClick={() => newDocument(user)}>{t('New document')}</Button><Button look="green" icon={<FileSpreadsheet />} onClick={() => newSpreadsheet(user)}>{t('New spreadsheet')}</Button><Button look="blue" icon={<Presentation />} onClick={() => newPresentation(user)}>{t('New presentation')}</Button></div>
        <ul>{VIEWS.map((v) => <li key={v.id}><a href={v.id === 'recent' ? '/' : `/${v.id}`} aria-current={v === view ? 'page' : undefined} onClick={(e) => { if (!e.ctrlKey && !e.metaKey) { e.preventDefault(); go(v.id === 'recent' ? '/' : `/${v.id}`); setNav(false); } }}>{v.icon}{t(v.label)}</a></li>)}</ul>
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
          {(offline || pending > 0) && <p className="notice"><CloudOff />{offline ? t('You are offline. Files you have opened on this device still work.') : pending === 1 ? t('1 file is waiting to reach the server.') : t('{n} files are waiting to reach the server.', { n: pending })}</p>}
          {problem && <p className="notice error">{problem}</p>}
          {view.id === 'recent' && (
            <section className="start" aria-label={t('Start something new')}>
              <button type="button" onClick={() => newDocument(user)}><span className="thumb blank"><FilePlus2 /></span><b>{t('Blank document')}</b></button>
              <button type="button" onClick={() => importPicked(user)}><span className="thumb open"><Upload /></span><b>{t('Open an Office file')}</b></button>
              <button type="button" onClick={() => newSpreadsheet(user)}><span className="thumb blank sheet"><FileSpreadsheet /></span><b>{t('Blank spreadsheet')}</b></button>
              <button type="button" onClick={() => newPresentation(user)}><span className="thumb blank deck"><Presentation /></span><b>{t('Blank presentation')}</b></button>
              {SLIDE_TEMPLATES.filter((x) => x.id !== 'blank').map((x) => { const c = THEMES.find((h) => h.id === x.theme)!.colors; return <button type="button" key={x.id} onClick={() => newPresentation(user, x.id)} title={t(x.about)}><span className="thumb deck" aria-hidden="true" style={{ '--d': c.dk2, '--a': c.a1, '--b': c.a3 } as React.CSSProperties}><i /><i /><i /></span><b>{t(x.name)}</b></button>; })}
              {SHEET_TEMPLATES.filter((x) => x.id !== 'blank').map((x) => <button type="button" key={x.id} onClick={() => newSpreadsheet(user, x.id)} title={t(x.about)}><span className="thumb table" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} />)}</span><b>{t(x.name)}</b></button>)}
              {TEMPLATES.map((x) => <button type="button" key={x.id} onClick={() => newDocument(user, x.id)} title={t(x.about)}><span className={`thumb t-${x.id}`} aria-hidden="true"><i /><i /><i /><i /><i /></span><b>{t(x.name)}</b></button>)}
            </section>
          )}
          <h1>{t(view.label)}</h1>
          {loaded && !files.length && <div className="empty"><FileText /><p>{t(view.empty)}</p></div>}
          <ul className="files" aria-busy={!loaded}>
            {files.map((f) => (
              <li key={f.id}>
                <a href={pathOf(f)} onClick={(e) => { if (!e.ctrlKey && !e.metaKey) { e.preventDefault(); go(pathOf(f)); } }}>
                  {f.kind === 'spreadsheet' ? <FileSpreadsheet className="kind sheet" aria-label={t('Spreadsheet')} /> : f.kind === 'presentation' ? <Presentation className="kind deck" aria-label={t('Presentation')} /> : <FileText className="kind" aria-label={t('Document')} />}<span className="name"><b>{f.title}</b><small>{f.preview.replace(/\s+/g, ' ') || t('Empty')}</small></span>
                  <span className="by">{f.role === 'owner' ? (f.shared ? t('Shared by me') : t('Only me')) : f.owner}</span>
                  <span className="date">{waiting.has(f.id) ? t('Not sent yet') : when(f.trashedAt ?? f.updatedAt)}</span>
                </a>
                {view.id !== 'trash' && <IconButton label={f.starred ? t('Remove star') : t('Star')} active={f.starred} className="star" onClick={() => act(() => patch(f, { starred: !f.starred }))}><Star /></IconButton>}
                <Popover menu align="right" label={t('More for {title}', { title: f.title })} button={<Ellipsis />}>{() => (view.id === 'trash' ? <>
                  <MenuItem icon={<RotateCcw />} onClick={() => act(() => patch(f, { trashed: false }), t('Restored.'))}>{t('Restore')}</MenuItem>
                  <MenuItem icon={<Trash2 />} onClick={() => setRemoving(f)}>{t('Delete for ever')}</MenuItem>
                </> : <>
                  <MenuItem icon={<Copy />} onClick={() => act(() => api('POST', `/files/${f.id}/copy`), t('Copied.'))}>{t('Make a copy')}</MenuItem>
                  {f.role === 'owner' ? <MenuItem icon={<Trash2 />} onClick={() => act(() => patch(f, { trashed: true }).then(() => toast(t('Moved to the trash.'), { action: { label: t('Undo'), run: () => void act(() => patch(f, { trashed: false })) } })))}>{t('Move to trash')}</MenuItem>
                    : <MenuItem icon={<LogOut />} onClick={() => act(async () => { await api('DELETE', `/files/${f.id}/people/${user.id}`); await forget(f.id); })}>{t('Remove from my list')}</MenuItem>}
                </>)}</Popover>
              </li>
            ))}
          </ul>
          {more && <Button onClick={() => load(files.length)}>{t('Show more')}</Button>}
        </main>
      </div>
      {over && <div className="drop">{t('Drop a Word, Excel, PowerPoint or CSV file to open it')}</div>}
      {removing && <Dialog title={t('Delete “{title}” for ever?', { title: removing.title })} onClose={() => setRemoving(null)}><p>{t('Its versions, pictures and comments are deleted too, for everyone it was shared with. This cannot be undone.')}</p>
        <footer><Button onClick={() => setRemoving(null)}>{t('Keep it')}</Button><Button look="danger" onClick={() => { const f = removing; setRemoving(null); void act(async () => { await api('DELETE', `/files/${f.id}`); await forget(f.id); }, t('Deleted.')); }}>{t('Delete for ever')}</Button></footer></Dialog>}
    </div>
  );
}
