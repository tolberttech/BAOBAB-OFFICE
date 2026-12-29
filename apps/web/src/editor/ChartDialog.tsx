/** The window in which a chart in the text is made and changed. */
import './look.css';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import type { Editor } from '@tiptap/core';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { cleanGridChart, type GridChart } from '@baobab/sheets/gridchart';
import { t } from '../i18n.ts';
import { ChartEdit, examples, Text } from '../sheets/GridEdit.tsx';
import { Button, Dialog } from '../ui/kit.tsx';
import { CHART_SIZE } from './chart.ts';
import { Drawing } from './ChartDrawing.tsx';

interface Now { pos: number | null; data: string; alt: string }
function ChartDialog({ now, onSave, onClose }: { now: Now; onSave: (c: GridChart, alt: string) => void; onClose: () => void }) {
  const [chart, setChart] = useState<GridChart>(() => (now.pos === null ? { chart: 'column', title: '', grid: examples.column } : cleanGridChart(now.data))), [alt, setAlt] = useState(now.alt);
  // A new chart that nobody wrote numbers in yet shows an example of its kind.
  const change = (part: object) => setChart((c) => { const next = { ...c, ...part }; return now.pos === null && next.chart !== c.chart && JSON.stringify(c.grid) === JSON.stringify(examples[c.chart]) ? { ...next, grid: examples[next.chart] } : next; });
  return <Dialog wide title={now.pos === null ? t('New chart') : t('Chart')} onClose={onClose}><div className="chart-write">
    <div><div className="chart-shown" role="group" aria-label={t('How it will look')}><Drawing data={chart} w={440} h={270} /></div><ChartEdit only="numbers" item={chart} onChange={change} /></div>
    <div><ChartEdit only="look" item={chart} onChange={change} /><Text area label={t('What it shows')} value={alt} onChange={(s) => setAlt(s.trim())} /><p className="hint">{t('Read aloud to people who cannot see the picture.')}</p></div>
    <footer><Button onClick={onClose}>{t('Cancel')}</Button><Button look="primary" onClick={() => onSave(chart, alt)}>{now.pos === null ? t('Insert') : t('Save')}</Button></footer></div></Dialog>;
}
/** Opens the window when a new chart is wanted or one in the text is to be changed. */
export default function Charts({ editor, pos, onClose }: { editor: Editor; pos: number | null; onClose: () => void }) {
  const [now] = useState<Now>(() => { const n = pos === null ? null : editor.state.doc.nodeAt(pos); return n?.type.name === 'chart' ? { pos, data: n.attrs.data, alt: n.attrs.alt } : { pos: null, data: '', alt: '' }; });
  const close = () => { flushSync(onClose); editor.view.focus(); };
  return <ChartDialog now={now} onClose={close} onSave={(c, alt) => {
    const data = JSON.stringify(cleanGridChart(c)), step = () => (yUndoPluginKey.getState(editor.state) as { undoManager?: { stopCapturing(): void } } | undefined)?.undoManager?.stopCapturing(); step(); const { doc, tr } = editor.state;
    if (now.pos === null) editor.commands.insertContent({ type: 'chart', attrs: { ...CHART_SIZE, data, alt } });
    // Someone else may have changed the text in the meantime; then the chart is looked up by its numbers.
    else { const same = (p: number) => { const n = doc.nodeAt(p); return n?.type.name === 'chart' && n.attrs.data === now.data; }; let at = now.pos <= doc.content.size && same(now.pos) ? now.pos : -1; if (at < 0) doc.descendants((_n, p) => { if (at < 0 && same(p)) at = p; }); if (at >= 0) editor.view.dispatch(tr.setNodeAttribute(at, 'data', data).setNodeAttribute(at, 'alt', alt)); }
    step(); close();
  }} />;
}
