/** An uploaded file: looking at it, its versions, and for PDF files also changing them. */
import { ArrowLeft, Cloud, CloudOff, Download, FileSpreadsheet, FileText, FileUp, HardDriveDownload, History, LockKeyhole, Pencil, RotateCcw, ScanText, Star, UserPlus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { isOffice, officeBytes, pickFile, withPassword } from './actions.ts';
import { api, ApiError, messageOf, type FileInfo, type User } from './api.ts';
import { contentOf, hereOf, keepHere, lookOf, patchFile, replaceContent, upload } from './drive.ts';
import { Share } from './editor/Share.tsx';
import { folderPath, openUploaded } from './Files.tsx';
import { ReadingNotice, Sorry, Splash, Title } from './Frame.tsx';
import { size, t, when } from './i18n.ts';
import { keepInfo, local } from './local.ts';
import { outbox, uploads } from './outbox.ts';
import { go } from './router.ts';
import { PictureWords } from './ReadWords.tsx';
import { Shown } from './Shown.tsx';
import { Button, Dialog, download, IconButton, MenuItem, Popover, toast } from './ui/kit.tsx';

export default function Viewer({ file, user }: { file: string; user: User }) {
  const [info, setInfo] = useState<FileInfo | null>(null), [here, setHere] = useState<Blob | null>(null), [state, setState] = useState<'loading' | 'ready' | 'gone' | 'away'>('loading'), [online, setOnline] = useState(true), [kept, setKept] = useState(false), [share, setShare] = useState(false), [panel, setPanel] = useState(false), [version, setVersion] = useState(''), [dirty, setDirty] = useState(false), [leaving, setLeaving] = useState(false), [words, setWords] = useState(false);
  const moving = useSyncExternalStore(uploads.subscribe, uploads.list).find((m) => m.file === file), pending = useSyncExternalStore(outbox.subscribe, outbox.pending);
  const load = useCallback(async () => {
    const d = await local(); setKept(!!(await d.get('kept', file))); const waits = !!(await d.get('uploads', `${file}/content`)), known = await d.get('files', file);
    const show = async (f: FileInfo) => { setHere(await hereOf(f)); setInfo(f); setState(f.content || waits ? 'ready' : 'loading'); setVersion((v) => v || (f.content ?? 'waiting')); };
    if (known && (await hereOf(known))) await show(known);
    try { await show((await keepInfo([await api<FileInfo>('GET', `/files/${file}`)]))[0]!); setOnline(true); }
    catch (e) { const offline = e instanceof ApiError && e.offline; if (offline) { setOnline(false); setState((s) => (s === 'loading' ? 'away' : s)); } else if (!known || !(await d.get('creates', file))) setState('gone'); }
  }, [file]);
  useEffect(() => { void load(); const f = () => void load(); addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f); }; }, [load, pending]);
  useEffect(() => { if (info) document.title = `${info.title} · Baobab Drive`; }, [info]);
  const fail = (e: unknown) => toast(messageOf(e), { error: true }), run = async (work: () => Promise<unknown>, done?: string) => { try { await work(); if (done) toast(done); await load(); } catch (e) { fail(e); } };
  // A PDF is read again only for a new state from somewhere else, never for the one that was just saved here.
  const source = useMemo(() => ({ here, key: version }), [version]);
  if (state === 'loading' || (state === 'ready' && !info)) return <Splash />;
  if (state === 'gone') return <Sorry icon={<FileUp />} title={t('This file is not available')}>{t('It was deleted, or it is no longer shared with you. Ask its owner if you need it.')}</Sorry>;
  if (state === 'away' || !info) return <Sorry icon={<CloudOff />} title={t('This file is not on this device yet')}>{t('Connect to the internet to open it. Choose “Keep on this device” to have it here next time.')}</Sorry>;
  const home = info.folder ? folderPath(info.folder) : '/mine';
  const name = info.name ?? info.title, edit = info.role !== 'viewer' && !info.trashedAt, away = !!moving && moving.state !== 'done';
  const save = async () => { try { if (here) download(here, info.title); else { const a = document.createElement('a'); a.href = `/api/files/${file}/content`; a.download = ''; a.click(); } } catch (e) { fail(e); } };
  const end = /\.(docx|xlsx|pptx|pdf)$/i.exec(name)?.[1]?.toLowerCase(), guarded = () => { const save: Parameters<typeof withPassword>[1] = async (seal) => { const b = here ?? await contentOf(info); if (!b) throw new Error(t('Connect to the internet to open it. Choose “Keep on this device” to have it here next time.')); const inside = await officeBytes(new File([b], name)); if (inside) download(new Blob([await seal(inside) as Uint8Array<ArrayBuffer>], { type: b.type }), info.title); }; void withPassword(end === 'pdf' ? null : { name, save }, end === 'pdf' ? save : null); };
  const renew = async () => { const f = await pickFile(name.includes('.') ? `.${name.split('.').at(-1)}` : ''); if (f) await run(async () => { await replaceContent(info, f, f.name); setVersion(crypto.randomUUID()); }, t('The new version is being sent. The one before it is kept.')); };
  return (
    <div className="viewer">
      <header className="bar"><IconButton label={t('Back to the files')} onClick={() => (dirty ? setLeaving(true) : go(home))}><ArrowLeft /></IconButton><Title value={info.title} usual="" editable={edit && online} onChange={(title) => void run(() => patchFile(file, { title }))} />
        <IconButton label={info.starred ? t('Remove star') : t('Star')} active={info.starred} className="star" onClick={() => void run(() => patchFile(file, { starred: !info.starred }))}><Star /></IconButton>
        <span className="saved" role="status" data-state={dirty ? 'saving' : away || !online ? 'offline' : 'saved'}>{dirty || away || !online ? <CloudOff /> : <Cloud />}<span>{dirty ? t('Not saved yet') : away ? (moving.state === 'failed' ? t(moving.message ?? '') : online ? t('Sending…') : t('Offline. Saved on this device')) : online ? t('Saved') : t('Offline')}</span></span><span className="space" />
        {isOffice(name) && <Button look="gold" icon={<Pencil />} onClick={() => void openUploaded(user, info).catch(fail)}>{t('Open to edit')}</Button>}
        {lookOf(name) === 'pdf' && <Popover menu align="right" className="as-other" label={t('Edit as…')} button={<><Pencil /><span>{t('Edit as…')}</span></>}>{(close) => ([['Edit as a document', 'All words, with headings, lists, tables and pictures', FileText], ['Edit as a spreadsheet', 'Only the tables, to sort and calculate with', FileSpreadsheet]] as const).map(([label, says, Icon], k) => <MenuItem key={label} icon={<Icon />} onClick={() => { close(); if (dirty) toast(t('Save your changes to the PDF first.')); else void openUploaded(user, info, k > 0).catch(fail); }}><b>{t(label)}</b><small>{t(says)}</small></MenuItem>)}</Popover>}
        {lookOf(name) === 'picture' && <IconButton label={t('Words in this picture')} onClick={() => setWords(true)}><ScanText /></IconButton>}<IconButton label={t('Keep on this device')} active={kept} onClick={() => void run(() => keepHere(info, !kept), kept ? t('No longer kept on this device.') : t('Kept on this device. It opens without a connection.'))}><HardDriveDownload /></IconButton><IconButton label={t('Versions')} active={panel} onClick={() => setPanel(!panel)}><History /></IconButton><IconButton label={t('Download')} onClick={() => void save()}><Download /></IconButton>{end && !dirty && <IconButton label={t('Locked with a password…')} onClick={guarded}><LockKeyhole /></IconButton>}<Button look="primary" icon={<UserPlus />} onClick={() => setShare(true)}>{t('Share')}</Button></header>
      {!edit && <ReadingNotice info={info} />}
      <div className="viewer-body"><main><Shown key={source.key} name={name} size={info.size ?? 0} url={`/api/files/${file}/content?show`} here={source.here} load={() => contentOf(info)} onDownload={() => void save()}
        pdf={{ editable: edit, by: user.name, onDirty: setDirty, onSave: async (b) => { await replaceContent(info, new Blob([b as Uint8Array<ArrayBuffer>], { type: 'application/pdf' })); await load(); }, onTake: async (b, what) => { await upload(user.name, [{ file: new File([b as Uint8Array<ArrayBuffer>], `${info.title.replace(/\.pdf$/i, '')} (${what === 'black' ? t('blacked out') : t('pages')}).pdf`, { type: 'application/pdf' }), path: [] }], info.folder ?? null); toast(what === 'black' ? t('Done: “{name}” is next to this one. Nothing is left under its black places.', { name: `${info.title.replace(/\.pdf$/i, '')} (${t('blacked out')}).pdf` }) : t('The chosen pages are a new file now, next to this one.')); } }}>
        {isOffice(name) && <Button look="gold" icon={<Pencil />} onClick={() => void openUploaded(user, info).catch(fail)}>{t('Open to edit')}</Button>}</Shown></main>
        {panel && <aside className="side-panel" aria-label={t('Versions')}><h2>{t('Versions')}</h2>{edit && <Button icon={<FileUp />} onClick={() => void renew()}>{t('Upload a new version')}</Button>}{online ? <History2 file={file} now={info.content ?? ''} edit={edit} onUse={(id) => void run(async () => { await api('POST', `/files/${file}/uploads/${id}/use`); await load(); setVersion(crypto.randomUUID()); }, t('This is the file as it was. The later version is kept in the list.'))} /> : <p className="hint">{t('Versions are kept on the server. Connect to see them.')}</p>}</aside>}</div>
      {leaving && <Dialog title={t('Leave without saving?')} onClose={() => setLeaving(false)}><p>{t('Your changes to this PDF are not saved yet.')}</p><footer><Button look="danger" onClick={() => go(home)}>{t('Leave and lose them')}</Button><Button look="primary" onClick={() => setLeaving(false)}>{t('Stay')}</Button></footer></Dialog>}
      {words && <PictureWords load={() => (here ? Promise.resolve(here) : contentOf(info))} name={info.title} user={user} folder={info.folder ?? null} onClose={() => setWords(false)} />}
      {share && <Share target={{ file }} path={`/f/${file}`} title={info.title} user={user} role={info.role} onClose={() => { setShare(false); void load(); }} />}
    </div>
  );
}
interface Sent { id: string; name: string; size: number; at: string; by: string | null; now: boolean }
function History2({ file, now, edit, onUse }: { file: string; now: string; edit: boolean; onUse: (id: string) => void }) {
  const [list, setList] = useState<Sent[] | null>(null); useEffect(() => { api<Sent[]>('GET', `/files/${file}/uploads`).then(setList).catch(() => setList(null)); }, [file, now]);
  return <ul className="sent">{list?.map((v) => <li key={v.id}><span><b>{v.now ? t('Now') : when(v.at)}</b><small>{[v.by, size(v.size), v.now && when(v.at)].filter(Boolean).join(' · ')}</small></span><IconButton label={t('Download this version')} onClick={() => { const a = document.createElement('a'); a.href = `/api/files/${file}/content?upload=${v.id}`; a.download = ''; a.click(); }}><Download /></IconButton>{!v.now && edit && <IconButton label={t('Go back to this version')} onClick={() => onUse(v.id)}><RotateCcw /></IconButton>}</li>)}</ul>;
}
