/** The list of files and folders: open, choose several, sort, move, share, download. */
import { ArrowDown, ChevronRight, CloudOff, Copy, Files as Files2, Download, Ellipsis, ExternalLink, File as FileIcon, FileArchive, FileImage, FileMusic, FileSpreadsheet, FileText, FileVideo, Folder as FolderIcon, FolderInput, FolderPlus, FolderSymlink, HardDriveDownload, LayoutGrid, Link, List, ListChecks, NotebookText, SquareKanban, LogOut, Pencil, Presentation, RotateCcw, Star, Trash2, Upload, UserPlus, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, lazy, Suspense } from 'react';
import { api, ApiError, messageOf, pathOf, type FileInfo, type Folder, type User, type View } from './api.ts';
import { canEdit, importFile, isOffice } from './actions.ts';
import { contentOf, createFolder, keepHere, known, lookOf, patchFile, patchFolder, pickFiles, refreshFolders, removeFile, renameFile, renewKept, upload, type Listing } from './drive.ts';
import { size, t, when } from './i18n.ts';
import { forget, keepInfo, local } from './local.ts';
import { stopUpload, uploads } from './outbox.ts';
import { go } from './router.ts';
import { Button, Dialog, Field, IconButton, MenuItem, Popover, toast } from './ui/kit.tsx';
/** Comes when it is opened, so that the first page stays light. */
const Share = lazy(() => import('./editor/Share.tsx').then((m) => ({ default: m.Share })));

/** Only files of one kind. */
export const ONLY = [['document', 'Documents'], ['spreadsheet', 'Spreadsheets'], ['presentation', 'Presentations'], ['form', 'Forms'], ['plan', 'Plans'], ['notebook', 'Notebooks'], ['pdf', 'PDF files'], ['other', 'Other uploads']] as const;
export type Only = (typeof ONLY)[number][0] | '';
const isOf = (f: FileInfo, only: Only) => !only || (f.kind === 'file' ? only === (/\.pdf$/i.test(f.name ?? f.title) ? 'pdf' : 'other') : f.kind === only);
/** When a file was last opened or changed, whichever is later. */
const lately = (f: FileInfo) => (f.openedAt && f.openedAt > f.updatedAt ? f.openedAt : f.updatedAt);
/** The part of a list a day belongs to. */
function span(date: string): string { const day = new Date(); day.setHours(0, 0, 0, 0); const n = Math.ceil((+day - +new Date(date)) / 86_400_000); return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 7 ? 'The last seven days' : n < 31 ? 'The last month' : 'Longer ago'; }
export type Sort = 'updated' | 'name' | 'size';
type Thing = { key: string; file: FileInfo; folder?: undefined } | { key: string; folder: Folder; file?: undefined };
const DRAG = 'application/x-baobab-files', plainClick = (e: React.MouseEvent) => !e.ctrlKey && !e.metaKey && !e.shiftKey;
export const folderPath = (id: string | null) => (id ? `/folder/${id}` : '/mine');
const remembered = <T extends string>(key: string, or: T) => (localStorage.getItem(key) as T | null) ?? or;

export function useFiles(view: View, at: string | null) {
  const [sort, setSort] = useState<Sort>(() => remembered('baobab-sort', 'updated')), [only, setOnly] = useState<Only>(''), [state, setState] = useState<Listing & { loaded: boolean; offline: boolean; gone: boolean; waiting: Set<string>; kept: Set<string> }>({ files: [], folders: [], path: [], folder: null, more: false, loaded: false, offline: false, gone: false, waiting: new Set(), kept: new Set() });
  const load = useCallback(async (offset = 0) => {
    const d = await local(), browse = view === 'mine';
    const [all, unsent, creates, kept, content] = await Promise.all([d.getAll('files'), d.getAllKeys('unsent'), d.getAllKeys('creates'), d.getAllKeys('kept'), d.getAll('uploads')]), waiting = new Set([...unsent, ...creates, ...content.map((u) => u.file)]), marks = { waiting, kept: new Set(kept) };
    const fits = (f: FileInfo) => isOf(f, only) && (view === 'trash' ? !!f.trashedAt : !f.trashedAt && (view === 'recent' || (browse ? (f.folder ?? null) === at && (at !== null || f.role === 'owner') : view === 'shared' ? f.role !== 'owner' : f.starred)));
    const by = (f: FileInfo) => (view === 'recent' ? lately(f) : f.updatedAt);
    const order = (a: FileInfo, b: FileInfo) => (browse && sort === 'name' ? a.title.localeCompare(b.title) : browse && sort === 'size' ? (b.size ?? -1) - (a.size ?? -1) : by(b).localeCompare(by(a)));
    const here = all.filter(fits).sort(order), tree = browse ? await known(at) : { folders: [], path: [], folder: null };
    // Show what is on the device at once; the server's list replaces it when it arrives.
    if (!offset) setState((s) => (s.loaded ? { ...s, ...marks } : { files: here, ...tree, more: false, loaded: here.length + tree.folders.length > 0, offline: false, gone: false, ...marks }));
    try {
      const got = await api<Listing>('GET', `/files?view=${view}&offset=${offset}${only && `&only=${only}`}${browse ? `&folder=${at ?? 'top'}&sort=${sort}` : ''}`);
      got.files = await keepInfo(got.files);
      const fresh = here.filter((f) => creates.includes(f.id) && !got.files.some((g) => g.id === f.id));
      setState((s) => ({ files: [...(offset ? s.files : fresh), ...got.files], folders: offset ? s.folders : got.folders, path: offset ? s.path : got.path ?? [], folder: offset ? s.folder : got.folder ?? null, more: got.more, loaded: true, offline: false, gone: false, ...marks }));
      if (!offset) { void refreshFolders().catch(() => {}); void renewKept(got.files); }
    } catch (e) {
      const offline = e instanceof ApiError && e.offline, gone = e instanceof ApiError && e.status === 404 && at !== null;
      if (!offline && !gone) toast(messageOf(e), { error: true });
      if (!offset) setState({ files: gone ? [] : here, ...(gone ? { folders: [], path: [], folder: null } : tree), more: false, loaded: true, offline, gone, ...marks });
    }
  }, [view, at, sort, only]);
  useEffect(() => {
    setState((s) => ({ ...s, loaded: false, files: [], folders: [], path: [], folder: null })); void load();
    const again = () => { if (document.visibilityState === 'visible') void load(); };
    addEventListener('online', again); addEventListener('focus', again);
    const timer = setInterval(again, 60_000);
    return () => { clearInterval(timer); removeEventListener('online', again); removeEventListener('focus', again); };
  }, [load]);
  return { ...state, load, only, setOnly, sort, setSort: (s: Sort) => { localStorage.setItem('baobab-sort', s); setSort(s); } };
}

export function KindIcon({ file }: { file: Pick<FileInfo, 'kind' | 'title'> & { name?: string | null } }) {
  if (file.kind === 'spreadsheet') return <FileSpreadsheet className="kind sheet" aria-label={t('Spreadsheet')} />;
  if (file.kind === 'presentation') return <Presentation className="kind deck" aria-label={t('Presentation')} />;
  if (file.kind === 'form') return <ListChecks className="kind forms-kind" aria-label={t('Form')} />;
  if (file.kind === 'notebook') return <NotebookText className="kind note-kind" aria-label={t('Notebook')} />;
  if (file.kind === 'plan') return <SquareKanban className="kind plan-kind" aria-label={t('Plan')} />;
  if (file.kind === 'document') return <FileText className="kind" aria-label={t('Document')} />;
  const look = lookOf(file.name ?? file.title);
  return { picture: <FileImage className="kind picture" aria-label={t('Picture')} />, film: <FileVideo className="kind film" aria-label={t('Video')} />, sound: <FileMusic className="kind film" aria-label={t('Sound')} />, pdf: <FileText className="kind pdf" aria-label="PDF" />, text: <FileText className="kind other" aria-label={t('Text')} />, office: <FileIcon className="kind" aria-label={t('Office file')} />, packed: <FileArchive className="kind other" aria-label={t('Packed files')} />, other: <FileIcon className="kind other" aria-label={t('File')} /> }[look];
}

type Doing = { what: 'share' | 'rename'; thing: Thing } | { what: 'move'; things: Thing[] } | { what: 'delete'; things: Thing[] } | { what: 'folder' } | { what: 'empty' };

export function Files({ user, view, at, label, empty, icon, listing }: { user: User; view: View; at: string | null; label: string; empty: string; icon: ReactNode; listing: ReturnType<typeof useFiles> }) {
  const { files, folders, path, folder, more, loaded, gone, waiting, kept, load, sort, setSort, only, setOnly } = listing, browse = view === 'mine';
  const [grid, setGrid] = useState(() => remembered<'list' | 'grid'>('baobab-look', 'list') === 'grid'), [picked, setPicked] = useState<Set<string>>(new Set()), [doing, setDoing] = useState<Doing | null>(null), [target, setTarget] = useState<string | null>(null), [joining, setJoining] = useState(false), last = useRef<string | null>(null), list = useRef<HTMLUListElement>(null);
  const things = useMemo<Thing[]>(() => [...folders.map((f) => ({ key: `d:${f.id}`, folder: f })), ...files.map((f) => ({ key: `f:${f.id}`, file: f }))], [files, folders]), chosen = things.filter((x) => picked.has(x.key));
  useEffect(() => { setPicked(new Set()); }, [view, at]);
  const mayAdd = browse && !gone && (!at || (folder !== null && folder.role !== 'viewer'));

  const act = async (work: () => Promise<unknown>, done?: string) => { try { await work(); if (done) toast(done); } catch (e) { toast(messageOf(e), { error: true }); } finally { await load(); } };
  const open = (x: Thing) => go(x.folder ? folderPath(x.folder.id) : pathOf(x.file));
  const pick = (x: Thing, range: boolean) => {
    const from = things.findIndex((y) => y.key === last.current), to = things.indexOf(x), on = !picked.has(x.key), next = new Set(picked);
    for (const y of range && from >= 0 ? things.slice(Math.min(from, to), Math.max(from, to) + 1) : [x]) if (on) next.add(y.key); else next.delete(y.key); last.current = x.key; setPicked(next);
  };
  const patch = async (some: Thing[], body: { trashed?: boolean; starred?: boolean }) => { for (const x of some) if (x.folder) { if (body.trashed !== undefined) await patchFolder(x.folder.id, body); } else await patchFile(x.file.id, body); };
  const trash = (some: Thing[]) => { const own = some.filter((x) => (x.file ?? x.folder)!.role === 'owner'); if (!own.length) { toast(t('Only the owner of a file can move it to the trash.'), { error: true }); return; } setPicked(new Set()); void act(async () => { await patch(own, { trashed: true }); toast(own.length === 1 ? t('Moved to the trash.') : t('{n} moved to the trash.', { n: own.length }), { action: { label: t('Undo'), run: () => void act(() => patch(own, { trashed: false })) } }); }); };
  const move = (some: Thing[], into: string | null) => {
    const back = some.map((x) => [x, x.folder ? x.folder.parent : x.file.folder ?? null] as const).filter(([x, from]) => from !== into && x.folder?.id !== into); setPicked(new Set()); if (!back.length) return;
    const put = async (x: Thing, to: string | null) => { if (x.folder) await patchFolder(x.folder.id, { parent: to }); else await patchFile(x.file.id, { folder: to }); };
    void act(async () => { for (const [x] of back) await put(x, into); toast(t('Moved.'), { action: { label: t('Undo'), run: () => void act(async () => { for (const [x, from] of back) await put(x, from); }) } }); });
  };
  const zip = (some: Thing[]) => { const f = some.filter((x) => x.file).map((x) => x.file!.id), d = some.filter((x) => x.folder).map((x) => x.folder!.id), a = document.createElement('a'); a.href = f.length === 1 && !d.length && some[0]!.file!.kind === 'file' ? `/api/files/${f[0]}/content` : `/api/zip?files=${f.join()}&folders=${d.join()}`; a.download = ''; a.click(); };
  const keep = (f: FileInfo, on: boolean) => act(() => keepHere(f, on), on ? t('Kept on this device. It opens without a connection.') : t('No longer kept on this device.'));
  const leaveFile = (f: FileInfo) => act(async () => { await api('DELETE', `/files/${f.id}/people/${user.id}`); await forget(f.id); });
  const canJoin = (some: Thing[]) => some.length > 0 && some.every((x) => x.file?.kind === 'file' && ['pdf', 'picture'].includes(lookOf(x.file.name ?? x.file.title))) && (some.length > 1 || lookOf(some[0]!.file!.name ?? some[0]!.file!.title) === 'picture');
  const join = (some: Thing[]) => { if (joining) return; setJoining(true); return act(async () => {
    const { joinPdfs } = await import('./pdf/edit.ts'), parts = [];
    for (const x of some) { const blob = await contentOf(x.file!); if (!blob) throw new Error(t('This file has not been uploaded completely yet.')); const pdf = lookOf(x.file!.name ?? x.file!.title) === 'pdf'; parts.push(pdf ? { type: 'pdf' as const, bytes: new Uint8Array(await blob.arrayBuffer()) } : { type: 'picture' as const, bytes: await upright(blob) }); }
    const name = `${some[0]!.file!.title.replace(/\.[a-z0-9]{1,8}$/i, '')}${some.length > 1 ? ` + ${some.length - 1}` : ''}.pdf`; await upload(user.name, [{ file: new File([await joinPdfs(parts) as Uint8Array<ArrayBuffer>], name, { type: 'application/pdf' }), path: [] }], mayAdd ? at : null); setPicked(new Set());
  }, t('Made. The new PDF is in the list.')).finally(() => setJoining(false)); };
  const add = async (whole: boolean) => { const some = await pickFiles(whole); if (some.length) await act(() => upload(user.name, some, at)); };

  const dropOn = (id: string | null, name: string) => ({
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); e.stopPropagation(); setTarget(name); } }, onDragLeave: () => setTarget(null),
    onDrop: (e: React.DragEvent) => { const data = e.dataTransfer.getData(DRAG); if (!data) return; e.preventDefault(); e.stopPropagation(); setTarget(null); const keys = new Set(data.split(',')); move(things.filter((x) => keys.has(x.key)), id); },
  });
  const key = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input:not([type=checkbox]), .panel')) return; const li = (e.target as HTMLElement).closest('li'), x = things.find((y) => y.key === li?.dataset.key), links = [...(list.current?.querySelectorAll<HTMLElement>('a') ?? [])], step = (by: number) => { e.preventDefault(); links[Math.max(0, Math.min(links.length - 1, links.findIndex((a) => li?.contains(a)) + by))]?.focus(); };
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); setPicked(new Set(things.map((y) => y.key))); }
    else if (e.key === 'Escape' && picked.size) setPicked(new Set()); else if (e.key === 'ArrowDown') step(grid ? 3 : 1); else if (e.key === 'ArrowUp') step(grid ? -3 : -1); else if (grid && e.key === 'ArrowRight') step(1); else if (grid && e.key === 'ArrowLeft') step(-1);
    else if (x && e.key === ' ' && (e.target as HTMLElement).tagName === 'A') { e.preventDefault(); pick(x, e.shiftKey); }
    else if (x && e.key === 'F2' && view !== 'trash' && (x.file ?? x.folder)!.role !== 'viewer') { e.preventDefault(); setDoing({ what: 'rename', thing: x }); }
    else if (x && e.key === 'Delete') { e.preventDefault(); const some = picked.has(x.key) ? chosen : [x]; if (view === 'trash') setDoing({ what: 'delete', things: some }); else trash(some); }
  };

  const items = (x: Thing): ReactNode => {
    const role = (x.file ?? x.folder)!.role;
    if (view === 'trash') return <><MenuItem icon={<RotateCcw />} onClick={() => act(() => patch([x], { trashed: false }), t('Restored.'))}>{t('Restore')}</MenuItem><MenuItem icon={<Trash2 />} onClick={() => setDoing({ what: 'delete', things: [x] })}>{t('Delete for ever')}</MenuItem></>;
    return <>
      <MenuItem icon={<ExternalLink />} onClick={() => window.open(x.folder ? folderPath(x.folder.id) : pathOf(x.file), '_blank')}>{t('Open in a new tab')}</MenuItem>
      {x.file?.kind === 'file' && canEdit(x.file.name ?? x.file.title) && <MenuItem icon={<FileText />} onClick={() => act(() => openUploaded(user, x.file!))}>{t(isOffice(x.file.name ?? x.file.title) ? 'Open to edit' : 'Edit as a document')}</MenuItem>}
      {x.file?.kind === 'file' && /\.pdf$/i.test(x.file.name ?? x.file.title) && <MenuItem icon={<FileSpreadsheet />} onClick={() => act(() => openUploaded(user, x.file!, true))}>{t('Edit as a spreadsheet')}</MenuItem>}
      <MenuItem icon={<UserPlus />} onClick={() => setDoing({ what: 'share', thing: x })}>{t('Share')}</MenuItem>
      <hr />
      {role !== 'viewer' && <MenuItem icon={<Pencil />} hint="F2" onClick={() => setDoing({ what: 'rename', thing: x })}>{t('Rename')}</MenuItem>}
      {role !== 'viewer' && <MenuItem icon={<FolderInput />} onClick={() => setDoing({ what: 'move', things: [x] })}>{t('Move to…')}</MenuItem>}
      {x.file && <MenuItem icon={<Copy />} onClick={() => act(() => api('POST', `/files/${x.file!.id}/copy`), t('Copied.'))}>{t('Make a copy')}</MenuItem>}
      <MenuItem icon={<Download />} onClick={() => zip([x])}>{x.folder ? t('Download as a zip file') : t('Download')}</MenuItem>
      {x.file && (kept.has(x.file.id) ? <MenuItem icon={<CloudOff />} onClick={() => keep(x.file!, false)}>{t('Do not keep on this device')}</MenuItem> : <MenuItem icon={<HardDriveDownload />} onClick={() => keep(x.file!, true)}>{t('Keep on this device')}</MenuItem>)}
      <hr />
      {role === 'owner' ? <MenuItem icon={<Trash2 />} hint="Del" onClick={() => trash([x])}>{t('Move to trash')}</MenuItem>
        : (!browse || !at) && <MenuItem icon={<LogOut />} onClick={() => (x.file ? leaveFile(x.file) : act(() => api('DELETE', `/folders/${x.folder!.id}/people/${user.id}`)))}>{t('Remove from my list')}</MenuItem>}
    </>;
  };
  // Lists by date say from when on the next files are.
  const spans = view !== 'trash' && !(browse && sort !== 'updated') ? files.map((f) => span(view === 'recent' ? lately(f) : f.updatedAt)) : [], parted = new Set(spans).size > 1;
  const row = (x: Thing, n: number) => {
    const f = x.file, d = x.folder, title = f?.title ?? d!.name, on = picked.has(x.key), href = d ? folderPath(d.id) : pathOf(f!), owner = (f ?? d)!.role === 'owner', shared = (f ?? d)!.shared;
    const small = f?.kind === 'file' && lookOf(f.name ?? f.title) === 'picture' && f.content && (f.size ?? 0) < 400_000;
    const at0 = n - folders.length, starts = parted && at0 >= 0 && spans[at0] !== spans[at0 - 1] ? t(spans[at0]!) : undefined;
    return (
      <li key={x.key} data-key={x.key} data-span={starts} className={`${on ? 'picked' : ''}${target === x.key ? ' target' : ''}`} {...(d && d.role !== 'viewer' && view !== 'trash' ? dropOn(d.id, x.key) : {})} onContextMenu={(e) => { if ((e.target as HTMLElement).closest('.panel')) return; e.preventDefault(); e.currentTarget.querySelector<HTMLElement>('.popover-button')?.click(); }}
        onDragStart={(e) => { if (view === 'trash') return; const keys = on ? [...picked] : [x.key]; e.dataTransfer.setData(DRAG, keys.join()); e.dataTransfer.effectAllowed = 'copyMove'; }}>
        <input type="checkbox" className="pick" checked={on} aria-label={t('Choose {title}', { title })} onChange={(e) => pick(x, (e.nativeEvent as MouseEvent).shiftKey)} />
        <a href={href} onClick={(e) => { if (view === 'trash' && d) { e.preventDefault(); return; } if (plainClick(e)) { e.preventDefault(); open(x); } }}>
          {grid && <span className="cover" aria-hidden="true">{small ? <img src={`/api/files/${f.id}/content?show`} alt="" loading="lazy" draggable={false} /> : d ? <FolderIcon /> : f!.kind !== 'file' && f!.preview.trim() ? <><span className="sheet-of-paper">{f!.preview}</span><KindIcon file={f!} /></> : <KindIcon file={f!} />}</span>}
          {!grid && (d ? <FolderIcon className="kind folder" aria-label={t('Folder')} /> : <KindIcon file={f!} />)}
          <span className="name"><b>{title}</b>{!grid && f && <small>{f.kind === 'file' ? size(f.size ?? 0) : f.preview.replace(/\s+/g, ' ') || t('Empty')}</small>}</span>
          <span className="by">{(f ?? d)!.linked && <Link aria-label={t('Has a link')} />}{owner ? (shared ? t('Shared by me') : t('Only me')) : (f ?? d)!.owner}</span>
          <span className="date">{f && kept.has(f.id) && <HardDriveDownload aria-label={t('Kept on this device')} />}{f && waiting.has(f.id) ? t('Not sent yet') : view === 'recent' && f && lately(f) !== f.updatedAt && Date.parse(lately(f)) - Date.parse(f.updatedAt) > 60_000 ? `${t('Opened')} · ${when(lately(f))}` : when((f ?? d)!.trashedAt ?? (f ?? d)!.updatedAt)}</span>
        </a>
        {d && view !== 'trash' && <span className="no-star" />}{f && view !== 'trash' && <IconButton label={f.starred ? t('Remove star') : t('Star')} active={f.starred} className="star" onClick={() => act(() => patchFile(f.id, { starred: !f.starred }))}><Star /></IconButton>}
        <Popover menu align="right" label={t('More for {title}', { title })} button={<Ellipsis />}>{() => items(x)}</Popover>
      </li>
    );
  };

  const steps = path.length ? path : folder ? [{ id: folder.id, name: folder.name }] : [], foreign = !!at && folder?.role !== 'owner' && !!folder;
  return (
    <div className="drive" onKeyDown={key}>
      <header className="heading">
        {at ? <nav className="path" aria-label={t('Where you are')}><a href={foreign ? '/shared' : '/mine'} className={target === 'top' ? 'target' : ''} {...(foreign ? {} : dropOn(null, 'top'))} onClick={(e) => { if (plainClick(e)) { e.preventDefault(); go(foreign ? '/shared' : '/mine'); } }}>{foreign ? t('Shared with me') : t('My files')}</a>
          {steps.map((s, n) => <span key={s.id}><ChevronRight aria-hidden="true" />{n === steps.length - 1 ? <h1>{s.name}</h1> : <a href={folderPath(s.id)} className={target === s.id ? 'target' : ''} {...dropOn(s.id, s.id)} onClick={(e) => { if (plainClick(e)) { e.preventDefault(); go(folderPath(s.id)); } }}>{s.name}</a>}</span>)}{folder && <IconButton label={t('Share this folder')} onClick={() => setDoing({ what: 'share', thing: { key: `d:${folder.id}`, folder } })}><UserPlus /></IconButton>}</nav> : <h1>{label}</h1>}
        <span className="space" />
        {(files.length > 1 || only) && <select className="only" aria-label={t('Kind of file')} value={only} data-on={!!only || undefined} onChange={(e) => { setPicked(new Set()); setOnly(e.target.value as Only); }}><option value="">{t('All files')}</option>{ONLY.map(([k, name]) => <option key={k} value={k}>{t(name)}</option>)}</select>}
        {mayAdd && <><Button icon={<FolderPlus />} onClick={() => setDoing({ what: 'folder' })}>{t('New folder')}</Button>
          <Popover menu align="right" className="button" label={t('Upload')} button={<><Upload />{t('Upload')}</>}>{() => <><MenuItem icon={<Upload />} onClick={() => add(false)}>{t('Files')}</MenuItem><MenuItem icon={<FolderInput />} onClick={() => add(true)}>{t('A whole folder')}</MenuItem></>}</Popover></>}
        {view === 'trash' && things.length > 0 && <Button icon={<Trash2 />} onClick={() => setDoing({ what: 'empty' })}>{t('Empty the trash')}</Button>}
        <IconButton label={grid ? t('Show as a list') : t('Show as pictures')} onClick={() => { localStorage.setItem('baobab-look', grid ? 'list' : 'grid'); setGrid(!grid); }}>{grid ? <List /> : <LayoutGrid />}</IconButton>
      </header>
      {chosen.length > 0 ? (
        <div className="chosen-bar" role="toolbar" aria-label={t('For the chosen files')}><IconButton label={t('Choose nothing')} onClick={() => setPicked(new Set())}><X /></IconButton><b role="status">{chosen.length === 1 ? t('1 chosen') : t('{n} chosen', { n: chosen.length })}</b>
          {view === 'trash' ? <><Button look="quiet" icon={<RotateCcw />} onClick={() => { setPicked(new Set()); void act(() => patch(chosen, { trashed: false }), t('Restored.')); }}>{t('Restore')}</Button><Button look="quiet" icon={<Trash2 />} onClick={() => setDoing({ what: 'delete', things: chosen })}>{t('Delete for ever')}</Button></> : <>
            <Button look="quiet" icon={<FolderInput />} onClick={() => setDoing({ what: 'move', things: chosen })}>{t('Move')}</Button><Button look="quiet" icon={<Download />} onClick={() => zip(chosen)}>{t('Download')}</Button>{canJoin(chosen) && <Button look="quiet" icon={<Files2 />} aria-disabled={joining || undefined} aria-live="polite" onClick={() => void join(chosen)}>{joining ? t('Making the PDF…') : chosen.length > 1 ? t('Join as one PDF') : t('Make a PDF')}</Button>}<Button look="quiet" icon={<Star />} onClick={() => { setPicked(new Set()); void act(() => patch(chosen, { starred: true })); }}>{t('Star')}</Button><Button look="quiet" icon={<Trash2 />} onClick={() => trash(chosen)}>{t('Trash')}</Button></>}</div>
      ) : browse && things.length > 1 && <div className="sorting" role="group" aria-label={t('Sort by')}>{([['name', t('Name')], ['updated', t('Last changed')], ['size', t('Size')]] as [Sort, string][]).map(([s, name]) => <button key={s} type="button" aria-pressed={sort === s} onClick={() => setSort(s)}>{name}{sort === s && <ArrowDown />}</button>)}</div>}
      {gone && <div className="empty"><FolderSymlink /><p>{t('This folder does not exist, or it is no longer shared with you.')}</p></div>}
      {loaded && !gone && !things.length && <div className="empty">{at ? <FolderIcon /> : icon}<p>{only ? t('There is no file of this kind here.') : at ? t('This folder is empty.') : empty}</p>{only && <Button onClick={() => setOnly('')}>{t('Show all files')}</Button>}{mayAdd && !only && <p>{t('Drop files here to upload them.')}</p>}</div>}
      <ul ref={list} className={grid ? 'files as-grid' : 'files'} aria-busy={!loaded}>{things.map(row)}</ul>
      {more && <Button onClick={() => load(files.length)}>{t('Show more')}</Button>}

      {doing?.what === 'share' && <Suspense fallback={null}><Share target={doing.thing.folder ? { folder: doing.thing.folder.id } : { file: doing.thing.file.id }} path={doing.thing.folder ? folderPath(doing.thing.folder.id) : pathOf(doing.thing.file)} title={doing.thing.folder?.name ?? doing.thing.file!.title} role={(doing.thing.folder ?? doing.thing.file)!.role} user={user} onClose={() => { setDoing(null); void load(); }} /></Suspense>}
      {doing?.what === 'rename' && <NameDialog title={t('Rename')} value={doing.thing.folder?.name ?? doing.thing.file!.title} button={t('Rename')} onClose={() => setDoing(null)} onName={(name) => act(() => (doing.thing.folder ? patchFolder(doing.thing.folder.id, { name }) : renameFile(doing.thing.file, name)))} />}
      {doing?.what === 'folder' && <NameDialog title={t('New folder')} value="" button={t('Make folder')} onClose={() => setDoing(null)} onName={(name) => act(() => createFolder(name, at))} />}
      {doing?.what === 'move' && <MoveDialog things={doing.things} at={at} onClose={() => setDoing(null)} onMove={(into) => { setDoing(null); move(doing.things, into); }} />}
      {doing?.what === 'delete' && <Dialog title={doing.things.length === 1 ? t('Delete “{title}” for ever?', { title: doing.things[0]!.file?.title ?? doing.things[0]!.folder!.name }) : t('Delete {n} files and folders for ever?', { n: doing.things.length })} onClose={() => setDoing(null)}><p>{doing.things.some((x) => x.folder) ? t('Everything in the folders is deleted too, for everyone they were shared with. This cannot be undone.') : t('Its versions, pictures and comments are deleted too, for everyone it was shared with. This cannot be undone.')}</p>
        <footer><Button onClick={() => setDoing(null)}>{t('Keep it')}</Button><Button look="danger" onClick={() => { const some = doing.things; setDoing(null); setPicked(new Set()); void act(async () => { for (const x of some) if (x.folder) await api('DELETE', `/folders/${x.folder.id}`); else await removeFile(x.file.id); }, t('Deleted.')); }}>{t('Delete for ever')}</Button></footer></Dialog>}
      {doing?.what === 'empty' && <Dialog title={t('Empty the trash?')} onClose={() => setDoing(null)}><p>{t('Everything in it is deleted for ever, for everyone it was shared with. This cannot be undone.')}</p><footer><Button onClick={() => setDoing(null)}>{t('Keep it')}</Button><Button look="danger" onClick={() => { setDoing(null); void act(async () => { const { files: all } = await api<{ files: string[] }>('DELETE', '/trash'); for (const f of all) await forget(f); }, t('The trash is empty.')); }}>{t('Delete for ever')}</Button></footer></Dialog>}
    </div>
  );
}

/** A photo knows how the phone was held; a PDF does not. So it is drawn the right way up first, and not larger than paper needs. */
async function upright(blob: Blob): Promise<Uint8Array> { const map = await createImageBitmap(blob), s = Math.min(1, 2200 / Math.max(map.width, map.height)), c = document.createElement('canvas'); c.width = Math.round(map.width * s); c.height = Math.round(map.height * s); const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(map, 0, 0, c.width, c.height); return new Uint8Array(await (await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/jpeg', 0.88))).arrayBuffer()); }

/** An uploaded Office file becomes a new Baobab file next to it. The upload stays as it is. */
/** `tables`: only the tables of a PDF, as a spreadsheet. */
export async function openUploaded(user: User, f: FileInfo, tables = false) { const blob = await contentOf(f); if (blob) await importFile(user, new File([blob], f.name ?? f.title), f.folder ?? null, tables); }

function NameDialog({ title, value, button, onName, onClose }: { title: string; value: string; button: string; onName: (s: string) => void; onClose: () => void }) {
  // The ending says what kind of file it is, so only the part before it is marked.
  return <Dialog title={title} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); const name = String(new FormData(e.currentTarget).get('name')).trim(); if (name) { onClose(); onName(name); } }}>
    <Field label={t('Name')} name="name" defaultValue={value} required maxLength={200} autoFocus onFocus={(e) => { const dot = value.search(/\.[a-z0-9]{1,8}$/i); e.target.setSelectionRange(0, dot > 0 ? dot : value.length); }} /><footer><Button onClick={onClose}>{t('Cancel')}</Button><Button type="submit" look="primary">{button}</Button></footer></form></Dialog>;
}

function MoveDialog({ things, at, onMove, onClose }: { things: Thing[]; at: string | null; onMove: (into: string | null) => void; onClose: () => void }) {
  const [all, setAll] = useState<Folder[]>([]), [into, setInto] = useState<string | null>(at), [making, setMaking] = useState(false), mine = things.every((x) => (x.file ?? x.folder)!.role === 'owner');
  useEffect(() => { void local().then((d) => d.getAll('folders')).then(setAll); refreshFolders().then(setAll).catch(() => {}); }, []);
  const moving = new Set(things.map((x) => x.folder?.id)), rows: { f: Folder; depth: number }[] = [], ids = new Set(all.map((f) => f.id));
  const walk = (parent: string | null, depth: number) => { for (const f of all.filter((x) => (parent === null ? !x.parent || !ids.has(x.parent) : x.parent === parent)).sort((a, b) => a.name.localeCompare(b.name))) if (!moving.has(f.id)) { rows.push({ f, depth }); walk(f.id, depth + 1); } }; walk(null, 0);
  const choice = (id: string | null, name: string, depth: number, icon: ReactNode, disabled = false) => <label key={id ?? 'top'} style={{ paddingInlineStart: 10 + depth * 20 }}><input type="radio" name="into" checked={into === id} disabled={disabled} onChange={() => setInto(id)} />{icon}<span>{name}</span></label>;
  return <Dialog title={things.length === 1 ? t('Move “{title}”', { title: things[0]!.file?.title ?? things[0]!.folder!.name }) : t('Move {n} files and folders', { n: things.length })} onClose={onClose}>
    <div className="tree" role="radiogroup" aria-label={t('Move to')}>{choice(null, t('My files'), 0, <FolderInput />, !mine)}{rows.map(({ f, depth }) => choice(f.id, f.role === 'owner' ? f.name : `${f.name} (${f.owner})`, depth + 1, <FolderIcon />, f.role === 'viewer'))}</div>
    {making && <form className="inline" onSubmit={(e) => { e.preventDefault(); const name = String(new FormData(e.currentTarget).get('name')).trim(); if (name) createFolder(name, into).then((f) => { setAll([...all, f]); setInto(f.id); setMaking(false); }).catch((x) => toast(messageOf(x), { error: true })); }}><Field label={t('Name of the new folder')} name="name" required maxLength={200} autoFocus /><Button type="submit">{t('Make folder')}</Button></form>}
    <footer>{!making && <Button look="quiet" icon={<FolderPlus />} onClick={() => setMaking(true)}>{t('New folder')}</Button>}<span className="space" /><Button onClick={onClose}>{t('Cancel')}</Button><Button look="primary" onClick={() => onMove(into)}>{t('Move here')}</Button></footer></Dialog>;
}

/** What is being uploaded, in a corner of the page. */
export function Uploads() {
  const all = useSyncExternalStore(uploads.subscribe, uploads.list), busy = all.filter((m) => m.state === 'waiting' || m.state === 'sending').length, fine = all.length > 0 && all.every((m) => m.state === 'done');
  useEffect(() => { if (!fine) return; const timer = setTimeout(uploads.clear, 8000); return () => clearTimeout(timer); }, [fine, all]); if (!all.length) return null;
  return <section className="uploads" aria-label={t('Uploads')}><header><b role="status">{busy ? (busy === 1 ? t('Uploading 1 file') : t('Uploading {n} files', { n: busy })) : t('Uploads finished')}</b>{!busy && <IconButton label={t('Close')} onClick={uploads.clear}><X /></IconButton>}</header>
    <ul>{all.slice(-50).map((m) => <li key={m.file}><span><b>{m.name}</b><small className={m.state === 'failed' ? 'error' : ''}>{m.state === 'failed' ? t(m.message ?? '') : m.state === 'done' ? t('Done') : m.state === 'waiting' ? (navigator.onLine ? t('Waiting') : t('Waiting for a connection')) : t('{sent} of {all}', { sent: size(m.sent), all: size(m.size) })}</small></span>
      {(m.state === 'sending' || m.state === 'waiting') && <progress max={m.size || 1} value={m.sent} aria-label={m.name} />}{m.state !== 'done' && <IconButton label={t('Stop uploading {name}', { name: m.name })} onClick={() => void stopUpload(m.file)}><X /></IconButton>}</li>)}</ul></section>;
}
