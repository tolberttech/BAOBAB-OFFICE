/** The window in which a chart in the text is made and changed. */
import './look.css';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import type { Editor } from '@tiptap/core';
import { cleanGridChart, type GridChart } from '@baobab/sheets/gridchart';
import { t } from '../i18n.ts';
import { ChartEdit, exampleLook, examples, Text } from '../sheets/GridEdit.tsx';
import { Button, Dialog } from '../ui/kit.tsx';
import { drawnAt, keepDrawing, type Drawn } from './chart.ts';
import { Drawing } from './ChartDrawing.tsx';

function ChartDialog({ now, onSave, onClose }: { now: Drawn; onSave: (c: GridChart, alt: string) => void; onClose: () => void }) {
  const [chart, setChart] = useState<GridChart>(() => (now.pos === null ? { chart: 'column', title: '', grid: examples.column } : cleanGridChart(now.data))), [alt, setAlt] = useState(now.alt);
  // A new chart that nobody wrote numbers in yet shows an example of its kind.
  const change = (part: object) => setChart((c) => { const next = { ...c, ...part }; return now.pos === null && next.chart !== c.chart && JSON.stringify(c.grid) === JSON.stringify(examples[c.chart]) ? { ...next, totals: undefined, ...exampleLook(next.chart), grid: examples[next.chart] } : next; });
  return <Dialog wide title={now.pos === null ? t('New chart') : t('Chart')} onClose={onClose}><div className="chart-write">
    <div><div className="chart-shown" role="group" aria-label={t('How it will look')}><Drawing data={chart} w={440} h={270} /></div><ChartEdit only="numbers" item={chart} onChange={change} /></div>
    <div><ChartEdit only="look" item={chart} onChange={change} /><Text area label={t('What it shows')} value={alt} onChange={(s) => setAlt(s.trim())} /><p className="hint">{t('Read aloud to people who cannot see the picture.')}</p></div>
    <footer><Button onClick={onClose}>{t('Cancel')}</Button><Button look="primary" onClick={() => onSave(chart, alt)}>{now.pos === null ? t('Insert') : t('Save')}</Button></footer></div></Dialog>;
}
/** Opens the window when a new chart is wanted or one in the text is to be changed. */
export default function Charts({ editor, pos, onClose }: { editor: Editor; pos: number | null; onClose: () => void }) {
  const [now] = useState(() => drawnAt(editor, pos)), close = () => { flushSync(onClose); editor.view.focus(); };
  return <ChartDialog now={now} onClose={close} onSave={(c, alt) => { keepDrawing(editor, now, JSON.stringify(cleanGridChart(c)), alt); close();
  }} />;
}
