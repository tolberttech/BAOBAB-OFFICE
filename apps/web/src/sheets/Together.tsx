/** Several sheets put together: worked out by their headings, or as one long list. */
import './look.css';
import { useMemo, useState } from 'react';
import { FormulaSyntax, mainArea, parseRange, putTogether, rangeName, SheetError, TOGETHER, type Together } from '@baobab/sheets';
import { t } from '../i18n.ts';
import { Button, Dialog, toast } from '../ui/kit.tsx';
import type { Desk } from './desk.ts';
import { fitCol } from './measure.ts';

const HOW: Record<Together, () => string> = { sum: () => t('Add up'), average: () => t('Average'), count: () => t('Count the numbers'), max: () => t('Highest'), min: () => t('Lowest'), list: () => t('One long list') };
export function TogetherDialog({ desk, onClose }: { desk: Desk; onClose: () => void }) {
  const { book } = desk, start = useMemo(() => book.shown.map((s) => { const q = mainArea(book, s); return { id: s.id, name: s.name, area: q ? rangeName(q) : '', on: !!q }; }), []), [rows, setRows] = useState(start), [how, setHow] = useState<Together>('sum'), [wrong, setWrong] = useState(''), chosen = rows.filter((x) => x.on);
  const set = (id: string, more: Partial<(typeof rows)[number]>) => { setRows(rows.map((x) => (x.id === id ? { ...x, ...more } : x))); setWrong(''); };
  const put = () => {
    let id = ''; try {
      const parts = chosen.map((x) => { const s = book.sheet(x.id), q = parseRange(x.area.trim().replaceAll('$', '')); if (!s) throw new SheetError('One of these sheets was deleted.'); if (!q || q.r1 >= s.rows.length || q.c1 >= s.cols.length) { setWrong(t('“{place}” is not an area of the sheet {name}. Write one such as A1:D20.', { place: x.area, name: x.name })); return null; } return { s, q }; }); if (parts.some((x) => !x)) return;
      id = book.asOne(() => { const made = putTogether(book, parts.map((x) => x!), how, { sheet: t('Together'), from: t('Sheet') }), s = book.sheet(made)!; book.change(() => { for (let c = 0; c <= s.used.c; c++) book.resize(s, 'cols', c, c, fitCol(book, s, c)); }); return made; });
    } catch (e) { if (!(e instanceof SheetError || e instanceof FormulaSyntax)) throw e; setWrong(t(e.message)); return; }
    toast(how === 'list' ? t('The list holds the values of now.') : t('The new sheet follows the sheets it comes from.'), { action: { label: t('Undo'), run: () => desk.undo() } }); onClose(); desk.show(id); desk.select(0, 0);
  };
  return <Dialog title={t('Put sheets together')} onClose={onClose}><form className="best" onSubmit={(e) => { e.preventDefault(); put(); }}>
    <p className="hint">{t('For example: twelve sheets, one for each month, become one table for the year. Your sheets stay as they are.')}</p>
    <div className="field"><label htmlFor="together-how">{t('What to do')}</label><select id="together-how" value={how} onChange={(e) => { setHow(e.target.value as Together); setWrong(''); }}>{TOGETHER.map((x) => <option key={x} value={x}>{HOW[x]()}</option>)}</select><small>{how === 'list' ? t('The rows of all sheets stand below one another, with the name of the sheet they came from.') : t('Rows with the same name and columns with the same heading are taken together, in whatever order they stand.')}</small></div>
    <fieldset className="scenario-values parts"><legend>{t('Sheets, and where their lists are')}</legend>{rows.map((x) => <div key={x.id}><label className="check"><input type="checkbox" checked={x.on} onChange={(e) => set(x.id, { on: e.target.checked })} /><span data-own="">{x.name}</span></label><input aria-label={t('Area of {name}', { name: x.name })} disabled={!x.on} required={x.on} placeholder="A1:D20" value={x.area} onChange={(e) => set(x.id, { area: e.target.value })} /></div>)}</fieldset>
    <p className="hint">{rows.length < 2 ? t('This spreadsheet has only one sheet. Add another first.') : t('The first row of each area holds the headings.')}</p>
    {wrong && <p className="error" role="alert">{wrong}</p>}
    <footer><Button onClick={onClose}>{t('Cancel')}</Button><Button type="submit" look="primary" disabled={chosen.length < 2}>{t('Make the sheet')}</Button></footer>
  </form></Dialog>;
}
