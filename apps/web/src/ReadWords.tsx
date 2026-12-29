/** Reading words in pictures and scans: which languages, how far it is, and what was found. */
import { Copy, FilePlus2, ScanText } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { messageOf, type User } from './api.ts';
import { createDocument } from './documents.ts';
import { locale, t } from './i18n.ts';
import { openReader, rememberScripts, SCRIPTS, usualScripts, type Reader } from './ocr.ts';
import { go } from './router.ts';
import { Button, Dialog, toast } from './ui/kit.tsx';

/** `run` does the work with a reader; it stops by itself when the dialog is closed. */
export function ReadDialog({ title, about, onClose, run, children }: { title: string; about: string; onClose: () => void; run: (reader: Reader, tell: (part: number) => void, stopped: () => boolean) => Promise<void>; /** What is shown in place of the question once it is done. */ children?: ReactNode }) {
  const [scripts, setScripts] = useState(usualScripts), [part, setPart] = useState<number | null>(null), [problem, setProblem] = useState(''), reader = useRef<Reader | null>(null), gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; reader.current?.end(); }; }, []);
  const begin = async () => {
    rememberScripts(scripts); setProblem(''); setPart(0); let inside = (_: number) => {};
    try { const r = await openReader(scripts, (x) => inside(x)); if (gone.current) { r.end(); return; } reader.current = r; await run({ ...r, read: (p) => { inside = (x) => { if (!gone.current) setPart((was) => Math.max(was ?? 0, share[0] + x * share[1])); }; return r.read(p); } }, (x) => { share = [x, 0]; if (!gone.current) setPart(x); }, () => gone.current); }
    catch (e) { if (!gone.current) setProblem(navigator.onLine ? messageOf(e) : t('For these languages the letters are not on this device yet. Connect to the internet once.')); } finally { reader.current?.end(); reader.current = null; if (!gone.current) setPart(null); }
  };
  let share: [number, number] = [0, 1];
  const weight = SCRIPTS.filter(([id]) => scripts.includes(id)).reduce((n, [, , mb]) => n + mb, 1.2);
  return <Dialog title={title} onClose={onClose}>{children ?? (part !== null ? <><p role="status">{t('Reading. This stays on your device.')}</p><progress className="reading-part" aria-label={title} value={part || undefined} max={1} /><footer><Button onClick={onClose}>{t('Stop')}</Button></footer></>
    : <form onSubmit={(e) => { e.preventDefault(); void begin(); }}><p>{about}</p><fieldset className="scripts"><legend>{t('Which languages are in it?')}</legend>{SCRIPTS.map(([id, name]) => <label key={id} className="check"><input type="checkbox" checked={scripts.includes(id)} onChange={(e) => setScripts(e.target.checked ? [...scripts, id] : scripts.filter((x) => x !== id))} /><span lang={id}>{name}</span></label>)}</fieldset>
      <p className="hint">{t('The first time, about {n} MB are fetched. Choose only what is needed: fewer languages are read faster and better.', { n: Math.ceil(weight).toLocaleString(locale) })}</p>{problem && <p className="notice error" role="alert">{problem}</p>}<footer><Button onClick={onClose}>{t('Cancel')}</Button><Button type="submit" look="primary" icon={<ScanText />} disabled={!scripts.length}>{t('Read the words')}</Button></footer></form>)}</Dialog>;
}

/** A photo as large as the reader needs it, the right way up. */
async function readable(photo: Blob): Promise<HTMLCanvasElement> {
  const map = await createImageBitmap(photo), s = Math.min(1, 4000 / Math.max(map.width, map.height)), up = s === 1 && Math.max(map.width, map.height) < 1000 ? 2 : s, c = document.createElement('canvas'); c.width = Math.round(map.width * up); c.height = Math.round(map.height * up);
  const ink = c.getContext('2d')!; ink.fillStyle = '#fff'; ink.fillRect(0, 0, c.width, c.height); ink.imageSmoothingQuality = 'high'; ink.drawImage(map, 0, 0, c.width, c.height); map.close(); return c;
}
export function PictureWords({ load, name, user, folder, onClose }: { load: () => Promise<Blob | null>; name: string; user: User; folder: string | null; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null), title = t('Words in this picture');
  const open = async () => { try { const doc = { type: 'doc', content: text!.split('\n\n').map((p) => ({ type: 'paragraph', content: [{ type: 'text', text: p.replace(/\n/g, ' ') }] })).filter((p) => p.content[0]!.text.trim()) }; go(`/d/${await createDocument({ doc: doc.content.length ? doc : { type: 'doc', content: [{ type: 'paragraph' }] }, meta: { title: name.replace(/\.\w+$/, '') } as never }, { owner: user.name, folder })}`); } catch (e) { toast(messageOf(e), { error: true }); } };
  return <ReadDialog title={title} about={t('Printed words become text that you can copy or go on writing. Handwriting is mostly not recognised.')} onClose={onClose} run={async (reader, _tell, stopped) => { const photo = await load(); if (!photo) throw new Error(t('This picture could not be shown.')); const got = await reader.read(await readable(photo)); if (!stopped()) setText(got.text); }}>
    {text === null ? undefined : text.trim() ? <><label className="field">{t('Compare it with the picture: some letters may be wrong.')}<textarea rows={12} value={text} onChange={(e) => setText(e.target.value)} /></label><footer><Button icon={<Copy />} onClick={() => void navigator.clipboard.writeText(text).then(() => toast(t('Copied')), () => toast(t('Copying was not allowed. Choose the text and press Ctrl+C.'), { error: true }))}>{t('Copy')}</Button><Button look="primary" icon={<FilePlus2 />} onClick={() => void open()}>{t('Open as a document')}</Button></footer></>
      : <><p>{t('No words were found. A sharp, straight photo with even light works best.')}</p><footer><Button onClick={() => setText(null)}>{t('Try again')}</Button></footer></>}
  </ReadDialog>;
}
