import { Building2, CalendarDays, FilePlus2, FileSpreadsheet, House, Keyboard, ListChecks, ListTodo, NotebookText, SquareKanban, LogOut, MessagesSquare, Moon, Presentation, Settings, Upload } from 'lucide-react';

import { flushSync } from 'react-dom';
import { createElement, useEffect, useRef, useState, type ReactNode } from 'react';
import { TEMPLATES } from '@baobab/docs/templates';
import { SHEET_TEMPLATES } from '@baobab/sheets/templates';
import { NOTEBOOK_TEMPLATES } from '@baobab/notes/templates';
import { PLAN_TEMPLATES } from '@baobab/plans/templates';
import { FORM_TEMPLATES } from '@baobab/forms/templates';
import { SLIDE_TEMPLATES } from '@baobab/slides/templates';
import { importPicked, newDocument, newForm, newNotebook, newPlan, newPresentation, newSpreadsheet } from './actions.ts';
import { api, pathOf, type FileInfo, type User } from './api.ts';
import { KindIcon } from './Files.tsx';
import { t } from './i18n.ts';
import { local } from './local.ts';
import { go } from './router.ts';
import { teamStore } from './teams/store.ts';
import { listPanels } from './ui/kit.tsx';
import { applyTheme } from './theme.ts';

interface Item { id: string; icon: ReactNode; label: string; note?: string | undefined; /** The words around what was found in a file. */ hit?: ReactNode; run: () => void }

/** The tools of the app that is open: what stands in its top bar, its toolbar and beside its panels, with the same names and pictures. */
function toolsHere(): Item[] {
  const seen = new Set<string>(), out: Item[] = [], nameOf = (b: HTMLElement) => (b.getAttribute('aria-label') ?? b.querySelector('span:not(.no-icon)')?.textContent ?? b.textContent ?? '').trim(), art = (b: HTMLElement) => { const svg = b.querySelector('svg')?.cloneNode(true); return createElement('i', { className: 'tool-art', ref: (el: HTMLElement | null) => { if (el && svg) el.replaceChildren(svg); } }); };
  for (const b of document.querySelectorAll<HTMLButtonElement>('.under .toolbar button, .under .rail button, .under .bar button, .under .pdf-tools button')) {
    const label = nameOf(b); if (!label || b.disabled || seen.has(label) || !b.getClientRects().length) continue; seen.add(label);
    const keys = b.getAttribute('title')?.match(/\(([^()]*(?:Ctrl|Alt|Shift|F\d)[^()]*)\)$/)?.[1];
    out.push({ id: `tool-${out.length}`, icon: art(b), label, note: keys ?? t('Tool'),
      // After this window has gone and the place in the file has the keys again, as if the person had pressed the button.
      run: () => { setTimeout(() => b.click(), 30); } });
  }
  // And what stands in the menus: chosen here, the menu opens and it is pressed there.
  for (const panel of document.querySelectorAll<HTMLElement>('.under .toolbar [data-listed], .under .bar [data-listed]')) {
    const opener = panel.previousElementSibling as HTMLButtonElement, menu = nameOf(opener);
    for (const b of panel.querySelectorAll<HTMLButtonElement>('button')) {
      const label = nameOf(b); if (b.disabled || seen.has(label) || !/\p{L}{3}/u.test(label) || /^[#\d]/.test(label)) continue; seen.add(label);
      out.push({ id: `tool-${out.length}`, icon: art(b), label, note: menu, run: () => { setTimeout(() => { opener.click(); let tries = 0; const press = () => { const there = opener.nextElementSibling, hit = there && !there.hasAttribute('data-listed') ? [...there.querySelectorAll<HTMLButtonElement>('button')].find((x) => nameOf(x) === label) : null; if (hit) hit.click(); else if (tries++ < 40) setTimeout(press, 25); }; press(); }, 30); } });
    }
  }
  return out;
}

/** A line around the first place where the last word stands. Nothing when the title says it already. */
function place(hit: string | undefined, title: string, query: string): ReactNode {
  const word = query.match(/[\p{L}\p{N}]+/gu)?.at(-1)?.toLowerCase(); if (!hit || !word || title.toLowerCase().includes(word)) return null;
  const line = hit.replace(/\s+/g, ' '), low = line.toLowerCase(), at = low.length === line.length ? low.indexOf(word) : -1; if (at < 0) return line;
  const first = at > 38 ? line.indexOf(' ') + 1 : 0, from = first <= at ? first : 0;
  return <>{from > 0 && '… '}{line.slice(from, at)}<mark>{line.slice(at, at + word.length)}</mark>{line.slice(at + word.length)}</>;
}

/** Ctrl+K from anywhere: find a file by any word in it, or start something. */
export function CommandPalette({ user, onClose, onSignOut, onKeys }: { onKeys: () => void; user: User; onClose: () => void; onSignOut: () => void }) {
  const [query, setQuery] = useState(''), [found, setFound] = useState<{ q: string; files: FileInfo[] }>({ q: '', files: [] }), [at, setAt] = useState(0), dialog = useRef<HTMLDialogElement>(null), [tools, setTools] = useState<Item[]>([]), [also, setAlso] = useState(new Map<string, string>());
  useEffect(() => { if (!dialog.current!.open) dialog.current!.showModal(); }, []);
  useEffect(() => {
    if (!/^\/[dspfqnt]\//.test(location.pathname)) return;
    const timer = setTimeout(() => { try { flushSync(() => listPanels(true)); setTools(toolsHere()); } finally { listPanels(false); } });
    void import('./otherwords.ts').then((m) => setAlso(new Map(Object.entries(m.OTHER_WORDS).map(([k, v]) => [t(k), v]))), () => {}); return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    let current = true;
    const run = async () => {
      const q = query.trim().toLowerCase();
      const here = (await (await local()).getAll('files')).filter((f) => !f.trashedAt && f.title.toLowerCase().includes(q)).sort((a, b) => (b.openedAt ?? b.updatedAt).localeCompare(a.openedAt ?? a.updatedAt));
      if (current) setFound({ q, files: here.slice(0, 6) });
      if (!q) return;
      const more = await api<{ files: FileInfo[] }>('GET', `/files?q=${encodeURIComponent(q)}`).catch(() => null);
      if (current && more) setFound({ q, files: [...here.slice(0, 4), ...more.files.filter((f) => !here.slice(0, 4).some((h) => h.id === f.id))].slice(0, 8) });
    };
    const timer = setTimeout(run, query ? 180 : 0);
    return () => { current = false; clearTimeout(timer); };
  }, [query]);
  const commands: Item[] = [
    { id: 'new', icon: <FilePlus2 />, label: t('New blank document'), run: () => newDocument(user) },
    { id: 'new-sheet', icon: <FileSpreadsheet />, label: t('New blank spreadsheet'), run: () => newSpreadsheet(user) },
    { id: 'new-deck', icon: <Presentation />, label: t('New blank presentation'), run: () => newPresentation(user) },
    { id: 'new-form', icon: <ListChecks />, label: t('New blank form'), run: () => newForm(user) },
    { id: 'new-plan', icon: <SquareKanban />, label: t('New blank plan'), run: () => newPlan(user) },
    { id: 'import', icon: <Upload />, label: t('Open a Word, Excel, PowerPoint, PDF or CSV file from this device'), run: () => importPicked(user) },
    ...TEMPLATES.map((x) => ({ id: x.id, icon: <FilePlus2 />, label: t('New: {name}', { name: t(x.name) }), run: () => newDocument(user, x.id) })),
    ...SHEET_TEMPLATES.filter((x) => x.id !== 'blank').map((x) => ({ id: `sheet-${x.id}`, icon: <FileSpreadsheet />, label: t('New: {name}', { name: t(x.name) }), run: () => newSpreadsheet(user, x.id) })),
    ...SLIDE_TEMPLATES.filter((x) => x.id !== 'blank').map((x) => ({ id: `deck-${x.id}`, icon: <Presentation />, label: t('New: {name}', { name: t(x.name) }), run: () => newPresentation(user, x.id) })),
    ...FORM_TEMPLATES.filter((x) => x.id !== 'blank').map((x) => ({ id: `form-${x.id}`, icon: <ListChecks />, label: t('New: {name}', { name: t(x.name) }), run: () => newForm(user, x.id) })),
    ...NOTEBOOK_TEMPLATES.map((x) => ({ id: `notebook-${x.id}`, icon: <NotebookText />, label: t('New: {name}', { name: t(x.name) }), run: () => newNotebook(user, x.id) })),
    ...PLAN_TEMPLATES.filter((x) => x.id !== 'blank').map((x) => ({ id: `plan-${x.id}`, icon: <SquareKanban />, label: t('New: {name}', { name: t(x.name) }), run: () => newPlan(user, x.id) })), { id: 'tasks', icon: <ListTodo />, label: t('Go to my tasks'), run: () => go('/tasks') },
    { id: 'home', icon: <House />, label: t('Go to Home'), run: () => go('/') }, { id: 'teams', icon: <MessagesSquare />, label: t('Go to Teams'), run: () => go('/teams') }, { id: 'calendar', icon: <CalendarDays />, label: t('Go to Calendar'), run: () => go('/calendar') }, { id: 'org', icon: <Building2 />, label: user.org ? t('Go to {name}', { name: user.org.name }) : t('Start an organisation'), run: () => go('/organisation') }, { id: 'settings', icon: <Settings />, label: t('Settings'), run: () => go('/settings') },
    { id: 'theme', icon: <Moon />, label: t('Switch between light and dark'), run: () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark') },
    { id: 'keys', icon: <Keyboard />, label: t('Keyboard shortcuts'), note: 'Ctrl /', run: onKeys },
    { id: 'out', icon: <LogOut />, label: t('Sign out'), run: onSignOut },
  ];
  // What was found for other words must not be opened by someone who types fast.
  const q = query.trim().toLowerCase(), files = found.q === q ? found.files : found.files.filter((f) => f.title.toLowerCase().includes(q)), shown = commands.filter((c) => c.label.toLowerCase().includes(q));
  const store = teamStore(user), chats = q ? store.chats.map((c) => ({ id: c.id, icon: <MessagesSquare />, label: store.nameOf(c), note: c.team ? store.team(c.team)?.name : t('Chat'), run: () => go(`/teams/${c.id}`) })).filter((c) => c.label.toLowerCase().includes(q)).slice(0, 5) : [];
  // First what begins with the words, then what has them somewhere. Last what people also call it; then every word must be found.
  const said = q.split(/\s+/), rank = (x: Item) => { const l = x.label.toLowerCase(); if (l.startsWith(q)) return 0; if (l.includes(q)) return 1; const all = `${l} ${also.get(x.label) ?? ''} ${x.note?.toLowerCase() ?? ''}`, own = `${l} ${also.get(x.label) ?? ''}`; return q.length > 2 && said.every((w) => all.includes(w)) && said.some((w) => own.includes(w)) ? 2 : 9; }, hands = q ? tools.map((x) => [rank(x), x] as const).filter(([n]) => n < 9).sort(([a], [b]) => a - b).map(([, x]) => x).slice(0, 8) : [];
  const items: Item[] = [...hands, ...chats, ...files.map((f) => ({ id: f.id, icon: <KindIcon file={f} />, label: f.title, hit: place(f.hit, f.title, q), note: f.role === 'owner' ? '' : f.owner, run: () => go(pathOf(f)) })), ...(q ? shown : shown.slice(0, 7))];
  const chosen = Math.min(at, Math.max(0, items.length - 1));
  const choose = (i: Item | undefined) => { if (i) { onClose(); i.run(); } };
  return (
    <dialog ref={dialog} className="palette" aria-label={t('Search and commands')} onCancel={(e) => { e.preventDefault(); onClose(); }} onClose={(e) => { if (e.target === e.currentTarget) onClose(); }} onMouseDown={(e) => { if (e.target === dialog.current) onClose(); }}>
      <input autoFocus role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={items[chosen] && `palette-${items[chosen].id}`} placeholder={t('Find a file, or type what you want to do')} value={query} onChange={(e) => { setQuery(e.target.value); setAt(0); }}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt((chosen + 1) % items.length); } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((chosen - 1 + items.length) % items.length); } else if (e.key === 'Enter') { e.preventDefault(); choose(items[chosen]); } }} />
      <ul id="palette-list" role="listbox">
        {items.map((i, n) => <li key={i.id} id={`palette-${i.id}`} role="option" aria-selected={n === chosen} onMouseMove={() => setAt(n)} onClick={() => choose(i)}>{i.icon}<span>{i.label}{i.hit && <small>{i.hit}</small>}</span>{i.note && <small>{i.note}</small>}</li>)}
        {!items.length && <li className="none">{t('Nothing found.')}</li>}
      </ul>
    </dialog>
  );
}
