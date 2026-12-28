import { Link, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, messageOf, type Person, type Role, type User } from '../api.ts';
import { t } from '../i18n.ts';
import { sendAll } from '../outbox.ts';
import { Avatar, Button, Dialog, Field, IconButton, toast } from '../ui/kit.tsx';

export function Share({ file, title, user, role, onClose }: { file: string; title: string; user: User; role: Role; onClose: () => void }) {
  const [people, setPeople] = useState<Person[] | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), owner = role === 'owner';
  const load = useCallback(async () => setPeople(await api('GET', `/files/${file}/people`)), [file]);
  const run = async (work: () => Promise<unknown>) => { setBusy(true); setError(''); try { await work(); await load(); return true; } catch (e) { setError(messageOf(e)); return false; } finally { setBusy(false); } };
  // On a slow connection this first list can arrive after someone has already pressed Share, so it must leave their answer on screen.
  useEffect(() => { void sendAll().then(load).catch((e) => setError((shown) => shown || messageOf(e))); }, [load]);
  const give = (email: string, r: string) => run(() => api('POST', `/files/${file}/people`, { email, role: r }));
  return (
    <Dialog title={t('Share “{title}”', { title })} onClose={onClose}>
      {owner && <form className="share-form" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget, f = new FormData(form); void give(String(f.get('email')), String(f.get('role'))).then((ok) => { if (ok) { form.reset(); toast(t('Shared. It is now in their list.')); } }); }}>
        <Field label={t('Email of a Baobab user')} name="email" type="email" required autoFocus /><label className="field">{t('They can')}<select name="role" defaultValue="editor"><option value="viewer">{t('Read')}</option><option value="editor">{t('Read and change')}</option></select></label><Button type="submit" look="primary" disabled={busy}>{t('Share')}</Button></form>}
      {error && <p className="error" role="alert">{error}</p>}
      <ul className="rows people-list">{people?.map((p) => <li key={p.id}><Avatar name={p.name} /><span><b>{p.name}{p.id === user.id ? ` (${t('you')})` : ''}</b><small>{p.email}</small></span>
        {owner && p.role !== 'owner' ? <><select aria-label={t('What {name} can do', { name: p.name })} value={p.role} disabled={busy} onChange={(e) => void give(p.email, e.target.value)}><option value="viewer">{t('Read')}</option><option value="editor">{t('Read and change')}</option></select><IconButton label={t('Stop sharing with {name}', { name: p.name })} disabled={busy} onClick={() => void run(() => api('DELETE', `/files/${file}/people/${p.id}`))}><X /></IconButton></> : <em>{{ owner: t('Owner'), editor: t('Read and change'), viewer: t('Read') }[p.role]}</em>}</li>)}</ul>
      <footer><Button icon={<Link />} onClick={() => navigator.clipboard.writeText(location.href).then(() => toast(t('Link copied. Only the people listed here can open it.')), () => toast(location.href))}>{t('Copy link')}</Button><Button look="primary" onClick={onClose}>{t('Done')}</Button></footer>
    </Dialog>
  );
}
