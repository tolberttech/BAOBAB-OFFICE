import './look.css';
import { Copy, Link, Link2Off, MessagesSquare, QrCode, Users, X } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { useCallback, useEffect, useState } from 'react';
import { api, messageOf, type FileInfo, type Group, type LinkInfo, type Person, type Role, type User } from '../api.ts';
import { t } from '../i18n.ts';
import { sendAll } from '../outbox.ts';
import { teamStore, type Chat } from '../teams/store.ts';
import { SendTo } from '../teams/Talk.tsx';
import { Avatar, Button, Dialog, Field, IconButton, toast } from '../ui/kit.tsx';

type Target = { file: string } | { folder: string };
export function Share({ target, path, title, user, role, onClose }: { target: Target; /** Where it opens for people who have an account. */ path: string; title: string; user: User; role: Role; onClose: () => void }) {
  const [people, setPeople] = useState<Person[] | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [groups, setGroups] = useState<Group[]>([]), [to, setTo] = useState(''), owner = role === 'owner', base = 'file' in target ? `/files/${target.file}` : `/folders/${target.folder}`;
  const load = useCallback(async () => setPeople(await api('GET', `${base}/people`)), [base]);
  const run = async (work: () => Promise<unknown>) => { setBusy(true); setError(''); try { await work(); await load(); return true; } catch (e) { setError(messageOf(e)); return false; } finally { setBusy(false); } };
  // On a slow connection this first list can arrive after someone has already pressed Share, so it must leave their answer on screen.
  useEffect(() => { void sendAll().then(load).catch((e) => setError((shown) => shown || messageOf(e))); }, [load]);
  useEffect(() => { if (owner && user.org) api<{ groups: Group[] }>('GET', '/org/groups').then((r) => setGroups(r.groups)).catch(() => { /* people can still be named */ }); }, [owner, user.org?.id]);
  const give = (email: string, r: string) => run(() => api('POST', `${base}/people`, { email, role: r })), giveGroup = (id: string, r: string) => run(() => api('PUT', `${base}/groups/${id}`, { role: r })), many = (n: number) => (n === 1 ? t('1 person') : t('{n} people', { n })), free = groups.filter((g) => !people?.some((p) => p.id === g.id && !p.via));
  return (
    <Dialog title={t('Share “{title}”', { title })} onClose={onClose}>
      {owner && <form className="share-form" data-groups={free.length > 0 || undefined} onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget, f = new FormData(form); void (to ? giveGroup(to, String(f.get('role'))) : give(String(f.get('email')), String(f.get('role')))).then((ok) => { if (ok) { form.reset(); setTo(''); toast(t('Shared. It is now in their list.')); } }); }}>
        {free.length > 0 && <label className="field share-to">{t('With whom')}<select value={to} onChange={(e) => setTo(e.target.value)}><option value="">{t('One person, by email')}</option><optgroup label={t('Groups of {name}', { name: user.org!.name })}>{free.map((g) => <option key={g.id} value={g.id}>{g.name} ({many(g.people.length)})</option>)}</optgroup></select></label>}
        {!to && <Field label={t('Email of a Baobab user')} name="email" type="email" required autoFocus />}<label className="field">{t('They can')}<select name="role" defaultValue="editor"><option value="viewer">{t('Read')}</option><option value="editor">{t('Read and change')}</option></select></label><Button type="submit" look="primary" disabled={busy}>{t('Share')}</Button></form>}
      {error && <p className="error" role="alert">{t(error)}</p>}
      <ul className="rows people-list">{people?.map((p) => <li key={`${p.id} ${p.via ?? ''}`}>{p.group !== undefined ? <span className="share-group"><Users aria-label={t('Group')} /></span> : <Avatar name={p.name} />}<span><b>{p.name}{p.id === user.id ? ` (${t('you')})` : ''}</b><small>{p.via ? t('Through the folder {name}', { name: p.via }) : p.group !== undefined ? many(p.group) : p.email}</small></span>
        {owner && p.role !== 'owner' && !p.via ? <><select aria-label={t('What {name} can do', { name: p.name })} value={p.role} disabled={busy} onChange={(e) => void (p.group !== undefined ? giveGroup(p.id, e.target.value) : give(p.email, e.target.value))}><option value="viewer">{t('Read')}</option><option value="editor">{t('Read and change')}</option></select><IconButton label={t('Stop sharing with {name}', { name: p.name })} disabled={busy} onClick={() => void run(() => api('DELETE', `${base}/${p.group !== undefined ? 'groups' : 'people'}/${p.id}`))}><X /></IconButton></> : <em>{{ owner: t('Owner'), editor: t('Read and change'), viewer: t('Read') }[p.role]}</em>}</li>)}</ul>
      {'file' in target && <InChats file={target.file} title={title} user={user} role={role} />}
      {owner && <PublicLink base={base} ready={people !== null} />}
      <footer><Button icon={<Link />} onClick={() => navigator.clipboard.writeText(location.origin + path).then(() => toast(t('Link copied. Only the people listed here can open it.')), () => toast(location.origin + path))}>{t('Copy link')}</Button><Button look="primary" onClick={onClose}>{t('Done')}</Button></footer>
    </Dialog>
  );
}

/** The chats this file was sent to, and sending it to another. */
function InChats({ file, title, user, role }: { file: string; title: string; user: User; role: Role }) {
  const store = teamStore(user), [open, setOpen] = useState(false), [chats, setChats] = useState<{ id: string; name: string; team: string | null; role: Role }[]>([]), [right, setRight] = useState<'viewer' | 'editor'>('viewer'), owner = role === 'owner';
  const load = useCallback(() => { if (owner) api<typeof chats>('GET', `/files/${file}/chats`).then(setChats).catch(() => {}); }, [file, owner]); useEffect(load, [load]);
  const send = async (c: Chat) => { setOpen(false); const info = await api<{ kind: FileInfo['kind'] }>('GET', `/files/${file}`).catch(() => null); if (!info) { toast(t('This works when you are online.'), { error: true }); return; } await store.send(c.id, { body: '', replyTo: null, mentions: [], everyone: false, files: [{ id: file, name: title, kind: info.kind, role: right }] }); toast(t('Sent to {name}.', { name: store.nameOf(c) })); load(); };
  return <section className="in-chats">{chats.length > 0 && <p>{t('Open to the people of these chats: {names}. Delete the message there to close it again.', { names: chats.map((c) => { const here = store.chat(c.id); return here ? (here.team ? `${store.team(here.team)?.name} › ` : '') + store.nameOf(here) : c.team ? `${c.team} › ${c.name}` : c.name; }).join('; ') })}</p>}<Button icon={<MessagesSquare />} onClick={() => setOpen(true)}>{t('Send in a chat')}</Button>
    {open && <SendTo store={store} title={t('Send “{title}”', { title })} not={null} onClose={() => setOpen(false)} onPick={(c) => void send(c)}>{owner ? <label className="field">{t('People there can')}<select value={right} onChange={(e) => setRight(e.target.value as 'viewer')}><option value="viewer">{t('Read')}</option><option value="editor">{t('Read and change')}</option></select></label> : <p className="hint">{t('It opens only for people who may already see it. Its owner can share it with others.')}</p>}</SendTo>}</section>;
}

/** A link for people without an account. They can look and download, never change. */
function PublicLink({ base, ready }: { base: string; ready: boolean }) {
  const [link, setLink] = useState<LinkInfo | null | undefined>(undefined), [error, setError] = useState(''), [asking, setAsking] = useState(false), [code, setCode] = useState(false), url = link ? `${location.origin}/l/${link.token}` : '';
  useEffect(() => { if (ready) api<{ link: LinkInfo | null }>('GET', `${base}/link`).then((r) => setLink(r.link)).catch((e) => setError(messageOf(e))); }, [base, ready]);
  const set = async (method: 'PUT' | 'DELETE', body?: object) => { setError(''); try { setLink((await api<{ link: LinkInfo | null }>(method, `${base}/link`, body)).link); return true; } catch (e) { setError(messageOf(e)); return false; } };
  const picture = () => { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createDataURL(5, 12); }, day = link?.expires ? new Date(Date.parse(link.expires) - 1).toLocaleDateString('sv') : '';
  if (link === undefined && !error) return null;
  return (
    <section className="public-link" aria-label={t('Link for anyone')}>
      <h3>{t('Link for anyone')}</h3>
      {error && <p className="error" role="alert">{t(error)}</p>}
      {!link ? <div className="line"><p>{t('People without an account can read and download with a link. They cannot change anything.')}</p><Button icon={<Link />} onClick={() => void set('PUT', {})}>{t('Make a link')}</Button></div> : <>
        <div className="line"><input readOnly value={url} aria-label={t('The link')} onFocus={(e) => e.target.select()} /><Button look="primary" icon={<Copy />} onClick={() => navigator.clipboard.writeText(url).then(() => toast(t('Copied.')), () => toast(url))}>{t('Copy')}</Button><IconButton label={t('Show as a code to scan')} active={code} onClick={() => setCode(!code)}><QrCode /></IconButton></div>
        {code && <img className="qr" src={picture()} alt={t('Code to scan')} />}
        {asking ? <form className="line" onSubmit={(e) => { e.preventDefault(); void set('PUT', { password: String(new FormData(e.currentTarget).get('password')) }).then((ok) => { if (ok) { setAsking(false); toast(t('The link now asks for this password.')); } }); }}><Field label={t('Password for the link')} name="password" type="text" minLength={4} maxLength={200} required autoFocus autoComplete="off" /><Button type="submit">{t('Set password')}</Button></form>
          : <div className="line"><span>{link.password ? t('Asks for a password') : t('Opens without a password')}</span><Button look="quiet" onClick={() => setAsking(true)}>{link.password ? t('Change') : t('Set a password')}</Button>{link.password && <Button look="quiet" onClick={() => void set('PUT', { password: null })}>{t('Take away')}</Button>}</div>}
        <div className="line"><label>{t('Works until the end of')} <input type="date" value={day} min={new Date().toLocaleDateString('sv')} onChange={(e) => { const d = e.target.value; if (!d) void set('PUT', { expires: null }); else { const end = new Date(`${d}T00:00:00`); end.setDate(end.getDate() + 1); if (end.getTime() > Date.now()) void set('PUT', { expires: end.toISOString() }); } }} /></label>{!day && <small>{t('No last day')}</small>}</div>
        <div className="line"><small>{link.opened === 1 ? t('Opened 1 time') : t('Opened {n} times', { n: link.opened })}</small><span className="space" /><Button look="quiet" icon={<Link2Off />} onClick={() => void set('DELETE').then((ok) => { if (ok) toast(t('The link no longer works.')); })}>{t('Turn the link off')}</Button></div>
      </>}
    </section>
  );
}
