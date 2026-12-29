/** What someone with a link sees: files and folders to read and download, without an account. */
import { ArrowLeft, ChevronRight, Download, Folder as FolderIcon, Link2Off, Lock } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import type { DocumentContent } from '@baobab/docs';
import type { Workbook } from '@baobab/sheets';
import type { FormContent } from '@baobab/forms';
import type { Notebook } from '@baobab/notes';
import type { Plan } from '@baobab/plans';
import type { Presentation } from '@baobab/slides';
import { api, ApiError, messageOf, request, type Kind } from './api.ts';
import { visiting } from './assets.ts';
import { KindIcon } from './Files.tsx';
import { size, t, when } from './i18n.ts';
import { go } from './router.ts';
import { Shown } from './Shown.tsx';
import { Button, Field, IconButton, Logo, MenuItem, Popover } from './ui/kit.tsx';

const DocumentPreview = lazy(() => import('./editor/Panels.tsx').then((m) => ({ default: m.Preview }))), SheetPreview = lazy(() => import('./sheets/Panels.tsx').then((m) => ({ default: m.Preview }))), DeckPreview = lazy(() => import('./slides/Look.tsx')), FormPreview = lazy(() => import('./forms/Look.tsx')), PlanPreview = lazy(() => import('./plans/Look.tsx')), NotebookPreview = lazy(() => import('./notes/Look.tsx'));
interface Seen { id: string; kind: Kind; title: string; updatedAt: string; size: number | null; name: string | null; body?: unknown }
interface Listing { path: { id: string; name: string }[]; folders: { id: string; name: string }[]; files: Seen[] }

export default function Visit({ token, at }: { token: string; at: string }) {
  const stored = `baobab-pass-${token.slice(0, 12)}`, [pass, setPass] = useState(() => sessionStorage.getItem(stored) ?? ''), [door, setDoor] = useState<{ owner: string; folder: string | null; file: Seen | null } | null>(null), [state, setState] = useState<'loading' | 'locked' | 'gone' | 'ready' | 'away'>('loading'), [wrong, setWrong] = useState(''), [list, setList] = useState<Listing | null>(null), [seen, setSeen] = useState<Seen | null>(null);
  const url = useCallback((path: string) => `/open/${token}${path}${pass ? `${path.includes('?') ? '&' : '?'}pass=${encodeURIComponent(pass)}` : ''}`, [token, pass]);
  const [, what, id] = /^\/(d|f)\/([0-9a-f-]{36})$/.exec(at) ?? [], file = what === 'f' ? id! : door?.file?.id ?? null, folder = what === 'd' ? id! : door?.folder ?? null, base = `/l/${token}`;
  visiting((f, hash) => url(`/files/${f}/assets/${hash}`));
  useEffect(() => () => visiting(null), []);
  const fail = useCallback((e: unknown) => { if (e instanceof ApiError && e.offline) setState('away'); else setState(e instanceof ApiError && ['needs_password', 'wrong_password'].includes(e.code) ? 'locked' : 'gone'); }, []);
  useEffect(() => { let gone = false; api<NonNullable<typeof door>>('GET', url('')).then((d) => { if (!gone) { setDoor(d); setState('ready'); } }).catch((e) => { if (!gone) fail(e); }); return () => { gone = true; }; }, [url, fail]);
  useEffect(() => { if (!door || !folder || file) return; let gone = false; setList(null); api<Listing>('GET', url(`/folders/${folder}`)).then((l) => { if (!gone) setList(l); }).catch((e) => { if (!gone) fail(e); }); return () => { gone = true; }; }, [door, folder, file, url, fail]);
  useEffect(() => { setSeen(null); if (!door || !file) return; let gone = false; api<Seen>('GET', url(`/files/${file}`)).then((f) => { if (!gone) setSeen(f); }).catch((e) => { if (!gone) fail(e); }); return () => { gone = true; }; }, [door, file, url, fail]);
  useEffect(() => { document.title = `${seen?.title ?? list?.path.at(-1)?.name ?? t('Shared with you')} · Baobab Office`; }, [seen, list]);
  const save = (path: string) => { const a = document.createElement('a'); a.href = `/api${url(path)}`; a.download = ''; a.click(); };
  const sorry = (icon: React.ReactNode, title: string, text: string) => <main className="sorry">{icon}<h1>{title}</h1><p>{text}</p></main>;
  if (state === 'gone') return sorry(<Link2Off />, t('This link does not work'), t('It was turned off, its last day has passed, or what it opened was deleted. Ask the person who sent it for a new one.'));
  if (state === 'away') return <main className="sorry"><Link2Off /><h1>{t('There is no connection right now.')}</h1><Button look="primary" onClick={() => location.reload()}>{t('Try again')}</Button></main>;
  if (state === 'locked') return <main className="sorry"><Lock /><h1>{t('This link asks for a password')}</h1><form className="unlock" onSubmit={(e) => { e.preventDefault(); const password = String(new FormData(e.currentTarget).get('password')); setWrong(''); api<{ pass: string }>('POST', `/open/${token}`, { password }).then((r) => { sessionStorage.setItem(stored, r.pass); setState('loading'); setPass(r.pass); }).catch((x) => setWrong(messageOf(x))); }}><Field label={t('Password')} name="password" type="password" required autoFocus error={wrong || undefined} /><Button type="submit" look="primary">{t('Open')}</Button></form></main>;
  if (state === 'loading' || !door || (file ? !seen : !list)) return <div className="splash" aria-busy="true"><img src="/icon.svg" alt={t('Opening')} width="72" /></div>;
  return (
    <div className="viewer visit">
      <header className="bar">{file && door.folder ? <IconButton label={t('Back to the files')} onClick={() => (history.length > 1 ? history.back() : go(base))}><ArrowLeft /></IconButton> : <Logo />}<span className="visit-title"><b>{seen?.title ?? list?.path.at(-1)?.name}</b><small>{t('Shared by {name}', { name: door.owner })}</small></span><span className="space" />
        {seen && (seen.kind === 'file' ? <Button look="gold" icon={<Download />} onClick={() => save(`/files/${seen.id}/content`)}>{t('Download')}</Button> : <Popover menu align="right" className="button gold" label={t('Download')} button={<><Download />{t('Download')}</>}>{() => <><MenuItem onClick={() => save(`/files/${seen.id}/export?format=office`)}>{{ document: t('Word document (.docx)'), spreadsheet: t('Excel spreadsheet (.xlsx)'), presentation: t('PowerPoint presentation (.pptx)'), form: t('On paper: Word (.docx)'), plan: t('Excel spreadsheet (.xlsx)'), notebook: t('Word document (.docx)'), file: '' }[seen.kind]}</MenuItem><MenuItem onClick={() => save(`/files/${seen.id}/export?format=pdf`)}>{t('PDF file (.pdf)')}</MenuItem></>}</Popover>)}</header>
      {seen ? <div className="viewer-body"><main><Suspense fallback={<div className="splash" aria-busy="true" />}>
        {seen.kind === 'document' ? <div className="visit-doc"><DocumentPreview file={seen.id} content={seen.body as DocumentContent} /></div> : seen.kind === 'spreadsheet' ? <SheetPreview content={seen.body as Workbook} /> : seen.kind === 'form' ? <FormPreview file={seen.id} content={seen.body as FormContent} /> : seen.kind === 'notebook' ? <NotebookPreview file={seen.id} content={seen.body as Notebook} /> : seen.kind === 'plan' ? <PlanPreview content={seen.body as Plan} /> : seen.kind === 'presentation' ? <DeckPreview file={seen.id} content={seen.body as Presentation} />
          : <Shown name={seen.name ?? seen.title} size={seen.size ?? 0} url={`/api${url(`/files/${seen.id}/content?show`)}`} here={null} load={async () => (await request('GET', url(`/files/${seen.id}/content`))).blob()} onDownload={() => save(`/files/${seen.id}/content`)} />}</Suspense></main></div>
      : list && <main className="visit-list">
        {list.path.length > 1 && <nav className="path" aria-label={t('Where you are')}>{list.path.map((p, n) => <span key={p.id}>{n > 0 && <ChevronRight aria-hidden="true" />}{n === list.path.length - 1 ? <b>{p.name}</b> : <a href={n ? `${base}/d/${p.id}` : base} onClick={(e) => { e.preventDefault(); go(n ? `${base}/d/${p.id}` : base); }}>{p.name}</a>}</span>)}</nav>}
        {!list.folders.length && !list.files.length && <div className="empty"><FolderIcon /><p>{t('This folder is empty.')}</p></div>}
        <ul className="files">{list.folders.map((f) => <Row key={f.id} to={`${base}/d/${f.id}`} icon={<FolderIcon className="kind folder" aria-label={t('Folder')} />} title={f.name} />)}
          {list.files.map((f) => <Row key={f.id} to={`${base}/f/${f.id}`} icon={<KindIcon file={f} />} title={f.title} note={f.size !== null ? size(f.size) : ''} date={when(f.updatedAt)} />)}</ul></main>}
      <footer className="visit-foot"><span>{t('Made with Baobab Office: documents, spreadsheets, presentations and files that also work without a connection.')}</span></footer>
    </div>
  );
}
const Row = ({ to, icon, title, note, date }: { to: string; icon: React.ReactNode; title: string; note?: string; date?: string }) => <li><a href={to} onClick={(e) => { if (!e.ctrlKey && !e.metaKey) { e.preventDefault(); go(to); } }}>{icon}<span className="name"><b>{title}</b>{note && <small>{note}</small>}</span><span className="by" /><span className="date">{date}</span></a></li>;
