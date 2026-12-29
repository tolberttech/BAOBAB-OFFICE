/** Draws the diagram of a document into its place in the text, as Slides draws it on a slide. */
import '../slides/look.css';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { cleanDiagram, DIAGRAM_THEME, type DiagramItem, type Slide } from '@baobab/slides';
import { DiagramView, themeVars } from '../slides/View.tsx';

const PAGE = { id: 'd', bg: 'lt1', items: [], layout: 'blank' } as unknown as Slide;
export function Drawing({ data, w, h }: { data: unknown; w: number; h: number }) {
  const ref = useRef<HTMLSpanElement>(null), [scale, setScale] = useState(1), key = typeof data === 'string' ? data : JSON.stringify(data), item = useMemo(() => ({ kind: 'diagram', id: 'd', x: 0, y: 0, w, h, ...cleanDiagram(key) }) as DiagramItem, [key, w, h]);
  // On a narrow screen the whole drawing becomes smaller.
  useLayoutEffect(() => { const el = ref.current!, f = () => setScale(el.offsetWidth / w || 1); f(); const o = new ResizeObserver(f); o.observe(el); return () => o.disconnect(); }, [w]);
  return <span ref={ref} className="diagram-paper"><span className="slide" style={{ ...themeVars(DIAGRAM_THEME), width: w, height: h, transform: `scale(${scale})` }}><DiagramView i={item} slide={PAGE} theme={DIAGRAM_THEME} /></span></span>;
}
export function drawing(place: HTMLElement) { const root = createRoot(place); let last = ''; return { draw: (data: string, w: number, h: number) => { const key = `${w} ${h} ${data}`; if (key !== last) { last = key; root.render(<Drawing data={data} w={w} h={h} />); } }, end: () => root.unmount() }; }
