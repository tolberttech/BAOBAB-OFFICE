/** The organisation: its people, its rules and what happened in it. Members see who is in it; administrators run it. */
import './look.css';
import { ArrowLeft, Copy, Download, Link2, Lock, LockOpen, MoreHorizontal, KeyRound, ShieldCheck, ShieldOff, Trash2, UserPlus, UserRoundCog } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError, messageOf, request, type User } from '../api.ts';
import { locale, t, when } from '../i18n.ts';
import { go } from '../router.ts';
import { ACTIONS } from '../Settings.tsx';
import Groups from './Groups.tsx';
import Rooms from './Rooms.tsx';
import { Avatar, Button, Dialog, download, Field, IconButton, MenuItem, Popover, toast } from '../ui/kit.tsx';

type OrgRole = 'owner' | 'admin' | 'member';
interface Rules { outside: 'all' | 'people' | 'none'; mfa: boolean; trash: number | null; messages: number | null; log: number | null }
interface Member { id: string; name: string; email: string; role: OrgRole; managed: boolean; suspended: boolean; mfa?: boolean; seen?: string | null; files?: number }
interface Invite { id: string; token: string; role: OrgRole; left: number; used: number; expires: string; by: string | null }
interface Org { id: string; name: string; rules: Rules; members: Member[]; invites?: Invite[]; outside?: { people: number; links: number; chats: number } }
interface Entry { id: number; at: string; action: string; who: string | null; title: string | null; with: string | null; role: string | null; ip: string }
const ROLE = (r: OrgRole) => ({ owner: t('Owner'), admin: t('Administrator'), member: t('Member') })[r], address = (token: string) => `${location.origin}/join/${token}`;
const values = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };
const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); toast(t('Copied.')); } catch { toast(t('Select the address and copy it by hand.'), { error: true }); } };

export default function OrgPage({ user, onUser }: { user: User; onUser: (u: User) => void }) {
  const admin = !!user.org && user.org.role !== 'member', [org, setOrg] = useState<Org | null>(null), [problem, setProblem] = useState(''), [tab, setTab] = useState<'people' | 'groups' | 'rooms' | 'rules' | 'log'>('people');
  const load = useCallback(async () => { try { setOrg(await api<Org>('GET', '/org')); setProblem(''); } catch (e) { setProblem(messageOf(e)); } }, []), me = useCallback(async () => onUser((await api<{ user: User }>('GET', '/me')).user), [onUser]);
  useEffect(() => { document.title = `${t('Organisation')} · Baobab Office`; if (user.org) void load(); else setOrg(null); }, [load, user.org?.id, user.org?.role]);
  const tabs = [['people', t('People')], ['groups', t('Groups')], ['rooms', t('Rooms')], ['rules', t('Rules')], ['log', t('Activity')]] as const;
  return (
    <main className="settings org">
      <header><IconButton label={t('Back')} onClick={() => go('/')}><ArrowLeft /></IconButton><h1>{org?.name ?? user.org?.name ?? t('Organisation')}</h1></header>
      {problem && <p className="notice error">{problem}</p>}
      {!user.org ? <Start onDone={me} /> : org && <>
        {admin && <div className="kinds" role="group" aria-label={t('What to look at')}>{tabs.map(([id, name]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>{name}</button>)}</div>}
        {tab === 'people' || !admin ? <People org={org} user={user} admin={admin} load={load} me={me} setOrg={setOrg} /> : tab === 'groups' ? <Groups members={org.members} /> : tab === 'rooms' ? <Rooms /> : tab === 'rules' ? <RulesOf org={org} setOrg={setOrg} me={me} /> : <Log org={org} />}
      </>}
    </main>
  );
}

/** Making one. */
export function Start({ onDone }: { onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return <section><h2>{t('Start an organisation')}</h2><p>{t('For a school, a clinic, a company or a church. You invite people with a link, decide about sharing outside, and help members who are locked out.')}</p>
    <form onSubmit={(e) => { const { name } = values(e); setBusy(true); void (async () => { try { await api('POST', '/org', { name }); await onDone(); go('/organisation'); } catch (x) { toast(messageOf(x), { error: true }); } finally { setBusy(false); } })(); }}><Field label={t('Name of the organisation')} name="name" required maxLength={100} /><Button type="submit" look="primary" disabled={busy}>{t('Start')}</Button></form>
    <p className="hint">{t('Were you invited to one? Open the link you were sent.')}</p></section>;
}

// ---- People ------------------------------------------------------------------------------------------------------------------

type Ask = { what: 'password' | 'mfa' | 'remove'; who: Member } | null;
function People({ org, user, admin, load, me, setOrg }: { org: Org; user: User; admin: boolean; load: () => Promise<void>; me: () => Promise<void>; setOrg: (o: Org) => void }) {
  const [find, setFind] = useState(''), [ask, setAsk] = useState<Ask>(null), [given, setGiven] = useState<{ who: Member; password: string } | null>(null), [inviting, setInviting] = useState(false), owner = user.org?.role === 'owner', q = find.trim().toLowerCase();
  const shown = org.members.filter((m) => `${m.name} ${m.email}`.toLowerCase().includes(q)), act = async (work: () => Promise<unknown>, done: string) => { try { await work(); toast(done); await load(); return true; } catch (e) { toast(messageOf(e), { error: true }); return false; } };
  const role = (m: Member, role: OrgRole) => act(async () => { await api('PATCH', `/org/members/${m.id}`, { role }); if (m.id === user.id) await me(); }, t('{name} is now: {role}.', { name: m.name, role: ROLE(role) }));
  const lock = (m: Member, suspended: boolean) => act(() => api('PATCH', `/org/members/${m.id}`, { suspended }), suspended ? t('{name} is locked out and was signed out everywhere.', { name: m.name }) : t('{name} can sign in again.', { name: m.name }));
  return <>
    <section><div className="org-top"><h2>{org.members.length === 1 ? t('1 person') : t('{n} people', { n: org.members.length })}</h2>{admin && <Button look="primary" icon={<UserPlus />} onClick={() => setInviting(true)}>{t('Invite people')}</Button>}</div>
      {org.members.length > 7 && <input type="search" className="org-find" aria-label={t('Find a person')} placeholder={t('Find a person')} value={find} onChange={(e) => setFind(e.target.value)} />}
      <ul className="rows org-people">{shown.map((m) => {
        const may = admin && m.id !== user.id && (owner || m.role === 'member'), facts = admin ? [m.email, m.seen ? t('last here: {when}', { when: when(m.seen) }) : t('never here yet'), m.files === 1 ? t('1 file') : t('{n} files', { n: m.files ?? 0 })] : [m.email];
        return <li key={m.id} data-off={m.suspended || undefined}><Avatar decorative name={m.name} /><span><b>{m.name}{m.id === user.id && ` (${t('you')})`}</b><small>{facts.join(' · ')}</small>
          <span className="org-tags">{m.role !== 'member' && <i data-look="strong">{ROLE(m.role)}</i>}{m.suspended && <i data-look="bad"><Lock />{t('Locked')}</i>}{admin && !m.managed && m.role !== 'owner' && <i>{t('Own account')}</i>}{admin && (m.mfa ? <i data-look="good"><ShieldCheck />{t('Two-step sign-in')}</i> : <i><ShieldOff />{t('No two-step sign-in')}</i>)}</span></span>
          {may && <Popover menu align="right" label={t('What to do with {name}', { name: m.name })} button={<MoreHorizontal />}>{() => <>
            {owner && (['member', 'admin', 'owner'] as const).filter((r) => r !== m.role).map((r) => <MenuItem key={r} icon={<UserRoundCog />} onClick={() => void role(m, r)}>{t('Make this person: {role}', { role: ROLE(r) })}</MenuItem>)}
            {m.managed && <><MenuItem icon={<KeyRound />} onClick={() => setAsk({ what: 'password', who: m })}>{t('Give a new password')}</MenuItem>{m.mfa && <MenuItem icon={<ShieldOff />} onClick={() => setAsk({ what: 'mfa', who: m })}>{t('Reset two-step sign-in')}</MenuItem>}
              <MenuItem icon={m.suspended ? <LockOpen /> : <Lock />} onClick={() => void lock(m, !m.suspended)}>{m.suspended ? t('Unlock') : t('Lock out')}</MenuItem></>}
            <MenuItem icon={<Trash2 />} onClick={() => setAsk({ what: 'remove', who: m })}>{m.managed ? t('Delete the account') : t('Take out of the organisation')}</MenuItem></>}</Popover>}
        </li>; })}</ul>{!shown.length && <p className="hint">{t('Nobody here has that name.')}</p>}
    </section>
    {admin && !!org.invites?.length && <section><h2>{t('Invitations that still work')}</h2><ul className="rows">{org.invites.map((i) => <li key={i.id}><Link2 /><span><b>{ROLE(i.role)}</b><small>{[i.left === 1 ? t('for 1 more person') : t('for {n} more people', { n: i.left }), t('until {date}', { date: new Date(i.expires).toLocaleDateString(locale) }), i.by].filter(Boolean).join(' · ')}</small></span><IconButton label={t('Copy the link')} onClick={() => void copy(address(i.token))}><Copy /></IconButton><IconButton label={t('End this invitation')} onClick={() => void act(() => api('DELETE', `/org/invites/${i.id}`), t('The link does not work any more.'))}><Trash2 /></IconButton></li>)}</ul></section>}
    {!user.org!.managed && <Leave org={org} me={me} />}
    {inviting && <InviteNew owner={owner} setOrg={setOrg} onClose={() => setInviting(false)} />}
    {ask && <Sure ask={ask} org={org} user={user} onClose={() => setAsk(null)} onDone={(password) => { const { who, what } = ask; setAsk(null); if (password) setGiven({ who, password }); else toast(what === 'mfa' ? t('{name} can sign in with the password alone.', { name: who.name }) : t('{name} is no longer in the organisation.', { name: who.name })); void load(); }} />}
    {given && <Dialog title={t('A new password for {name}', { name: given.who.name })} onClose={() => setGiven(null)}><p>{t('Tell it to this person yourself. It is shown only now. They must choose a password of their own as soon as they sign in.')}</p><p className="org-given"><code>{given.password}</code></p><footer><Button icon={<Copy />} onClick={() => void copy(given.password)}>{t('Copy')}</Button><Button look="primary" onClick={() => setGiven(null)}>{t('Done')}</Button></footer></Dialog>}
  </>;
}

function Leave({ org, me }: { org: Org; me: () => Promise<void> }) {
  const [sure, setSure] = useState(false), last = org.members.length === 1;
  return <section><h2>{last ? t('Close the organisation') : t('Leave the organisation')}</h2><p>{last ? t('You are the only one in it. Your account and files stay as they are. Its rules and activity log are deleted.') : t('Your account and your files stay yours. What others shared with you stays shared until they end it.')}</p><Button look="danger" onClick={() => setSure(true)}>{last ? t('Close it') : t('Leave')}</Button>
    {sure && <Dialog title={last ? t('Close {name}?', { name: org.name }) : t('Leave {name}?', { name: org.name })} onClose={() => setSure(false)}><p>{last ? t('This cannot be undone.') : t('To come back you need a new invitation.')}</p><footer><Button onClick={() => setSure(false)}>{t('Stay')}</Button><Button look="danger" onClick={() => void (async () => { try { await api('POST', '/org/leave'); await me(); go('/settings'); } catch (e) { setSure(false); toast(messageOf(e), { error: true }); } })()}>{last ? t('Close it') : t('Leave')}</Button></footer></Dialog>}</section>;
}

function InviteNew({ owner, setOrg, onClose }: { owner: boolean; setOrg: (o: Org) => void; onClose: () => void }) {
  const [made, setMade] = useState<Invite | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const picture = useMemo(() => { if (!made) return ''; const q = qrcode(0, 'M'); q.addData(address(made.token)); q.make(); return q.createDataURL(5, 12); }, [made]);
  return <Dialog title={t('Invite people')} onClose={onClose}>{made ? <><p>{made.left === 1 ? t('Send this link to one person. It works once.') : t('Send this link, or show the code on a screen. {n} people can use it.', { n: made.left })}</p><img className="qr" src={picture} alt={t('Code to scan')} /><label className="field">{t('The link')}<input readOnly value={address(made.token)} onFocus={(e) => e.target.select()} /></label><footer><Button onClick={onClose}>{t('Done')}</Button><Button look="primary" icon={<Copy />} onClick={() => void copy(address(made.token))}>{t('Copy the link')}</Button></footer></>
    : <form onSubmit={(e) => { const v = values(e); setBusy(true); setError(''); void (async () => { try { const o = await api<Org>('POST', '/org/invites', { role: v.role ?? 'member', uses: Number(v.uses), days: Number(v.days) }); setOrg(o); setMade(o.invites![0]!); } catch (x) { setError(messageOf(x)); } finally { setBusy(false); } })(); }}>
      <p>{t('New people make an account with the link; it belongs to the organisation. Those who have an account already join with it and keep it.')}</p>
      <Field label={t('For how many people')} name="uses" type="number" min={1} max={5000} defaultValue={1} required /><label className="field">{t('How long it works')}<select name="days" defaultValue="14">{[[1, t('A day')], [7, t('A week')], [14, t('Two weeks')], [30, t('A month')], [90, t('Three months')]].map(([n, name]) => <option key={n} value={n}>{name}</option>)}</select></label>
      {owner && <label className="field">{t('They come in as')}<select name="role" defaultValue="member"><option value="member">{t('Member')}</option><option value="admin">{t('Administrator')}</option></select></label>}{error && <p className="error" role="alert">{t(error)}</p>}<footer><Button type="submit" look="primary" disabled={busy}>{t('Make the link')}</Button></footer></form>}</Dialog>;
}

/** What takes a password of the one who asks. */
function Sure({ ask, org, user, onClose, onDone }: { ask: NonNullable<Ask>; org: Org; user: User; onClose: () => void; onDone: (password: string | null) => void }) {
  const { who, what } = ask, name = who.name, [busy, setBusy] = useState(false), [error, setError] = useState(''), gone = what === 'remove' && who.managed;
  const send = async (v: Record<string, string>) => { setBusy(true); setError(''); try { const proof = { password: v.password, ...(v.code ? { code: v.code } : {}) }; onDone(what === 'remove' ? (await api('POST', `/org/members/${who.id}/remove`, { heir: gone ? v.heir || null : null, ...proof }), null) : (await api<{ password: string | null }>('POST', `/org/members/${who.id}/reset`, { what, ...proof })).password); } catch (e) { setError(messageOf(e)); setBusy(false); } };
  const words: Record<string, [string, string, string]> = { password: [t('A new password for {name}?', { name }), t('{name} is signed out everywhere, and sees in their activity that you did this.', { name }), t('Make a new password')], mfa: [t('Reset two-step sign-in of {name}?', { name }), t('For somebody who lost their phone. {name} sees in their activity that you did this.', { name }), t('Reset')], remove: gone ? [t('Delete the account of {name}?', { name }), t('{name} can never sign in again. Their calendar and messages to themselves are deleted. This cannot be undone.', { name }), t('Delete the account')] : [t('Take {name} out?', { name }), t('{name} keeps the account and the files in it. What was shared stays shared until somebody ends it.', { name }), t('Take out')] }, [title, about, yes] = words[what]!;
  return <Dialog title={title} onClose={onClose}><form onSubmit={(e) => void send(values(e))}><p>{about}</p>
    {gone && <label className="field">{t('Who gets their files')}<select name="heir" defaultValue={user.id}>{org.members.filter((m) => m.id !== who.id && !m.suspended).map((m) => <option key={m.id} value={m.id}>{m.id === user.id ? t('{name} (you)', { name: m.name }) : m.name}</option>)}<option value="">{t('Nobody: delete the files for ever')}</option></select></label>}
    <Field label={t('Your own password')} name="password" type="password" required autoComplete="current-password" />{user.mfa && <Field label={t('Code from your authenticator app')} name="code" required autoComplete="one-time-code" />}{error && <p className="error" role="alert">{t(error)}</p>}
    <footer><Button onClick={onClose}>{t('Cancel')}</Button><Button type="submit" look={what === 'remove' ? 'danger' : 'primary'} disabled={busy}>{yes}</Button></footer></form></Dialog>;
}

// ---- Rules -------------------------------------------------------------------------------------------------------------------

const KEEP: [number | null, string][] = [[null, 'For ever'], [30, '30 days'], [90, '90 days'], [180, 'Half a year'], [365, 'A year'], [1095, '3 years'], [2555, '7 years']];
function RulesOf({ org, setOrg, me }: { org: Org; setOrg: (o: Org) => void; me: () => Promise<void> }) {
  const [rules, setRules] = useState(org.rules), [sure, setSure] = useState<{ title: string; words: ReactNode; yes: string; run: () => Promise<void> } | null>(null); useEffect(() => setRules(org.rules), [org.rules]);
  // Shown at once, and put back when the server says no.
  const change = async (r: Partial<Rules>) => { setRules({ ...rules, ...r }); try { setOrg(await api<Org>('PATCH', '/org', { rules: r })); toast(t('Saved.')); } catch (e) { setRules(org.rules); toast(messageOf(e), { error: true }); } };
  const keep = (k: 'trash' | 'messages' | 'log', days: number | null) => { const now = rules[k]; if (days && (!now || days < now)) setSure({ title: t('Delete what is older than {n} days?', { n: days }), words: k === 'trash' ? t('Files and folders of members that have been in the trash for longer are deleted for ever, within the hour.') : k === 'messages' ? t('Messages in chats where everybody is of the organisation are deleted for ever when they are older, within the hour. Chats with people outside are left alone.') : t('Older entries of the activity log are deleted for ever, within the hour.'), yes: t('Delete what is older'), run: () => change({ [k]: days }) }); else void change({ [k]: days }); };
  const { people, links, chats } = org.outside!, over = rules.outside !== 'all' && (links > 0 || (rules.outside === 'none' && people > 0));
  const line = (n: number, one: string, more: string) => (n ? [n === 1 ? one : more.replace('{n}', String(n))] : []), still = [...line(people, t('1 thing is shared with somebody outside'), t('{n} things are shared with people outside')), ...line(links, t('1 open address'), t('{n} open addresses')), ...line(chats, t('1 chat or team with people outside'), t('{n} chats or teams with people outside'))];
  const choice = (id: Rules['outside'], name: string, about: string) => <label className="forms-switch" key={id}><input type="radio" name="outside" checked={rules.outside === id} onChange={() => void change({ outside: id })} /><span>{name}<small>{about}</small></span></label>;
  const time = (k: 'trash' | 'messages' | 'log', name: string) => <label className="field" key={k}>{name}<select value={String(rules[k])} onChange={(e) => keep(k, e.target.value === 'null' ? null : Number(e.target.value))}>{(KEEP.some(([n]) => n === rules[k]) ? KEEP : [...KEEP, [rules[k], t('{n} days', { n: rules[k]! })] as [number, string]]).map(([n, x]) => <option key={String(n)} value={String(n)}>{t(x)}</option>)}</select></label>;
  return <>
    <section><h2>{t('Sharing outside the organisation')}</h2><div className="notice-kinds" role="radiogroup" aria-label={t('Sharing outside the organisation')}>{choice('all', t('With everyone'), t('Also by open links that need no account.'))}{choice('people', t('Only with people by name'), t('They need an account. No open links, and forms are answered after signing in.'))}{choice('none', t('Not at all'), t('Files, folders, calendars, chats, teams, invitations and forms stay among members.'))}</div>
      {still.length > 0 ? <p className="hint">{t('Now: {list}.', { list: still.join(', ') })}{chats > 0 && rules.outside === 'none' && ` ${t('Those chats and teams go on; nothing more can be shared in them. Leave or change them yourselves.')}`}</p> : <p className="hint">{t('Now nothing is shared outside.')}</p>}
      {over && <Button look="danger" onClick={() => setSure({ title: t('End what is shared outside?'), words: t('A rule counts for new sharing. This ends what was shared before and is against the rule now. People outside lose it at once.'), yes: t('End it'), run: async () => { try { setOrg(await api<Org>('POST', '/org/outside/end')); toast(t('Ended.')); } catch (e) { toast(messageOf(e), { error: true }); } } })}>{t('End what the rule forbids')}</Button>}</section>
    <section><h2>{t('Signing in')}</h2><label className="forms-switch"><input type="checkbox" checked={rules.mfa} onChange={(e) => void change({ mfa: e.target.checked })} /><span>{t('Everyone needs two-step sign-in')}<small>{t('Those who have not set it up must do so before they can go on.')}</small></span></label></section>
    <section><h2>{t('How long things are kept')}</h2><div className="org-keep">{time('trash', t('What is in the trash'))}{time('messages', t('Messages in chats'))}{time('log', t('The activity log'))}</div></section>
    <section><h2>{t('Name')}</h2><form key={org.name} onSubmit={(e) => { const { name } = values(e); void (async () => { try { setOrg(await api<Org>('PATCH', '/org', { name })); await me(); toast(t('Saved.')); } catch (x) { toast(messageOf(x), { error: true }); } })(); }}><Field label={t('Name of the organisation')} name="name" defaultValue={org.name} required maxLength={100} /><Button type="submit">{t('Save name')}</Button></form></section>
    {sure && <Dialog title={sure.title} onClose={() => setSure(null)}><p>{sure.words}</p><footer><Button onClick={() => setSure(null)}>{t('Cancel')}</Button><Button look="danger" onClick={() => { setSure(null); void sure.run(); }}>{sure.yes}</Button></footer></Dialog>}
  </>;
}

// ---- Activity ----------------------------------------------------------------------------------------------------------------

function Log({ org }: { org: Org }) {
  const [who, setWho] = useState(''), [list, setList] = useState<Entry[] | null>(null), [more, setMore] = useState(false), [problem, setProblem] = useState(''), query = (before?: number) => `/org/log?${new URLSearchParams({ ...(who ? { who } : {}), ...(before ? { before: String(before) } : {}) })}`;
  useEffect(() => { let here = true; api<{ entries: Entry[]; more: boolean }>('GET', query()).then((r) => { if (here) { setList(r.entries); setMore(r.more); setProblem(''); } }).catch((e) => here && setProblem(messageOf(e))); return () => { here = false; }; }, [who]);
  const older = async () => { try { const r = await api<{ entries: Entry[]; more: boolean }>('GET', query(list!.at(-1)!.id)); setList([...list!, ...r.entries]); setMore(r.more); } catch (e) { toast(messageOf(e), { error: true }); } };
  const table = async () => { try { download(await (await request('GET', `/org/log?format=csv${who ? `&who=${who}` : ''}`)).blob(), `${org.name} activity.csv`); } catch (e) { toast(messageOf(e), { error: true }); } };
  return <section><h2>{t('Activity')}</h2><p>{t('Signing in, sharing, deleting and what administrators do. Not what people write or read.')}</p>
    <div className="org-top"><label className="field">{t('Who')}<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">{t('Everyone')}</option>{org.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label><Button icon={<Download />} onClick={() => void table()}>{t('Download as a table')}</Button></div>
    {problem && <p className="error" role="alert">{t(problem)}</p>}
    <ul className="rows org-log" aria-label={t('Activity')}>{list?.map((e) => <li key={e.id}><span><b>{e.who ?? t('Somebody who is gone')}</b><span>{t(ACTIONS[e.action] ?? e.action)}{e.title && <> “{e.title}”</>}{e.with && <>: {e.with}</>}{e.role && ROLES[e.role] && ` (${t(ROLES[e.role]!)})`}</span></span><small>{when(e.at)}{e.ip && <><br />{e.ip}</>}</small></li>)}</ul>{list && !list.length && <p className="hint">{t('Nothing yet.')}</p>}{more && <Button onClick={() => void older()}>{t('Show older')}</Button>}</section>;
}
const ROLES: Record<string, string> = { viewer: 'can read', editor: 'can change', owner: 'Owner', admin: 'Administrator', member: 'Member' };

// ---- Coming in ---------------------------------------------------------------------------------------------------------------

/** For somebody who is signed in and opened an invitation. */
export function Join({ token, user, onUser }: { token: string; user: User; onUser: (u: User) => void }) {
  const [to, setTo] = useState<{ name: string } | null>(null), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { document.title = `${t('Invitation')} · Baobab Office`; api<{ name: string }>('GET', `/join/${token}`).then(setTo).catch((e) => setProblem(messageOf(e))); }, [token]);
  const join = async () => { setBusy(true); try { await api('POST', `/join/${token}`); onUser((await api<{ user: User }>('GET', '/me')).user); go('/organisation', true); } catch (e) { setProblem(messageOf(e)); if (e instanceof ApiError && e.status === 0) setBusy(false); } };
  return <main className="sorry org-join"><UserPlus />{problem ? <><h1>{t('This invitation cannot be used')}</h1><p role="alert">{t(problem)}</p><Button look="primary" onClick={() => go('/')}>{t('Go to Home')}</Button></> : to && <><h1>{t('Join {name}?', { name: to.name })}</h1><p>{t('You join as {name}, {email}. The account and your files stay yours, and you can leave whenever you want.', { name: user.name, email: user.email })}</p>
    <ul><li>{t('Administrators see your name, your email, when you were last here, and what you share and delete from now on.')}</li><li>{t('They cannot open your files or messages, or change your password.')}</li><li>{t('The rules of the organisation count for what you share.')}</li></ul><div className="org-top"><Button onClick={() => go('/')}>{t('Not now')}</Button><Button look="primary" disabled={busy} onClick={() => void join()}>{t('Join')}</Button></div></>}</main>;
}
