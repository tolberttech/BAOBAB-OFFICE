/** Conversations beside a file: the same panel for comments on cells and on slides. */
import { Check, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { User } from '../api.ts';
import { t, when } from '../i18n.ts';
import { Avatar, Button, IconButton } from './kit.tsx';

export interface Said { id: string; by: string; name: string; at: number; text: string; done?: 1 }
/** A comment with its answers. `label` says what it is about, `here` whether that is chosen now. */
export interface Thread { label: string; here: boolean; list: Said[] }
interface Props {
  threads: Thread[]; user: User; owner: boolean; editable: boolean; /** What a new comment would be about, and nothing when it has one already. */ place: string | null; empty: string;
  /** Whether the box for a new comment is open. */ writing: boolean; onWriting: (on: boolean) => void;
  onGo: (x: Thread) => void; /** Adds a comment, or an answer to one. Says whether that worked. */ onSay: (to: Thread | null, text: string) => boolean; onFinish: (x: Thread, done: boolean) => void; onRemove: (ids: string[]) => void;
}
export function Talk({ threads, user, owner, editable, place, empty, writing, onWriting, onGo, onSay, onFinish, onRemove }: Props) {
  const [finished, setFinished] = useState(false), shown = threads.filter((x) => finished || !x.list[0]!.done), done = threads.filter((x) => x.list[0]!.done).length, textOf = (f: HTMLFormElement) => String(new FormData(f).get('text'));
  return (
    <div className="comments">
      {editable && place !== null && (writing
        ? <form className="comment draft" onSubmit={(e) => { e.preventDefault(); if (onSay(null, textOf(e.currentTarget))) onWriting(false); }}><blockquote>{place}</blockquote><textarea name="text" aria-label={t('Your comment')} placeholder={t('Write a comment')} autoFocus rows={3} required maxLength={5000} /><footer><Button onClick={() => onWriting(false)}>{t('Cancel')}</Button><Button type="submit" look="primary">{t('Comment')}</Button></footer></form>
        : <Button onClick={() => onWriting(true)}>{t('Comment on {place}', { place })}</Button>)}
      {!shown.length && !writing && <p className="hint">{empty}</p>}
      {shown.map((x) => (
        <article key={x.list[0]!.id} className={x.list[0]!.done ? 'comment resolved' : x.here ? 'comment chosen-cell' : 'comment'}>
          <button type="button" className="quoted" onClick={() => onGo(x)}>{x.label}</button>
          {x.list.map((n, i) => <div key={n.id} className="said"><Avatar name={n.name || '?'} /><div><b>{n.name || t('Someone')}</b> {n.at > 1e11 && <small>{when(new Date(n.at))}</small>}<p>{n.text}</p></div>{editable && (n.by === user.id || owner) && <IconButton label={t('Delete comment')} onClick={() => onRemove(i ? [n.id] : x.list.map((m) => m.id))}><Trash2 /></IconButton>}</div>)}
          {editable && <form onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget; if (onSay(x, textOf(f))) f.reset(); }}><input name="text" aria-label={t('Reply')} placeholder={t('Reply')} maxLength={5000} /><IconButton label={x.list[0]!.done ? t('Open again') : t('Mark as done')} onClick={() => onFinish(x, !x.list[0]!.done)}>{x.list[0]!.done ? <RotateCcw /> : <Check />}</IconButton></form>}
        </article>
      ))}
      {done > 0 && <Button look="quiet" onClick={() => setFinished(!finished)}>{finished ? t('Hide finished comments') : t('Show {n} finished', { n: done })}</Button>}
    </div>
  );
}
