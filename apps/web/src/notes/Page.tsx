/** One page of a notebook: its name, and its text in the editor of Writer with marks, drawings and links between pages. */
import '../editor/look.css';
import './look.css';
import { InputRule, type Editor } from '@tiptap/core';
import { Extension } from '@tiptap/core';
import { Collaboration } from '@tiptap/extension-collaboration';
import { CollaborationCaret } from '@tiptap/extension-collaboration-caret';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { CheckSquare, FileSymlink, Mic, Paperclip, PenLine, Tag as TagIcon } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type * as Y from 'yjs';
import { DEFAULT_META } from '@baobab/docs';
import type { LiveNotebook, PageInfo } from '@baobab/notes';
import { messageOf, pathOf, type User } from '../api.ts';
import { assetUrl, claimAsset, keepAsset, preparePicture } from '../assets.ts';
import { ChartWindow, Equations } from '../editor/Equation.tsx';
import { documentExtensions } from '../editor/extensions.ts';
import { FindBar } from '../editor/FindBar.tsx';
import { Toolbar } from '../editor/Toolbar.tsx';
import { language, t } from '../i18n.ts';
import { go } from '../router.ts';
import type { DocSession } from '../session.ts';
import { PickFiles } from '../teams/parts.tsx';
import { Button, colorOf, Dialog, IconButton, MenuItem, Popover, toast } from '../ui/kit.tsx';
import type { Recording } from './Recorder.tsx';
import { recordingHere, Sounds } from './sounds.ts';
import { Sketch } from './Sketch.tsx';
import { CHOICES, TAG_NAMES, tagIcon, Tags } from './tags.ts';

const ReadAloud = lazy(() => import('../editor/ReadAloud.tsx'));
const Dictate = lazy(() => import('../editor/Dictate.tsx'));
export const pageName = (p: Pick<PageInfo, 'title'>) => p.title || t('Untitled page');
/** A place in Baobab that a link leads to, if it does. */
const inside = (href: string | null): string | null => { try { const u = new URL(href ?? ''); return u.origin === location.origin && /^\/[ndspqtf]\//.test(u.pathname) ? u.pathname : null; } catch { return null; } };
const Brackets = Extension.create<{ ask: () => void }>({ name: 'brackets', addOptions: () => ({ ask: () => {} }), addInputRules() { return [new InputRule({ find: /\[\[$/, handler: ({ state, range }) => { state.tr.delete(range.from, range.to); setTimeout(this.options.ask); } })]; } });

export function PageView({ live, body, page, file, user, session, editable, find, onFind, aloud, onAloud, hears, onHears, onEditor, rec, onRecord, onComment }: { hears: boolean; onHears: (on: boolean) => void; aloud: boolean; onAloud: (on: boolean) => void; onComment: (id: string) => void; rec: Recording | null; onRecord: (e: Editor) => void; live: LiveNotebook; body: Y.XmlFragment; page: PageInfo; file: string; user: User; session: DocSession; editable: boolean; find: boolean; onFind: (on: boolean) => void; onEditor: (e: Editor | null) => void }) {
  const now = useRef({ editable }), [linking, setLinking] = useState(false), [attaching, setAttaching] = useState(false), [sketch, setSketch] = useState<{ asset: string; pos: number } | 'new' | null>(null), sheet = useRef<HTMLElement>(null); now.current.editable = editable;
  const addPictures = useCallback(async (files: File[], editor: Editor, at?: number) => { for (const f of files) try { const { bytes, width } = await preparePicture(f), asset = await keepAsset(file, bytes); editor.chain().focus().insertContentAt(at ?? editor.state.selection, { type: 'image', attrs: { asset, alt: '', width: Math.min(width, 480) } }).run(); } catch (e) { toast(messageOf(e), { error: true }); } }, [file]);
  const editor = useEditor({
    extensions: [...documentExtensions({ load: (a) => assetUrl(file, a), add: (f, e, at) => { if (now.current.editable) void addPictures(f, e, at); }, claim: (a) => void claimAsset(file, a) }), Tags, Sounds.configure({ load: (a) => assetUrl(file, a) }), Brackets.configure({ ask: () => setLinking(true) }), Collaboration.configure({ fragment: body }), CollaborationCaret.configure({ provider: { awareness: session.awareness }, user: { name: user.name, color: colorOf(user.id) } })],
    editable, shouldRerenderOnTransaction: false,
    editorProps: { attributes: { 'aria-label': t('Text of the page'), role: 'textbox', 'aria-multiline': 'true', spellcheck: 'true', class: 'text' }, handleClick: (_v, _p, e) => { const a = (e.target as Element).closest('a'), to = inside(a?.href ?? null); if (!a) return false; if (to) { go(to); return true; } if (e.ctrlKey || e.metaKey) { window.open(a.href, '_blank', 'noopener,noreferrer'); return true; } return false; } },
  }, [body]);
  useEffect(() => { if (editor.isEditable !== editable) editor.setEditable(editable, false); }, [editor, editable]); useEffect(() => { onEditor(editor); return () => onEditor(null); }, [editor, onEditor]);
  useEffect(() => { recordingHere(editor, rec && rec.page === page.id ? rec : null); }, [editor, rec, page.id]);
  // A double click on what was drawn by hand opens it to draw on.
  useEffect(() => { const el = sheet.current; if (!el || !editable) return; const f = (e: MouseEvent) => { const p = (e.target as Element).closest('.picture'); if (!p) return; const pos = editor.view.posAtDOM(p, 0), at = [pos, pos - 1].find((x) => editor.state.doc.nodeAt(x)?.type.name === 'image'), asset = at === undefined ? null : editor.state.doc.nodeAt(at)!.attrs.asset as string; if (asset && live.drawing(asset)) { e.preventDefault(); setSketch({ asset, pos: at! }); } }; el.addEventListener('dblclick', f); return () => el.removeEventListener('dblclick', f); }, [editor, editable, live]);
  const saveSketch = async ({ bytes, width }: { bytes: Uint8Array; width: number }, strokes: string) => {
    try { const asset = await keepAsset(file, bytes), old = sketch !== 'new' && sketch ? sketch : null; const there = old && editor.state.doc.nodeAt(old.pos)?.attrs.asset === old.asset; if (there) editor.view.dispatch(editor.state.tr.setNodeMarkup(old.pos, undefined, { ...editor.state.doc.nodeAt(old.pos)!.attrs, asset, width })); else { const image = { type: 'image', attrs: { asset, alt: t('Drawing'), width } }, { $from } = editor.state.selection; if ($from.parent.content.size) editor.chain().focus().insertContentAt($from.after(1), { type: 'paragraph', content: [image] }).run(); else editor.chain().focus().insertContent(image).run(); } live.keepDrawing(asset, strokes, there ? old.asset : undefined); setSketch(null); } catch (e) { toast(messageOf(e), { error: true }); }
  };
  const comment = useCallback(() => { if (!now.current.editable) return; if (editor.state.selection.empty) { toast(t('Select the words you want to comment on first.')); return; } const id = crypto.randomUUID(); editor.chain().setMark('comment', { id }).run(); onComment(id); }, [editor, onComment]);
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.altKey && e.key.toLowerCase() === 'm') { e.preventDefault(); comment(); } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [comment]);
  const link = (text: string, path: string) => { const { empty } = editor.state.selection, href = `${location.origin}${path}`; if (empty) editor.chain().focus().insertContent([{ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] }, { type: 'text', text: ' ' }]).run(); else editor.chain().focus().setLink({ href }).run(); };
  return <>
    {editable && <><Equations editor={editor} /><ChartWindow editor={editor} /><Toolbar onSwap={async (f) => { try { return { asset: await keepAsset(file, (await preparePicture(f)).bytes) }; } catch (e) { toast(messageOf(e), { error: true }); return null; } }} editor={editor} meta={DEFAULT_META} onPictures={(f) => void addPictures(f, editor)} onFind={() => onFind(true)} onComment={comment} extra={<><Marks editor={editor} /><IconButton label={t('Draw')} onClick={() => setSketch('new')}><PenLine /></IconButton>{!!window.MediaRecorder && <IconButton label={t('Record a sound')} disabled={!!rec} onClick={() => onRecord(editor)}><Mic /></IconButton>}<IconButton label={t('Link to a page')} onClick={() => setLinking(true)}><FileSymlink /></IconButton><IconButton label={t('Attach a file')} onClick={() => setAttaching(true)}><Paperclip /></IconButton></>} /></>}
    <div className="scroll">{aloud && <Suspense fallback={null}><ReadAloud editor={editor} onClose={() => { onAloud(false); editor.commands.focus(); }} /></Suspense>}{hears && editable && <Suspense fallback={null}><Dictate editor={editor} onClose={() => { onHears(false); editor.commands.focus(); }} /></Suspense>}{find && <FindBar editor={editor} editable={editable} onClose={() => { onFind(false); editor.commands.focus(); }} />}
      <article className="paper note-sheet" ref={sheet} data-paper={page.paper} onMouseDown={(e) => { if (e.target === sheet.current && editable) { e.preventDefault(); editor.commands.focus('end'); } }}>
        <Title page={page} editable={editable} onText={(title) => live.change(page.id, { title }, true)} onDone={() => editor.commands.focus('start')} />
        <p className="note-made">{page.made && new Date(page.made).toLocaleDateString(language, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}{page.by && ` · ${page.by}`}</p>
        <EditorContent editor={editor} />
      </article></div>
    {linking && <LinkPage pages={live.read().pages.filter((p) => p.id !== page.id)} names={new Map(live.read().sections.map((s) => [s.id, s.name]))} onClose={() => { setLinking(false); editor.commands.focus(); }} onPick={(p) => { setLinking(false); link(pageName(p), `/n/${file}/${p.id}`); }} />}
    {attaching && <PickFiles onClose={() => setAttaching(false)} onPick={(all) => { setAttaching(false); for (const f of all) link(f.title, pathOf(f)); }} />}
    {sketch && <Sketch from={sketch === 'new' ? null : live.drawing(sketch.asset)} onSave={saveSketch} onClose={() => setSketch(null)} />}</>;
}

function Title({ page, editable, onText, onDone }: { page: PageInfo; editable: boolean; onText: (s: string) => void; onDone: () => void }) {
  const [text, setText] = useState(page.title), busy = useRef(false), box = useRef<HTMLTextAreaElement>(null); useEffect(() => { if (!busy.current) setText(page.title); }, [page.title]); useEffect(() => { if (editable && !page.title) box.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { const b = box.current; if (b) { b.style.height = 'auto'; b.style.height = `${b.scrollHeight}px`; } }, [text]);
  return <textarea ref={box} className="note-title" rows={1} aria-label={t('Name of the page')} placeholder={t('Name of the page')} maxLength={200} readOnly={!editable} value={text} onFocus={() => { busy.current = true; }} onBlur={() => { busy.current = false; setText(page.title); }} onChange={(e) => { const s = e.target.value.replace(/\s*\n\s*/g, ' '); setText(s); onText(s); }} onKeyDown={(e) => { if (e.key === 'Enter' || (e.key === 'ArrowDown' && e.currentTarget.selectionStart === text.length)) { e.preventDefault(); onDone(); } }} />;
}
function Marks({ editor }: { editor: Editor }) {
  const on = useEditorState({ editor, selector: ({ editor: e }) => String(e.state.selection.$from.parent.attrs.tag ?? '') });
  return <><IconButton label={t('Box to tick')} active={on === 'todo' || on === 'done'} onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().setTag('todo').run()}><CheckSquare /></IconButton><Popover menu label={t('Mark the paragraph')} button={<TagIcon />}>{() => <>{CHOICES.map((tag, i) => <MenuItem key={tag} icon={<span className="note-tag-icon" data-tag={tag} dangerouslySetInnerHTML={{ __html: tagIcon(tag) }} />} hint={`Alt ${i + 1}`} aria-checked={on === tag || (tag === 'todo' && on === 'done')} onClick={() => editor.chain().focus().setTag(tag).run()}>{t(TAG_NAMES[tag])}</MenuItem>)}</>}</Popover></>;
}
function LinkPage({ pages, names, onPick, onClose }: { pages: PageInfo[]; names: Map<string, string>; onPick: (p: PageInfo) => void; onClose: () => void }) {
  const [q, setQ] = useState(''), found = pages.filter((p) => pageName(p).toLowerCase().includes(q.trim().toLowerCase())).slice(0, 100);
  return <Dialog title={t('Link to a page')} onClose={onClose}><input type="search" aria-label={t('Name of the page')} placeholder={t('Name of the page')} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && found[0]) { e.preventDefault(); onPick(found[0]); } }} /><div className="note-links">{found.map((p) => <button key={p.id} type="button" onClick={() => onPick(p)}><b>{pageName(p)}</b><small>{names.get(p.section) || t('Unnamed section')}</small></button>)}{!found.length && <p className="hint">{t('No page has this name.')}</p>}</div><p className="hint">{t('You can also type [[ in the text.')}</p><footer><Button onClick={onClose}>{t('Cancel')}</Button></footer></Dialog>;
}
