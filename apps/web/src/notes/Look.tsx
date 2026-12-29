/** A notebook to look at only: for people with a link to the file, and for earlier versions. */
import './look.css';
import { EditorContent, useEditor } from '@tiptap/react';
import { useMemo, useState } from 'react';
import { DEFAULT_META, type Node } from '@baobab/docs';
import { cleanNotebook, type Notebook } from '@baobab/notes';
import { assetUrl } from '../assets.ts';
import { documentExtensions } from '../editor/extensions.ts';
import { t } from '../i18n.ts';
import { PaperStyle } from '../Writer.tsx';
import { Sounds } from './sounds.ts';
import { Tags } from './tags.ts';

function Text({ file, doc }: { file: string; doc: Node }) { const editor = useEditor({ extensions: [...documentExtensions({ load: (a) => assetUrl(file, a) }), Tags, Sounds.configure({ load: (a) => assetUrl(file, a) })], content: doc, editable: false, editorProps: { attributes: { 'aria-label': t('Text of the page'), role: 'document', class: 'text' } } }); return <EditorContent editor={editor} />; }
export default function Look({ file, content }: { file: string; content: Notebook }) {
  const n = useMemo(() => cleanNotebook(content), [content]), [at, setAt] = useState(n.pages[0]?.id ?? ''), page = n.pages.find((p) => p.id === at);
  return <div className="note-look"><PaperStyle meta={DEFAULT_META} breaks={[]} resolved={[]} /><nav aria-label={t('Pages')}>{n.sections.map((s) => <section key={s.id} data-color={s.color}><h3>{s.name || t('Unnamed section')}</h3><ul>{n.pages.filter((p) => p.section === s.id).map((p) => <li key={p.id} data-level={p.level}><button type="button" aria-current={p.id === at || undefined} onClick={() => setAt(p.id)}>{p.title || t('Untitled page')}</button></li>)}</ul></section>)}</nav>{page && <article className="paper note-sheet" data-paper={page.paper}><h1>{page.title || t('Untitled page')}</h1><Text key={page.id} file={file} doc={page.doc} /></article>}</div>;
}
