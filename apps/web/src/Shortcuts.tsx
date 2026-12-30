import { useState } from 'react';
import { t } from './i18n.ts';
import { Dialog } from './ui/kit.tsx';

type Group = [name: string, keys: [keys: string, what: string][]];
const EVERYWHERE: Group = ['Everywhere', [['Ctrl K', 'Search files, tools and commands'], ['Ctrl /', 'Keyboard shortcuts'], ['Ctrl S', 'See whether everything is saved'], ['Ctrl Z', 'Undo'], ['Ctrl Y', 'Redo'], ['Ctrl C', 'Copy'], ['Ctrl X', 'Cut'], ['Ctrl V', 'Paste'], ['Ctrl A', 'Choose everything'], ['Esc', 'Close, or stop what you are doing']]];
const LETTERS: Group = ['Letters', [['Ctrl B', 'Bold'], ['Ctrl I', 'Italic'], ['Ctrl U', 'Underline'], ['Ctrl Shift S', 'Strikethrough'], ['Ctrl ,', 'Subscript'], ['Ctrl .', 'Superscript'], ['Ctrl Shift H', 'Highlight'], ['Ctrl Shift >', 'Larger letters'], ['Ctrl Shift <', 'Smaller letters'], ['Shift F3', 'Small letters, Large Beginnings, CAPITALS'], ['Ctrl Space', 'Clear formatting']]];
const PARAGRAPHS: Group = ['Paragraphs', [['Ctrl Alt 1', 'Heading 1'], ['Ctrl Alt 2', 'Heading 2'], ['Ctrl Alt 3', 'Heading 3'], ['Ctrl Alt 0', 'Normal text'], ['Ctrl Shift L', 'Align left'], ['Ctrl E', 'Centre'], ['Ctrl Shift R', 'Align right'], ['Ctrl J', 'Justify'], ['Ctrl M', 'More indent'], ['Ctrl Shift M', 'Less indent'], ['Ctrl Shift 8', 'Bulleted list'], ['Ctrl Shift 7', 'Numbered list'], ['Alt =', 'Equation']]];
const LISTS: Record<string, Group[]> = {
  d: [LETTERS, PARAGRAPHS, ['Document', [['Ctrl Enter', 'Page break'], ['Ctrl F', 'Find and replace'], ['Ctrl Alt M', 'Comment'], ['Ctrl Shift E', 'Track changes'], ['F7', 'Check the text'], ['Alt Shift X', 'Mark for the index'], ['Ctrl Alt Space', 'Read aloud'], ['Ctrl Alt D', 'Dictate'], ['Alt →', 'Move a picture over or behind the text']]]],
  s: [['Moving about', [['Ctrl →', 'To the edge of the filled cells'], ['Ctrl Home', 'To the first cell'], ['Ctrl End', 'To the last filled cell'], ['Ctrl PgDn', 'Next sheet'], ['Ctrl PgUp', 'Previous sheet'], ['Ctrl F', 'Find and replace'], ['Ctrl G', 'Go to a place'], ['Ctrl Backspace', 'Back to the chosen cell'], ['Ctrl `', 'Show the formulas'], ['Ctrl [', 'Where this number comes from'], ['Shift F3', 'All functions']]],
    ['Choosing', [['Ctrl A', 'The whole list, then the whole sheet'], ['Shift →', 'Choose more cells'], ['Ctrl Space', 'Whole column'], ['Shift Space', 'Whole row'], ['Shift F8', 'Add another area'], ['Alt ↓', 'Open the list of a cell']]],
    ['Writing', [['F2', 'Change what is in the cell'], ['Ctrl Enter', 'The same in every chosen cell'], ['Ctrl D', 'Fill down'], ['Ctrl R', 'Fill to the right'], ['Ctrl ;', 'Today’s date'], ['Ctrl Shift ;', 'The time now'], ['Ctrl \'', 'The formula from above'], ['Ctrl Shift \'', 'The value from above'], ['Alt =', 'Sum'], ['Ctrl Shift V', 'Paste values only'], ['Del', 'Empty the cells'], ['Shift F2', 'Comment'], ['Alt Shift →', 'Group rows or columns'], ['Ctrl Alt +', 'Insert rows or columns'], ['Ctrl Alt -', 'Delete rows or columns'], ['Ctrl Alt 9', 'Hide the rows'], ['Ctrl Alt 0', 'Hide the columns'], ['Ctrl Shift L', 'Filter'], ['Alt F1', 'Chart'], ['Ctrl Alt D', 'Dictate']]],
    ['Looks of numbers', [['Ctrl Shift 1', 'Number'], ['Ctrl Shift 2', 'Time'], ['Ctrl Shift 3', 'Date'], ['Ctrl Shift 5', 'Percent'], ['Ctrl Shift 6', 'Scientific'], ['Ctrl Shift 7', 'Border around']]],
    ['Letters', [['Ctrl B', 'Bold'], ['Ctrl I', 'Italic'], ['Ctrl U', 'Underline'], ['Ctrl 5', 'Strikethrough']]]],
  p: [['Slides', [['Ctrl M', 'New slide'], ['PgDn', 'Next slide'], ['PgUp', 'Previous slide'], ['F5', 'Present from the first slide'], ['Shift F5', 'Present from this slide'], ['Ctrl P', 'Print the slides'], ['Ctrl Alt M', 'Comment'], ['Ctrl Alt D', 'Dictate']]],
    ['Things on a slide', [['Tab', 'Choose the next thing'], ['Enter', 'Write in it'], ['Ctrl D', 'Duplicate'], ['→', 'Move it'], ['Shift →', 'Make it larger or smaller'], ['Ctrl ]', 'Bring forward'], ['Ctrl [', 'Send backward'], ['Ctrl G', 'Group together'], ['Ctrl Shift G', 'Ungroup'], ['Ctrl B', 'Bold'], ['Ctrl I', 'Italic'], ['Ctrl U', 'Underline'], ['Ctrl .', 'Superscript'], ['Ctrl ,', 'Subscript']]],
    ['While presenting', [['→', 'Go on'], ['←', 'Go back'], ['B', 'Black screen'], ['E', 'Wipe off the drawings'], ['Alt P', 'Play or stop sound and video'], ['Esc', 'End the presentation']]]],
  n: [LETTERS, PARAGRAPHS, ['Notes', [['Ctrl Enter', 'To-do, then done'], ['F7', 'Check the text'], ['Ctrl Alt Space', 'Read aloud'], ['Ctrl Alt D', 'Dictate'], ['Ctrl Alt M', 'Comment'], ['Alt ↑', 'Move the page up'], ['Alt ↓', 'Move the page down'], ['Alt →', 'Put the page under the one above']]]],
};
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const NAMES: Record<string, string> = MAC ? { Ctrl: '⌘', Alt: '⌥', Shift: '⇧', Enter: '↵' } : { Enter: '↵' };

/** Every key that does something here, to look through or to search. `kind` is the first part of the address of a file. */
export default function Shortcuts({ kind, onClose }: { kind: string; onClose: () => void }) {
  const [query, setQuery] = useState(''), q = query.trim().toLowerCase(), groups = [...(LISTS[kind] ?? []), EVERYWHERE].map(([name, keys]) => [name, keys.filter(([k, what]) => !q || t(what).toLowerCase().includes(q) || k.toLowerCase().includes(q))] as Group).filter(([, keys]) => keys.length);
  return <Dialog wide title={t('Keyboard shortcuts')} onClose={onClose}>
    <div className="shortcuts"><input type="search" autoFocus aria-label={t('Search the shortcuts')} placeholder={t('What do you want to do?')} value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="key-lists">{groups.map(([name, keys]) => <section key={name}><h3>{t(name)}</h3><dl>{keys.map(([k, what]) => <div key={k}><dt>{t(what)}</dt><dd>{k.split(' ').map((x) => <kbd key={x}>{NAMES[x] ?? (x.length > 1 ? t(x) : x)}</kbd>)}</dd></div>)}</dl></section>)}</div>
      {!groups.length && <p className="hint">{t('Nothing found.')}</p>}</div>
  </Dialog>;
}
