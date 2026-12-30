/** Shows with only some of the slides, in an order of their own: one presentation, and a fitting show for each audience. */
import './look.css';
import { ArrowDown, ArrowUp, Clapperboard, Download, Pencil, Play, Plus, Printer, Trash2, X } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { MAX_SHOWS, slideName, type OwnShow } from '@baobab/slides';
import { t } from '../i18n.ts';
import { Button, Dialog, Field, IconButton, toast } from '../ui/kit.tsx';
import type { SlideDesk } from './desk.ts';
import { Thumb } from './View.tsx';

interface Ways { onPlay: (id: string) => void; onPrint: (id: string) => void; onSave: (id: string) => void; onFilm: (id: string) => void }
const many = (n: number) => (n === 1 ? t('1 slide') : t('{n} slides', { n }));

export default function OwnShows({ desk, onClose, ...ways }: { desk: SlideDesk; onClose: () => void } & Ways) {
  useSyncExternalStore(desk.subscribe, desk.snapshot); const shows = desk.deck.read().shows ?? [], [open, setOpen] = useState<OwnShow | 'new' | null>(shows.length ? null : 'new');
  if (open && desk.editable) return <Editor desk={desk} old={open === 'new' ? null : open} onClose={() => (shows.length || open !== 'new' ? setOpen(null) : onClose())} onDone={() => setOpen(null)} />;
  return <Dialog title={t('Shows with some of the slides')} onClose={onClose}>
    {shows.length ? <ul className="own-shows">{shows.map((w) => { const none = !w.slides.length, name = w.name; return <li key={w.id}><span><b>{name}</b><small>{many(w.slides.length)}</small></span>
      <Button look="gold" icon={<Play />} disabled={none} aria-label={t('Present {name}', { name })} onClick={() => ways.onPlay(w.id)}>{t('Present')}</Button>
      <span className="buttons"><IconButton label={t('Print {name}', { name })} disabled={none} onClick={() => ways.onPrint(w.id)}><Printer /></IconButton><IconButton label={t('Download {name} as a PowerPoint file', { name })} disabled={none} onClick={() => ways.onSave(w.id)}><Download /></IconButton><IconButton label={t('Save {name} as a film', { name })} disabled={none} onClick={() => ways.onFilm(w.id)}><Clapperboard /></IconButton>
        {desk.editable && <><IconButton label={t('Change {name}', { name })} onClick={() => setOpen(w)}><Pencil /></IconButton><IconButton label={t('Delete {name}', { name })} onClick={() => { desk.deck.removeShow(w.id); toast(t('The show is gone. Its slides are still there.'), { action: { label: t('Undo'), run: () => desk.deck.undoer.undo() } }); }}><Trash2 /></IconButton></>}</span></li>; })}</ul> : <p>{t('There are none yet.')}</p>}
    <footer className="actions">{desk.editable && shows.length < MAX_SHOWS && <Button icon={<Plus />} onClick={() => setOpen('new')}>{t('New show')}</Button>}<Button look="primary" onClick={onClose}>{t('Done')}</Button></footer></Dialog>;
}

function Editor({ desk, old, onClose, onDone }: { desk: SlideDesk; old: OwnShow | null; onClose: () => void; onDone: () => void }) {
  const show = desk.deck.read(), [name, setName] = useState(old?.name ?? ''), [had, setPicked] = useState<string[]>(() => old?.slides ?? (desk.chosen.length > 1 ? show.slides.filter((s) => desk.chosen.includes(s.id)).map((s) => s.id) : [])), [wrong, setWrong] = useState<{ name?: string; slides?: string }>({});
  // Someone else may delete a slide while this is open.
  const picked = had.filter((id) => show.slides.some((s) => s.id === id)), pick = (l: string[]) => { setPicked(l); setWrong({}); }, turn = (id: string) => pick(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  const shift = (i: number, by: 1 | -1) => { const l = [...picked]; [l[i], l[i + by]] = [l[i + by]!, l[i]!]; pick(l); };
  const save = () => { const n = name.trim(), same = (show.shows ?? []).some((w) => w.id !== old?.id && w.name.toLowerCase() === n.toLowerCase()); if (!n || same) { setWrong({ name: same ? t('Another show has this name.') : t('Give the show a name.') }); return; } if (!picked.length) { setWrong({ slides: t('Choose at least one slide.') }); return; } desk.deck.saveShow(old?.id ?? null, n, picked); onDone(); };
  return <Dialog title={old ? t('Change the show') : t('New show')} onClose={onClose} wide><form className="own-show" onSubmit={(e) => { e.preventDefault(); save(); }}>
    <Field label={t('Name of the show')} value={name} maxLength={80} error={wrong.name} placeholder={t('For example: short, for the board')} onChange={(e) => { setName(e.target.value); setWrong({}); }} />
    <section><header><h3 id="own-all">{t('Press the slides in the order you want')}</h3><Button onClick={() => pick(picked.length === show.slides.length ? [] : [...picked, ...show.slides.map((s) => s.id).filter((id) => !picked.includes(id))])}>{picked.length === show.slides.length ? t('None') : t('All')}</Button></header>
      <ul className="own-all" aria-labelledby="own-all">{show.slides.map((s, i) => { const at = picked.indexOf(s.id); return <li key={s.id}><button type="button" aria-pressed={at >= 0} onClick={() => turn(s.id)}><span className="sr">{t('Slide {n}: {name}', { n: i + 1, name: slideName(s) })}</span><span aria-hidden="true"><Thumb slide={s} show={show} file={desk.file} w={128} /></span>{at >= 0 && <b aria-hidden="true">{at + 1}</b>}<small aria-hidden="true">{i + 1}</small></button></li>; })}</ul></section>
    <section><h3>{t('The show')} · {many(picked.length)}</h3>{picked.length ? <ol className="own-order">{picked.map((id, i) => { const n = show.slides.findIndex((s) => s.id === id), s = show.slides[n]!, title = slideName(s) || t('Slide {n}', { n: n + 1 }); return <li key={id}><span>{i + 1}</span><b>{title}</b><IconButton label={t('Move {name} up', { name: title })} disabled={!i} onClick={() => shift(i, -1)}><ArrowUp /></IconButton><IconButton label={t('Move {name} down', { name: title })} disabled={i === picked.length - 1} onClick={() => shift(i, 1)}><ArrowDown /></IconButton><IconButton label={t('Take {name} out', { name: title })} onClick={() => turn(id)}><X /></IconButton></li>; })}</ol> : <p className={wrong.slides ? 'error' : 'soft'} role={wrong.slides ? 'alert' : undefined}>{wrong.slides ?? t('Nothing chosen yet.')}</p>}</section>
    <footer className="actions"><Button onClick={onClose}>{t('Cancel')}</Button><Button look="primary" type="submit">{t('Save')}</Button></footer></form></Dialog>;
}
