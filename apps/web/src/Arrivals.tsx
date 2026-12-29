/** What comes from outside the app: files opened with Baobab, and things another app shares with it. */
import { FilePen, FolderDown, Send } from 'lucide-react';
import { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { importFile, isOffice } from './actions.ts';
import { messageOf, type User } from './api.ts';
import { createDocument } from './documents.ts';
import { upload } from './drive.ts';
import { t } from './i18n.ts';
import { shared, whenOpened, type Shared } from './install.ts';
import { go } from './router.ts';
import { teamStore, type Chat } from './teams/store.ts';
import { Button, Dialog, toast } from './ui/kit.tsx';
/** Comes when it is opened, so that the first page stays light. */
const SendTo = lazy(() => import('./teams/Talk.tsx').then((m) => ({ default: m.SendTo })));

const oops = (e: unknown) => toast(messageOf(e), { error: true });
const keep = async (user: User, files: File[]) => { const made = await upload(user.name, files.map((file) => ({ file, path: [] })), null); if (made.length === 1) go(`/f/${made[0]!.id}`); else go('/mine'); return made; };
/** One after the other, so that the last one stays open. */
async function open(user: User, files: File[]) { const rest = files.filter((f) => !isOffice(f.name)); if (rest.length) await keep(user, rest).catch(oops); for (const f of files) if (isOffice(f.name)) await importFile(user, f, null); }

export function Arrivals({ user, path }: { user: User; path: string }) {
  const [got, setGot] = useState<Shared | null>(null), [sending, setSending] = useState(false), me = useRef(user); me.current = user;
  useEffect(() => whenOpened((files) => void open(me.current, files)), []);
  useEffect(() => { if (path !== '/share' || location.pathname !== path) return; void shared().then((s) => { go('/', true); if (s) setGot(s); else toast(t('Nothing arrived. Share it once more.')); }).catch(oops); }, [path]);
  if (!got) return null; const { files, text } = got, close = () => { setGot(null); setSending(false); }, office = files.some((f) => isOffice(f.name)), name = files.length === 1 ? files[0]!.name : files.length ? t('{n} files', { n: files.length }) : '';
  const send = async (c: Chat) => { close(); try { const made = files.length ? await upload(user.name, files.map((file) => ({ file, path: [] })), null) : []; await teamStore(user).send(c.id, { body: text.slice(0, 8000), replyTo: null, mentions: [], everyone: false, files: made.slice(0, 20).map((m) => ({ ...m, kind: 'file' as const, role: 'viewer' as const })) }); go(`/teams/${c.id}`); } catch (e) { oops(e); } };
  const write = async () => { close(); const lines = text.split(/\r?\n/).slice(0, 5000); try { go(`/d/${await createDocument({ doc: { type: 'doc', content: lines.map((l) => (l ? { type: 'paragraph', content: [{ type: 'text', text: l }] } : { type: 'paragraph' })) } }, { owner: user.name, folder: null })}`); } catch (e) { oops(e); } };
  if (sending) return <Suspense fallback={null}><SendTo store={teamStore(user)} title={t('Send in a chat')} not={null} onClose={() => setSending(false)} onPick={(c) => void send(c)} /></Suspense>;
  return <Dialog title={t('What should happen with this?')} onClose={close}>{name && <p className="arrived"><b>{name}</b></p>}{text && <blockquote className="arrived">{text.slice(0, 400)}{text.length > 400 && '…'}</blockquote>}
    <div className="arrived-ways">{office && <Button look="primary" icon={<FilePen />} onClick={() => { close(); void open(user, files); }}>{t('Open it and work on it')}</Button>}{!files.length && <Button look="primary" icon={<FilePen />} onClick={() => void write()}>{t('Put it into a new document')}</Button>}{files.length > 0 && <Button look={office ? 'plain' : 'primary'} icon={<FolderDown />} onClick={() => { close(); void keep(user, files).then(() => toast(t('Kept in My files.'))).catch(oops); }}>{t('Keep it in My files')}</Button>}<Button icon={<Send />} onClick={() => setSending(true)}>{t('Send it in a chat')}</Button></div></Dialog>;
}
