/** Comments on cells: conversations that stay with their cell when rows move. */
import { address } from '@baobab/sheets';
import type { User } from '../api.ts';
import { t } from '../i18n.ts';
import { Talk } from '../ui/Talk.tsx';
import type { Desk } from './desk.ts';

export function NotesPanel({ desk, user, owner, writing, onWriting }: { desk: Desk; user: User; owner: boolean; writing: boolean; onWriting: (on: boolean) => void }) {
  const s = desk.s!, { book, sel } = desk, all = book.notesOf(s).map((x) => { const said = book.said(s, x.r, x.c).text; return { ...x, label: `${address(x.r, x.c)}${said ? ` · ${said.slice(0, 80)}` : ''}`, here: x.r === sel.r && x.c === sel.c }; }), at = (x: object) => x as (typeof all)[number];
  return <Talk threads={all} user={user} owner={owner} editable={desk.editable} place={all.some((x) => x.here && !x.list[0]!.done) ? null : address(sel.r, sel.c)} empty={t('There are no comments on this sheet.')} writing={writing} onWriting={onWriting}
    onGo={(x) => { desk.select(at(x).r, at(x).c); desk.reveal++; }} onSay={(to, text) => { const p = to ? at(to) : sel; return desk.run(() => book.addNote(s, p.r, p.c, { by: user.id, name: user.name, text })); }}
    onFinish={(x, done) => desk.run(() => book.finishNote(x.list[0]!.id, done))} onRemove={(ids) => desk.run(() => book.removeNotes(ids))} />;
}
