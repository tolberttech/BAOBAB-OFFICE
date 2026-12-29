/** What every open file has around it, whatever its kind: opening, name, saving, people, versions. */
import { ArrowLeft, Cloud, CloudOff, Download, FileText, LoaderCircle, RotateCcw, Star, UserPlus } from 'lucide-react';
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { importNotes } from './actions.ts';
import { api, messageOf, request, type FileInfo, type User } from './api.ts';
import { Share } from './editor/Share.tsx';
import { locale, t, when } from './i18n.ts';
import { forget, local } from './local.ts';
import { go } from './router.ts';
import { DocSession, type SessionState } from './session.ts';
import { Avatar, Button, Dialog, download, IconButton, Popover, toast } from './ui/kit.tsx';

export const Splash = () => <div className="splash" aria-busy="true"><img src="/icon.svg" alt={t('Opening')} width="72" /></div>;
export const Sorry = ({ icon, title, children, more }: { icon: ReactNode; title: string; children: ReactNode; more?: ReactNode }) => <main className="sorry">{icon}<h1>{title}</h1><p>{children}</p>{more}<Button look="primary" onClick={() => go('/')}>{t('Go to Home')}</Button></main>;

/** Opens a file and shows it, or says why that is not possible. `rescue` saves this device's changes as a new file and gives its address. */
export function OpenFile({ file, rescue, children }: { file: string; rescue: (session: DocSession, title: string) => Promise<string>; children: (session: DocSession, state: SessionState) => ReactNode }) {
  const [session, setSession] = useState<DocSession | null>(null);
  useEffect(() => { const s = new DocSession(file); setSession(s); return () => { setSession(null); s.destroy(); }; }, [file]);
  return session ? <Opened session={session} rescue={rescue}>{children}</Opened> : <Splash />;
}
function Opened({ session, rescue, children }: { session: DocSession; rescue: (session: DocSession, title: string) => Promise<string>; children: (session: DocSession, state: SessionState) => ReactNode }) {
  const state = useSyncExternalStore(session.subscribe, session.snapshot);
  if (state.phase === 'loading') return <Splash />;
  if (state.phase === 'unavailable') return <Sorry icon={<CloudOff />} title={t('This file is not on this device yet')}>{t('Connect to the internet once to open it. After that it also works offline.')}</Sorry>;
  if ((state.phase === 'denied' || state.phase === 'deleted') && state.saved) return <Sorry icon={<FileText />} title={t('This file is not available')}>{t('It was deleted, or it is no longer shared with you. Ask its owner if you need it.')}</Sorry>;
  if (state.phase === 'ready') return children(session, state);
  // Access ended while this device still held changes nobody else has. They are offered back instead of being dropped.
  const keep = async () => { try { const path = await rescue(session, t('{title} (my changes)', { title: state.meta.title }).slice(0, 200)); await forget(session.file); go(path, true); } catch (e) { toast(messageOf(e), { error: true }); } };
  return <Sorry icon={<FileText />} title={t('You can no longer change this file')} more={<Button look="gold" onClick={keep}>{t('Keep my changes as a new file')}</Button>}>{t('This device has changes that were not sent before your access ended.')}</Sorry>;
}

/** The dark bar on top. `downloads` are the entries of the download menu. */
export function FileBar({ session, state, user, usual, downloads, making, extra, onShared }: { onShared?: () => void; session: DocSession; state: SessionState; user: User; usual: string; downloads: ReactNode; making: boolean; /** Buttons only this kind of file has. */ extra?: ReactNode }) {
  const { file } = session, { info, role, meta } = state, [starred, setStarred] = useState(info?.starred ?? false), [share, setShare] = useState(false);
  const star = async () => { setStarred(!starred); try { await api<FileInfo>('PATCH', `/files/${file}`, { starred: !starred }); } catch (e) { setStarred(starred); toast(messageOf(e), { error: true }); } };
  return (
    <header className="bar">
      <IconButton label={t('Home')} onClick={() => go('/')}><ArrowLeft /></IconButton>
      <Title value={meta.title} usual={usual} editable={role !== 'viewer'} onChange={(title) => session.setMeta({ title })} />
      <IconButton label={starred ? t('Remove star') : t('Star')} active={starred} className="star" onClick={star}><Star /></IconButton>
      <Saved state={state} />
      <span className="space" />
      <People session={session} me={user} />
      <Popover menu align="right" label={t('Download')} disabled={making} button={making ? <LoaderCircle className="spin" /> : <Download />}>{() => downloads}</Popover>
      {extra}
      <Button look="primary" icon={<UserPlus />} onClick={() => setShare(true)}>{t('Share')}</Button>
      {share && <Share target={{ file }} path={location.pathname} title={meta.title} user={user} role={role} onClose={() => { setShare(false); onShared?.(); }} />}
    </header>
  );
}
export const ReadingNotice = ({ info }: { info: FileInfo | null }) => <p className="notice reading">{info?.trashedAt ? t('This file is in the trash. Restore it from Home to make changes.') : t('You can read this file. Ask {name} if you need to change it.', { name: info?.owner ?? t('the owner') })}</p>;

/** What an import could not keep, shown once. */
export function ImportNotes({ file }: { file: string }) {
  const [notes, setNotes] = useState(() => importNotes.get(file) ?? null), close = () => { importNotes.delete(file); setNotes(null); };
  return notes && <Dialog title={t('Some parts were changed to open this file')} onClose={close}><ul className="warnings">{notes.map((w) => <li key={w.code}>{t(w.message)}</li>)}</ul><p>{t('The file you imported is kept unchanged. Find it under Download.')}</p><footer><Button look="primary" onClick={close}>{t('Continue')}</Button></footer></Dialog>;
}
export async function saveOriginal(file: string, info: FileInfo | null) {
  try {
    // Until it has been uploaded, the only copy is the one here.
    const d = await local(), waiting = await d.get('uploads', `${file}/original`), blob = waiting && (await d.get('blobs', waiting.hash))?.blob;
    if (waiting && blob) { download(blob, waiting.name); return; }
    download(await (await request('GET', `/files/${file}/original`)).blob(), info?.original ?? 'original');
  } catch (e) { toast(messageOf(e), { error: true }); }
}

export function Title({ value, usual, editable, onChange }: { value: string; usual: string; editable: boolean; onChange: (s: string) => void }) {
  const [text, setText] = useState(value), [editing, setEditing] = useState(false);
  useEffect(() => { if (!editing) setText(value); }, [value, editing]);
  return <input className="title" aria-label={t('Name of the file')} value={text} maxLength={200} readOnly={!editable} size={Math.min(40, Math.max(8, text.length))} onFocus={(e) => { setEditing(true); if (value === usual && editable) e.target.select(); }} onChange={(e) => setText(e.target.value)}
    onBlur={() => { setEditing(false); const next = text.trim(); if (next && next !== value) onChange(next); else setText(value); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setText(value); setTimeout(() => (document.activeElement as HTMLElement).blur()); } }} />;
}

function Saved({ state }: { state: SessionState }) {
  const { connected, saved, role, kept, full } = state;
  const text = role === 'viewer' ? (connected ? t('View only') : t('Offline')) : connected ? (saved ? t('Saved') : t('Saving…')) : saved ? t('Offline') : full ? t('This device is full. Not saved!') : kept ? t('Offline. Saved on this device') : t('Saving…');
  return <span className="saved" role="status" data-state={connected ? (saved ? 'saved' : 'saving') : 'offline'}>{connected ? <Cloud /> : <CloudOff />}<span>{text}</span></span>;
}

function People({ session, me }: { session: DocSession; me: User }) {
  const [names, setNames] = useState<{ name: string; color: string }[]>([]);
  useEffect(() => {
    const f = () => {
      const others = [...session.awareness.getStates()].filter(([id]) => id !== session.doc.clientID).map(([, s]) => s.user as { name?: unknown; color?: unknown } | undefined).filter((u) => typeof u?.name === 'string');
      setNames([...new Map(others.map((u) => [String(u!.name).slice(0, 100), { name: String(u!.name).slice(0, 100), color: /^#[0-9a-f]{6}$/i.test(String(u!.color)) ? String(u!.color) : '#1f4d8f' }])).values()]);
    };
    f(); session.awareness.on('change', f);
    return () => session.awareness.off('change', f);
  }, [session, me]);
  return <span className="people" role="group" aria-label={t('Also here')}>{names.slice(0, 5).map((n) => <Avatar key={n.name} {...n} />)}{names.length > 5 && <small>+{names.length - 5}</small>}</span>;
}

interface Version { id: string; name: string | null; at: string; by: string | null }
/** Earlier states of the file. `preview` draws one, `restore` puts it back as an ordinary change that everyone sees and that can be undone. */
export function Versions<T>({ session, editable, connected, preview, restore }: { session: DocSession; editable: boolean; connected: boolean; preview: (content: T) => ReactNode; restore: (content: T) => void }) {
  const [list, setList] = useState<Version[] | null>(null), [open, setOpen] = useState<{ version: Version; content: T } | null>(null), url = `/files/${session.file}/versions`;
  const load = useCallback(() => { api<Version[]>('GET', url).then(setList).catch(() => setList(null)); }, [url]);
  useEffect(load, [load, connected]);
  const look = async (v: Version) => { try { setOpen({ version: v, content: await api('GET', `${url}/${v.id}`) }); } catch (e) { toast(messageOf(e), { error: true }); } };
  const goBack = async ({ version, content }: NonNullable<typeof open>) => {
    try {
      if (!(await session.whenSaved(8000))) throw new Error(t('Wait until the file is saved, then try again.'));
      await api('POST', url, { name: t('Before going back to {date}', { date: new Date(version.at).toLocaleString(locale) }).slice(0, 100) });
      restore(content);
      setOpen(null); load(); toast(t('This is the file as it was. The later version is kept in the list.'));
    } catch (e) { toast(messageOf(e), { error: true }); }
  };
  if (!connected) return <p className="hint">{t('Versions are kept on the server. Connect to see them.')}</p>;
  return (
    <div className="versions">
      {editable && <form onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget, name = String(new FormData(f).get('name')); void (async () => { try { await session.whenSaved(8000); await api('POST', url, { name }); f.reset(); load(); toast(t('Version saved.')); } catch (err) { toast(messageOf(err), { error: true }); } })(); }}><label className="field">{t('Name this version')}<input name="name" required maxLength={100} placeholder={t('For example: sent to the board')} /></label><Button type="submit">{t('Save version')}</Button></form>}
      <ul>{list?.map((v) => <li key={v.id}><button type="button" onClick={() => look(v)}><b>{v.name ?? new Date(v.at).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}</b><small>{[v.name && when(v.at), v.by].filter(Boolean).join(' · ')}</small></button></li>)}</ul>
      {list && !list.length && <p className="hint">{t('Versions are saved by themselves while you work.')}</p>}
      {open && <Dialog wide title={open.version.name ?? new Date(open.version.at).toLocaleString(locale)} onClose={() => setOpen(null)}>{preview(open.content)}<footer><Button onClick={() => setOpen(null)}>{t('Close')}</Button>{editable && <Button look="primary" icon={<RotateCcw />} onClick={() => goBack(open)}>{t('Go back to this version')}</Button>}</footer></Dialog>}
    </div>
  );
}
