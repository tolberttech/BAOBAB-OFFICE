/** Master pages on the screen: the list on the left, the bar above, and the switches for what stands on every slide. */
import './look.css';
import { CopyPlus, ImagePlus, LayoutTemplate, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { changedMasters, footItem, footOf, isOwn, masterOf, pageOf, PLACE_ROLES, placeItem, type Foot, type Presentation } from '@baobab/slides';
import { t } from '../i18n.ts';
import { Button, toast } from '../ui/kit.tsx';
import { pageName } from './names.ts';
import type { SlideDesk } from './desk.ts';
import { Text } from '../sheets/GridEdit.tsx';
import { SlideView } from './View.tsx';

export function MasterThumbs({ desk, show }: { desk: SlideDesk; show: Presentation }) {
  const list = useRef<HTMLUListElement>(null), now = desk.s?.id, all = desk.slides; useEffect(() => { list.current?.querySelector('[data-now=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [now]);
  const key = (e: KeyboardEvent) => { const l = e.key.toLowerCase(); if ((e.ctrlKey || e.metaKey) && (l === 'z' || l === 'y')) { e.preventDefault(); if (l === 'y' || e.shiftKey) desk.redo(); else desk.undo(); return; } const by = ({ ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 } as Record<string, number>)[e.key], to = by ? all[desk.index + by] : e.key === 'Home' ? all[0] : e.key === 'End' ? all.at(-1) : undefined; if (by || to) e.preventDefault(); if (to) desk.go(to.id); if (e.key === 'Escape') desk.leaveMasters(); };
  return <div className="thumbs masters"><ul ref={list} role="listbox" tabIndex={0} aria-label={t('Master slides')} aria-activedescendant={now && `slide-${now}`} onKeyDown={key}>
    {all.map((s) => <li key={s.id} id={`slide-${s.id}`} role="option" aria-selected={s.id === now} data-now={s.id === now} data-every={pageOf(s.id) === 'all'} onClick={() => { desk.go(s.id); list.current?.focus({ preventScroll: true }); }}><div className="thumb-slide" aria-hidden="true" inert><SlideView slide={s} show={show} file={desk.file} scale={168 / show.size.w} hints /></div><span>{pageName(pageOf(s.id)!, show)}</span></li>)}
  </ul></div>;
}
/** The main design, and the others by their names. */
export const DesignNames = ({ show }: { show: Presentation }) => <><option value="">{t('Main design')}</option>{show.designs?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</>;
const ROLE_NAMES = { title: 'Title', subtitle: 'Subtitle', body: 'Text', body2: 'Second text', picture: 'Picture' } as const;
export function MasterBar({ desk }: { desk: SlideDesk }) {
  const show = desk.show, page = pageOf(desk.s?.id ?? ''), own = isOwn(page) ? page : null, free = own ? PLACE_ROLES.filter((r) => !desk.s!.items.some((i) => i.role === r)) : [], changed = !!page && !own && changedMasters(show).some((m) => pageOf(m.id) === page);
  return <div className="notice master-bar" role="region" aria-label={t('Master slides')}><LayoutTemplate aria-hidden="true" /><p><b>{t('Master slides')}: {page && pageName(page, show)}.</b> {page === 'all' ? t('What you put here stands on every slide, behind its words.') : t('Move and style the places here. Slides with this layout follow, unless you changed them by hand.')}</p>
    {show.designs && <label className="field">{t('Design')}<select value={desk.design} onChange={(e) => desk.enterMasters('all', e.target.value)}><DesignNames show={show} /></select></label>}
    {own && <><Text key={own} label={t('Name of the layout')} value={pageName(own, show)} onChange={(v) => { if (v.trim()) desk.deck.nameLayout(own, v, desk.design); }} />
      <label className="field">{t('Add a place')}<select value="" disabled={!free.length} onChange={(e) => { const r = free.find((x) => x === e.target.value); if (r) desk.select(desk.deck.addItems(desk.s!.id, [placeItem(r, show.size)])); }}><option value="">{t('Add…')}</option>{free.map((r) => <option key={r} value={r}>{t(ROLE_NAMES[r])}</option>)}</select></label>
      <Button icon={<Trash2 />} onClick={() => { if (!desk.removeLayout(own)) toast(t('Slides have this layout. Give them another one first.'), { error: true }); }}>{t('Delete layout')}</Button></>}
    <Button icon={<CopyPlus />} onClick={() => { if (!desk.addLayout(t('New layout'))) toast(t('There are too many layouts in this presentation.'), { error: true }); }}>{t('New layout like this')}</Button>
    {changed && <Button icon={<RotateCcw />} onClick={() => desk.resetPage(page!)}>{t('Usual look')}</Button>}<Button look="primary" onClick={() => desk.leaveMasters()}>{t('Back to the slides')}</Button></div>;
}
/** Numbers, the day, a footer and a logo, without having to know what a master slide is. */
export function EverySlide({ desk, onLogo }: { desk: SlideDesk; onLogo: () => void }) {
  const show = desk.show, footer = footOf(show, 'footer'), titles = masterOf(show, 'title'), any = !!masterOf(show, 'all')?.items.length;
  const put = (kind: Foot, words: string | null) => { const { deck } = desk, was = footOf(show, kind), all = deck.openMaster('all', show.design); if (words === null) { if (was) deck.removeItems(all, [was.id]); } else if (was) deck.setText(all, was.id, (p) => [{ ...p[0], runs: [{ ...p[0]?.runs[0], text: words }] }]); else deck.addItems(all, [footItem(kind, show.size, words)]); };
  const check = (kind: Foot, label: string) => <label className="check"><input type="checkbox" checked={!!footOf(show, kind)} onChange={(e) => put(kind, e.target.checked ? '' : null)} />{label}</label>;
  return <section><h3>{t('On every slide')}</h3>{check('number', t('Numbers of the slides'))}{check('date', t('Today’s date'))}
    <Text label={t('Words at the bottom')} value={footer?.text.map((p) => p.runs.map((r) => r.text).join('')).join(' ') ?? ''} onChange={(v) => put('footer', v.trim() || null)} />
    <div className="buttons"><Button icon={<ImagePlus />} onClick={onLogo}>{t('Add a logo')}</Button>{!desk.master && <Button icon={<LayoutTemplate />} onClick={() => desk.enterMasters()}>{t('Change the master slides')}</Button>}</div>
    {any && <label className="check"><input type="checkbox" checked={!titles?.plain} onChange={(e) => { const on = e.target.checked; desk.deck.setSlide([desk.deck.openMaster('title', show.design)], { plain: on ? undefined : 1 }); }} />{t('On title slides too')}</label>}
    {!desk.master && <p className="hint">{t('Master slides hold what all slides share: a logo, colours, and where the words stand.')}</p>}</section>;
}
