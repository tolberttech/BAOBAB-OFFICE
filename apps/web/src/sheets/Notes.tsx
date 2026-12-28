/** Comments on cells: conversations that stay with their cell when rows move. */
import { Check, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { address } from '@baobab/sheets';
import type { User } from '../api.ts';
import { t, when } from '../i18n.ts';
import { Avatar, Button, IconButton } from '../ui/kit.tsx';
import type { Desk } from './desk.ts';

export function NotesPanel({ desk, user, owner, writing, onWriting }: { desk: Desk; user: User; owner: boolean; /** Whether the box for a new comment is open. */ writing: boolean; onWriting: (on: boolean) => void }) {
  const s = desk.s!, { book, sel } = desk, [finished, setFinished] = useState(false), all = book.notesOf(s), shown = all.filter((x) => finished || !x.list[0]!.done), done = all.filter((x) => x.list[0]!.done).length, here = address(sel.r, sel.c), taken = all.some((x) => x.r === sel.r && x.c === sel.c && !x.list[0]!.done);
  const say = (r: number, c: number, text: string) => desk.run(() => book.addNote(s, r, c, { by: user.id, name: user.name, text }));
  return (
    <div className="comments">
      {desk.editable && (writing && !taken
        ? <form className="comment draft" onSubmit={(e) => { e.preventDefault(); if (say(sel.r, sel.c, String(new FormData(e.currentTarget).get('text')))) onWriting(false); }}><blockquote>{here}</blockquote><textarea name="text" aria-label={t('Your comment')} placeholder={t('Write a comment')} autoFocus rows={3} required maxLength={5000} /><footer><Button onClick={() => onWriting(false)}>{t('Cancel')}</Button><Button type="submit" look="primary">{t('Comment')}</Button></footer></form>
        : !taken && <Button onClick={() => onWriting(true)}>{t('Comment on {place}', { place: here })}</Button>)}
      {!shown.length && !writing && <p className="hint">{t('There are no comments on this sheet.')}</p>}
      {shown.map(({ r, c, list }) => (
        <article key={list[0]!.id} className={list[0]!.done ? 'comment resolved' : r === sel.r && c === sel.c ? 'comment chosen-cell' : 'comment'}>
          <button type="button" className="quoted" onClick={() => { desk.select(r, c); desk.reveal++; }}>{address(r, c)}{book.text(s, r, c) ? ` · ${book.text(s, r, c).slice(0, 80)}` : ''}</button>
          {list.map((x, i) => <div key={x.id} className="said"><Avatar name={x.name || '?'} /><div><b>{x.name || t('Someone')}</b> {x.at > 1e11 && <small>{when(new Date(x.at))}</small>}<p>{x.text}</p></div>{desk.editable && (x.by === user.id || owner) && <IconButton label={t('Delete comment')} onClick={() => desk.run(() => book.removeNotes(i ? [x.id] : list.map((n) => n.id)))}><Trash2 /></IconButton>}</div>)}
          {desk.editable && <form onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget; if (say(r, c, String(new FormData(f).get('text')))) f.reset(); }}><input name="text" aria-label={t('Reply')} placeholder={t('Reply')} maxLength={5000} /><IconButton label={list[0]!.done ? t('Open again') : t('Mark as done')} onClick={() => desk.run(() => book.finishNote(list[0]!.id, !list[0]!.done))}>{list[0]!.done ? <RotateCcw /> : <Check />}</IconButton></form>}
        </article>
      ))}
      {done > 0 && <Button look="quiet" onClick={() => setFinished(!finished)}>{finished ? t('Hide finished comments') : t('Show {n} finished', { n: done })}</Button>}
    </div>
  );
}
