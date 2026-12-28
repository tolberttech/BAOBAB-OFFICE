/** Comments on slides and on the things on them. */
import { slideName, threadsOf, type Slide } from '@baobab/slides';
import type { User } from '../api.ts';
import { t } from '../i18n.ts';
import { Talk, type Thread } from '../ui/Talk.tsx';
import type { SlideDesk } from './desk.ts';
import { nameOf } from './View.tsx';

export const openTalks = (s: Slide) => threadsOf(s).filter((x) => !x[0]!.done);
export function CommentsPanel({ desk, user, owner, writing, onWriting }: { desk: SlideDesk; user: User; owner: boolean; writing: boolean; onWriting: (on: boolean) => void }) {
  const now = desk.s, one = desk.one && !desk.one.fixed ? desk.one : null, name = (s: Slide, n: number) => [t('Slide {n}', { n: n + 1 }), slideName(s)].filter(Boolean).join(' · ');
  // Those of this slide come first, then the others in the order of the slides.
  const all = desk.slides.flatMap((s, n) => threadsOf(s).map((list): Thread & { slide: string; item?: string } => { const i = s.items.find((x) => x.id === list[0]!.item); return { list, slide: s.id, item: i?.id, label: i ? `${t('Slide {n}', { n: n + 1 })} · ${nameOf(i)}` : name(s, n), here: s.id === now?.id && (one ? i?.id === one.id : true) }; })).sort((a, b) => Number(b.slide === now?.id) - Number(a.slide === now?.id)), at = (x: Thread) => x as (typeof all)[number], { deck } = desk;
  const slideOf = (id: string) => all.find((x) => x.list.some((n) => n.id === id))?.slide;
  return <Talk threads={all} user={user} owner={owner} editable={desk.editable} place={!now ? null : one ? nameOf(one) : t('this slide')} empty={t('There are no comments in this presentation.')} writing={writing} onWriting={onWriting}
    onGo={(x) => { const { slide, item } = at(x); if (desk.s?.id !== slide) desk.go(slide); desk.select(item ? [item] : []); }}
    onSay={(to, text) => !!deck.say(to ? at(to).slide : now!.id, { by: user.id, name: user.name, text, ...(to ? { to: to.list[0]!.id } : one ? { item: one.id } : {}) })}
    onFinish={(x, done) => deck.finishTalk(at(x).slide, x.list[0]!.id, done)} onRemove={(ids) => { const s = slideOf(ids[0]!); if (s) deck.removeTalk(s, ids); }} />;
}
