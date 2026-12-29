/** Recording for a page. It goes on while other pages are read, and what was recorded is kept also when the notebook is left. */
import './look.css';
import type { Editor } from '@tiptap/core';
import { Mic, Square, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import * as Y from 'yjs';
import { newId, type LiveNotebook } from '@baobab/notes';
import { keepAsset } from '../assets.ts';
import { language, t } from '../i18n.ts';
import { DocSession } from '../session.ts';
import { Button, download, IconButton, toast } from '../ui/kit.tsx';
import { clock } from './sounds.ts';

const LONGEST = 2 * 3600;
export interface Recording { id: string; page: string; since: number; stop: (keep: boolean) => void }
const textIn = (doc: Y.Doc, page: string) => { const p = doc.getMap('pages').get(page), b = p instanceof Y.Map ? p.get('body') : null; return b instanceof Y.XmlFragment ? b : null; };
/** Puts the finished sound where it was begun, or at the end when that place is gone. False when the page is gone too. */
function put(doc: Y.Doc, page: string, id: string, made: { asset: string; seconds: number; name: string } | null): boolean {
  const b = textIn(doc, page); if (!b) return false; const all = b.toArray(), i = all.findIndex((x) => x instanceof Y.XmlElement && x.nodeName === 'sound' && x.getAttribute('id') === id);
  doc.transact(() => { if (!made) { if (i >= 0) b.delete(i, 1); return; } let x = all[i] as Y.XmlElement | undefined; if (!x) { x = new Y.XmlElement('sound'); x.setAttribute('id', id); x.setAttribute('name', made.name); b.push([x]); } x.setAttribute('asset', made.asset); x.setAttribute('seconds', made.seconds as unknown as string); }); return true;
}
export function useRecorder(live: LiveNotebook, file: string) {
  const [now, setNow] = useState<Recording | null>(null), current = useRef<Recording | null>(null), here = useRef(true), asking = useRef(false);
  useEffect(() => { here.current = true; return () => { here.current = false; current.current?.stop(true); }; }, [live]);
  useEffect(() => { if (!now) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [now]);
  const start = async (page: string, editor: Editor) => {
    if (current.current || asking.current) return; asking.current = true; let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { toast(e instanceof DOMException && e.name === 'NotFoundError' ? t('No microphone was found.') : t('The browser does not allow the microphone. Allow it for this site and try again.'), { error: true }); return; } finally { asking.current = false; }
    const quiet = () => { for (const x of stream.getTracks()) x.stop(); }, body = live.body(page); if (!here.current || editor.isDestroyed || !body) { quiet(); return; }
    const type = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus'].find((x) => MediaRecorder.isTypeSupported(x)), r = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32_000 }), parts: Blob[] = [], id = newId(), since = Date.now(), name = t('Recording {time}', { time: new Date().toLocaleString(language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) });
    let keep = true; const timer = setTimeout(() => stop(true), LONGEST * 1000), stop = (k: boolean) => { keep = k; if (r.state !== 'inactive') r.stop(); };
    r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    r.onstop = () => { quiet(); clearTimeout(timer); current.current = null; if (here.current) setNow(null); const seconds = Math.round((Date.now() - since) / 1000), blob = new Blob(parts, { type: r.mimeType }); void finish(blob, seconds).catch(() => download(blob, `${name}.${r.mimeType.includes('mp4') ? 'm4a' : 'webm'}`)); };
    const finish = async (blob: Blob, seconds: number) => {
      const made = keep && blob.size ? { asset: await keepAsset(file, new Uint8Array(await blob.arrayBuffer())), seconds, name } : null; let there = true;
      if (here.current) there = put(live.doc, page, id, made); else { const s = new DocSession(file); try { await s.whenSaved(navigator.onLine ? 6000 : 500); there = put(s.doc, page, id, made); await s.whenSaved(navigator.onLine ? 6000 : 500); } finally { s.destroy(); } }
      if (!there && made) { download(blob, `${name}.${r.mimeType.includes('mp4') ? 'm4a' : 'webm'}`); toast(t('The page is gone, so the recording was saved as a file.')); }
    };
    // Below the paragraph with the cursor, with room to write under it.
    const { $from } = editor.state.selection, i = $from.index(0), empty = !$from.parent.content.size, x = new Y.XmlElement('sound'); x.setAttribute('id', id); x.setAttribute('name', name); x.setAttribute('began', new Date().toISOString());
    live.doc.transact(() => body.insert(Math.min(body.length, empty ? i : i + 1), empty ? [x] : [x, new Y.XmlElement('paragraph')])); if (!empty) { let pos = 0; editor.state.doc.forEach((n, at) => { if (n.type.name === 'sound' && n.attrs.id === id) pos = at + n.nodeSize + 1; }); if (pos) editor.commands.setTextSelection(pos); } editor.commands.focus();
    r.start(5000); const rec = { id, page, since, stop }; current.current = rec; setNow(rec);
  };
  return { now, start };
}
export function RecordBar({ rec, name, onPage }: { rec: Recording; name: string; onPage: (() => void) | null }) {
  const [time, setTime] = useState(0); useEffect(() => { const f = () => setTime((Date.now() - rec.since) / 1000), i = setInterval(f, 500); f(); return () => clearInterval(i); }, [rec]);
  return <div className="note-recording" role="group" aria-label={t('Recording')}><Mic aria-hidden="true" /><b role="timer">{clock(time)}</b><span>{onPage ? <button type="button" className="link" onClick={onPage}>{name}</button> : t('What you write now remembers the moment.')}</span><Button look="primary" icon={<Square />} onClick={() => rec.stop(true)}>{t('Stop')}</Button><IconButton label={t('Throw the recording away')} onClick={() => { if (confirm(t('Throw the recording away?'))) rec.stop(false); }}><Trash2 /></IconButton></div>;
}
