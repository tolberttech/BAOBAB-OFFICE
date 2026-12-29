/** Draws the chart of a document into its place in the text. */
import '../sheets/look.css';
import { createRoot } from 'react-dom/client';
import { chartOf, cleanGridChart } from '@baobab/sheets/gridchart';
import { t } from '../i18n.ts';
import { DataChart } from '../sheets/Chart.tsx';

export function Drawing({ data, w, h }: { data: unknown; w: number; h: number }) { const c = cleanGridChart(data); return <span className="chart-paper"><DataChart data={chartOf(c)} chart={{ ...c, kind: c.chart }} w={w} h={h} none={t('This chart has no numbers yet.')} /></span>; }
export function drawing(place: HTMLElement) { const root = createRoot(place); let last = ''; return { draw: (data: string, w: number, h: number) => { const key = `${w} ${h} ${data}`; if (key !== last) { last = key; root.render(<Drawing data={data} w={w} h={h} />); } }, end: () => root.unmount() }; }
