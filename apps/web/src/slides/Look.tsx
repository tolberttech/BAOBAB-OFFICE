/** A presentation, only to look at: all slides, and the show. */
import './look.css';
import { Play } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import * as Y from 'yjs';
import { Deck, fillDeck, slideName, type Presentation } from '@baobab/slides';
import { t } from '../i18n.ts';
import { Button } from '../ui/kit.tsx';
import { Show } from './Show.tsx';
import { Thumb } from './View.tsx';

export default function Look({ file, content }: { file: string; content: Presentation }) {
  const [from, setFrom] = useState<{ id: string | null } | null>(null), [w, setW] = useState(() => Math.min(820, innerWidth - 40)), deck = useMemo(() => { const doc = new Y.Doc(); fillDeck(doc, content); return new Deck(doc); }, [content]), show = deck.read();
  useEffect(() => { const f = () => setW(Math.min(820, innerWidth - 40)); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  return <div className="deck-look"><Button look="primary" icon={<Play />} onClick={() => setFrom({ id: null })}>{t('Start the show')}</Button>
    <ol>{show.slides.filter((s) => !s.hidden).map((s, n) => <li key={s.id}><button type="button" onClick={() => setFrom({ id: s.id })}><span className="sr">{t('Slide {n}: {name}', { n: n + 1, name: slideName(s) })}</span><Thumb slide={s} show={show} file={file} w={w} /></button></li>)}</ol>
    {from && <Show guest deck={deck} file={file} from={from.id} onClose={() => setFrom(null)} />}</div>;
}
