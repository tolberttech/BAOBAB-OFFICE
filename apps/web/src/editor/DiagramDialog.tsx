/** The window in which a diagram in the text is made and changed. */
import './look.css';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import type { Editor } from '@tiptap/core';
import { cleanDiagram, DIAGRAM_THEME, wordDiagramOf, type WordDiagram } from '@baobab/slides';
import { t } from '../i18n.ts';
import { Text } from '../sheets/GridEdit.tsx';
import { DiagramPick, exampleOf, PointList } from '../slides/Diagram.tsx';
import { Colors } from '../slides/Toolbar.tsx';
import { css, themeVars } from '../slides/View.tsx';
import { Button, Dialog, Popover } from '../ui/kit.tsx';
import { drawnAt, keepDrawing } from './chart.ts';
import { Drawing } from './DiagramDrawing.tsx';

export default function Diagrams({ editor, pos, onClose }: { editor: Editor; pos: number | null; onClose: () => void }) {
  const [now] = useState(() => drawnAt(editor, pos)), [d, setD] = useState<WordDiagram>(() => (now.pos === null ? { form: 'steps', words: exampleOf('steps') } : cleanDiagram(now.data))), [alt, setAlt] = useState(now.alt), change = (part: Partial<WordDiagram>) => setD((x) => ({ ...x, ...part }));
  const close = () => { flushSync(onClose); editor.view.focus(); }, words = (s: string) => change({ words: s });
  return <Dialog wide title={now.pos === null ? t('New diagram') : t('Diagram')} onClose={close}><div className="chart-write">
    <div><div className="chart-shown diagram-shown" role="group" aria-label={t('How it will look')}><Drawing data={d} w={now.width} h={now.height} /></div><PointList text={d.words} write={words} save={words} /></div>
    {/* A diagram nobody wrote in yet shows an example of its form. */}
    <div><section><h3>{t('How it is drawn')}</h3><DiagramPick now={d.form} onPick={(form) => setD((x) => ({ ...x, form, words: now.pos === null && x.words === exampleOf(x.form) ? exampleOf(form) : x.words }))} /></section>
      <section><h3>{t('Colours')}</h3><div className="buttons" style={themeVars(DIAGRAM_THEME)}><Popover label={t('Colour')} disabled={!!d.mixed} button={<><span className="dot" style={{ background: css(d.tint ?? 'a1') }} />{t('Colour')}</>}>{(shut) => <Colors theme={DIAGRAM_THEME} onPick={(c) => { change({ tint: c ?? undefined }); shut(); }} />}</Popover></div>
        <label className="check"><input type="checkbox" checked={!!d.mixed} onChange={(e) => change({ mixed: e.target.checked ? 1 : undefined })} />{t('Each point in another colour')}</label><label className="check"><input type="checkbox" checked={!!d.soft} onChange={(e) => change({ soft: e.target.checked ? 1 : undefined })} />{t('Light boxes with a coloured edge')}</label></section>
      <Text area label={t('What it shows')} value={alt} onChange={(s) => setAlt(s.trim())} /><p className="hint">{t('Read aloud to people who cannot see the picture.')}</p></div>
    <footer><Button onClick={close}>{t('Cancel')}</Button><Button look="primary" onClick={() => { keepDrawing(editor, now, wordDiagramOf(cleanDiagram(d)), alt); close(); }}>{now.pos === null ? t('Insert') : t('Save')}</Button></footer></div></Dialog>;
}
