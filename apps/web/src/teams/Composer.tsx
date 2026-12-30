/** Where a message is written. Enter sends it, Shift and Enter start a new line. */
import './look.css';
import { BarChart3, Bold, Code, HardDrive, Italic, List, Paperclip, SendHorizontal, Smile, Speech, Strikethrough, Upload, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { messageOf, type Kind } from '../api.ts';
import { pickFiles, upload } from '../drive.ts';
import { KindIcon } from '../Files.tsx';
import { t } from '../i18n.ts';
import { Button, IconButton, MenuItem, Popover, toast } from '../ui/kit.tsx';
import { Face, PickFiles, Signs } from './parts.tsx';
import { NewPoll } from './Poll.tsx';
import { sayTime, SendLater, Waiting } from './Later.tsx';
import type { Message, Someone, TeamStore } from './store.ts';
import { flat, meant } from './words.ts';

const DictateField = lazy(() => import('../aloud/Field.tsx'));
interface Added { id: string; name: string; kind: Kind; /** Only its owner can open a file to others. */ mine: boolean }
const drafts = new Map<string, string>();
export function Composer({ store, chat, answer, edit, label, onDone, focus }: { store: TeamStore; chat: string; answer?: Message | null; edit?: Message | null; label: string; /** After sending, and when giving up an answer or a change. */ onDone?: () => void; focus?: boolean }) {
  const key = `${chat} ${edit?.id ?? answer?.id ?? ''}`, [text, setText] = useState(() => edit?.body ?? drafts.get(key) ?? ''), [files, setFiles] = useState<Added[]>([]), [role, setRole] = useState<'viewer' | 'editor'>('viewer'), [picking, setPicking] = useState(false), [asking, setAsking] = useState(false), [at, setAt] = useState(0), [hears, setHears] = useState(false), [ask, setAsk] = useState<{ from: number; q: string } | null>(null), box = useRef<HTMLTextAreaElement>(null), wish = useRef<number | null>(null);
  const c = store.chat(chat), people = store.peopleOf(chat), touch = matchMedia('(pointer: coarse)').matches;
  useEffect(() => { if (!edit) { if (text) drafts.set(key, text); else drafts.delete(key); } }, [text, key, edit]);
  useEffect(() => { if (focus || edit || answer) box.current?.focus(); }, [focus, edit, answer]);
  useLayoutEffect(() => { const b = box.current!; b.style.height = 'auto'; b.style.height = `${Math.min(240, b.scrollHeight + 2)}px`; if (wish.current !== null) { b.setSelectionRange(wish.current, wish.current); wish.current = null; } }, [text]);
  const names = useMemo((): (Someone & { all?: true })[] => { if (!ask) return []; const q = ask.q.toLowerCase(), some = people.filter((p) => p.id !== store.me.id && p.name.toLowerCase().split(/\s+/).some((_w, i, all) => all.slice(i).join(' ').startsWith(q))); return [...some.slice(0, 7), ...(c?.kind !== 'direct' && 'everyone'.startsWith(q) ? [{ id: 'all', name: 'everyone', all: true as const }] : [])]; }, [ask, people, c?.kind, store.me.id]), pointed = Math.min(at, names.length - 1);
  const type = (s: string, caret: number) => { setText(s); if (s) store.type(chat); const m = /(?:^|[^\p{L}\p{N}])@([\p{L}\p{N}][\p{L}\p{N} '’-]{0,40}|)$/u.exec(s.slice(0, caret)); setAsk(m ? { from: caret - m[1]!.length, q: m[1]! } : null); setAt(0); };
  const name = (p: Someone) => { const b = box.current!, end = b.selectionStart, s = `${text.slice(0, ask!.from)}${p.name} ${text.slice(end)}`; wish.current = ask!.from + p.name.length + 1; setText(s); setAsk(null); b.focus(); };
  /** Puts signs around the chosen words, or takes them away again. */
  const wrap = (sign: string) => { const b = box.current!, { selectionStart: s, selectionEnd: e } = b, inner = text.slice(s, e), n = sign.length, there = inner.length > 2 * n && inner.startsWith(sign) && inner.endsWith(sign); setText(text.slice(0, s) + (there ? inner.slice(n, -n) : sign + inner + sign) + text.slice(e)); wish.current = there ? e - 2 * n : inner ? e + 2 * n : s + n; b.focus(); };
  const lines = () => { const b = box.current!, s = text.lastIndexOf('\n', b.selectionStart - 1) + 1, e = b.selectionEnd, part = text.slice(s, e), all = part.split('\n'), there = all.every((l) => l.startsWith('- ')), next = all.map((l) => (there ? l.slice(2) : `- ${l}`)).join('\n'); wish.current = s + next.length; setText(text.slice(0, s) + next + text.slice(e)); b.focus(); };
  const put = (sign: string) => { const b = box.current!, s = b.selectionStart; wish.current = s + sign.length; setText(text.slice(0, s) + sign + text.slice(b.selectionEnd)); b.focus(); };
  const take = async (list: File[]) => { if (!list.length) return; try { const made = await upload(store.me.name, list.map((file) => ({ file, path: [] })), null); setFiles((old) => [...old, ...made.map((m) => ({ ...m, kind: 'file' as const, mine: true }))].slice(0, 20)); box.current?.focus(); } catch (e) { toast(messageOf(e), { error: true }); } };
  const send = async () => {
    const body = text.trim(); if (!body && !files.length) return; const who = meant(body, people);
    if (edit) { if (body !== edit.body) try { await store.edit(edit, body, who); } catch (e) { toast(messageOf(e), { error: true }); return; } onDone?.(); return; }
    if (body.length > 8000) { toast(t('A message can have 8000 letters. Send a document for more.'), { error: true }); return; }
    setText(''); setFiles([]); setAsk(null); drafts.delete(key); void store.send(chat, { body, replyTo: answer?.id ?? null, ...who, files: files.map((f) => ({ id: f.id, name: f.name, kind: f.kind, role })) }); onDone?.();
  };
  const later = async (time: Date) => {
    const body = text.trim(); if (body.length > 8000) { toast(t('A message can have 8000 letters. Send a document for more.'), { error: true }); return; }
    try { await store.plan({ id: crypto.randomUUID(), chat, at: time.toISOString(), body, replyTo: answer?.id ?? null, ...meant(body, people), files: files.map((f) => ({ id: f.id, role })), problem: null }); setText(''); setFiles([]); setAsk(null); drafts.delete(key); toast(t('It will be sent {time}.', { time: sayTime(time) })); onDone?.(); } catch (e) { toast(messageOf(e), { error: true }); }
  };
  return (
    <form className="composer" aria-label={label} onSubmit={(e) => { e.preventDefault(); void send(); }} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); void take([...e.dataTransfer.files]); } }}>
      {!answer && !edit && <Waiting store={store} chat={chat} />}
      {(answer || edit) && <div className="about"><span>{edit ? <b>{t('Change your message')}</b> : <><b>{t('Answer to {name}', { name: answer!.by === store.me.id ? t('yourself') : answer!.name ?? t('Deleted account') })}</b> {flat(answer!.body).slice(0, 120) || answer!.files.map((f) => f.name).join(', ')}</>}</span><IconButton label={t('Cancel')} onClick={onDone}><X /></IconButton></div>}
      {ask && names.length > 0 && <ul className="names" role="listbox" id="names" aria-label={t('People')}>{names.map((p, i) => <li key={p.id} id={`name-${i}`} role="option" aria-selected={i === pointed} onMouseDown={(e) => { e.preventDefault(); name(p); }}>{p.all ? <><span className="avatar all" aria-hidden="true">@</span><span><b>{p.name}</b> <small>{t('Tells all {n} people here', { n: people.length })}</small></span></> : <><Face p={p} here={store.seen(p.id)} /><b>{p.name}</b></>}</li>)}</ul>}
      {hears && <Suspense fallback={null}><DictateField of={box} onClose={() => { setHears(false); box.current?.focus(); }} /></Suspense>}
      <textarea ref={box} rows={1} value={text} aria-label={label} placeholder={label} aria-autocomplete="list" aria-controls={ask && names.length ? 'names' : undefined} aria-activedescendant={ask && names.length ? `name-${pointed}` : undefined} onChange={(e) => type(e.target.value, e.target.selectionStart)} onBlur={() => setAsk(null)}
        onPaste={(e) => { const list = [...e.clipboardData.files]; if (list.length && !e.clipboardData.types.includes('text/plain')) { e.preventDefault(); void take(list.map((f) => (f.name === 'image.png' ? new File([f], `${t('Picture')} ${new Date().toLocaleString('sv').replaceAll(':', '.')}.png`, { type: f.type }) : f))); } }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return; const ctrl = e.ctrlKey || e.metaKey;
          if (ask && names.length) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((pointed + (e.key === 'ArrowDown' ? 1 : -1) + names.length) % names.length); return; } if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); name(names[pointed]!); return; } if (e.key === 'Escape') { e.preventDefault(); setAsk(null); return; } }
          if (e.key === 'Enter' && !e.shiftKey && (!touch || ctrl)) { e.preventDefault(); void send(); } else if (e.key === 'Escape' && (answer || edit)) { e.preventDefault(); onDone?.(); } else if (ctrl && e.key.toLowerCase() === 'b') { e.preventDefault(); wrap('*'); } else if (ctrl && e.key.toLowerCase() === 'i') { e.preventDefault(); wrap('_'); }
        }} />
      {files.length > 0 && <div className="added"><ul aria-label={t('Files to send')}>{files.map((f) => <li key={f.id}><KindIcon file={{ kind: f.kind, title: f.name }} /><span>{f.name}</span><IconButton label={t('Take {name} out', { name: f.name })} onClick={() => setFiles(files.filter((x) => x.id !== f.id))}><X /></IconButton></li>)}</ul>
        {files.some((f) => f.mine) ? <label>{t('People here can')} <select value={role} onChange={(e) => setRole(e.target.value as 'viewer')}><option value="viewer">{t('read')}</option><option value="editor">{t('read and change')}</option></select></label> : null}{files.some((f) => !f.mine) && <small>{t('Files of others open only for people who may already see them.')}</small>}</div>}
      <div className="composer-tools">
        {!edit && <Popover menu label={t('Send a file or a poll')} button={<Paperclip />}>{() => <><MenuItem icon={<Upload />} onClick={() => void pickFiles().then((l) => take(l.map((x) => x.file)))}>{t('From this device')}</MenuItem><MenuItem icon={<HardDrive />} onClick={() => setPicking(true)}>{t('From Baobab')}</MenuItem><MenuItem icon={<BarChart3 />} onClick={() => setAsking(true)}>{t('Poll')}</MenuItem></>}</Popover>}
        <Popover label={t('Picture signs')} button={<Smile />}>{(close) => <Signs onPick={(s) => { close(); put(s); }} />}</Popover>
        <IconButton label={t('Dictate')} active={hears} onClick={() => setHears(!hears)}><Speech /></IconButton>
        <span className="looks"><IconButton label={t('Bold')} onClick={() => wrap('*')}><Bold /></IconButton><IconButton label={t('Italic')} onClick={() => wrap('_')}><Italic /></IconButton><IconButton label={t('Strikethrough')} onClick={() => wrap('~')}><Strikethrough /></IconButton><IconButton label={t('Code')} onClick={() => wrap('`')}><Code /></IconButton><IconButton label={t('List')} onClick={lines}><List /></IconButton></span>
        <span className="space" />{!edit && <SendLater disabled={(!text.trim() && !files.length) || !store.online} onPlan={(d) => void later(d)} />}<Button type="submit" look="primary" icon={<SendHorizontal />} disabled={!text.trim() && !files.length}>{edit ? t('Save') : t('Send')}</Button>
      </div>
      {asking && createPortal(<NewPoll onClose={() => setAsking(false)} onSend={(question, poll) => { setAsking(false); void store.send(chat, { body: question, replyTo: answer?.id ?? null, mentions: [], everyone: false, files: [], poll }); onDone?.(); }} />, document.body)}
      {picking && <PickFiles onClose={() => setPicking(false)} onPick={(l) => { setPicking(false); setFiles((old) => [...old, ...l.filter((f) => !old.some((o) => o.id === f.id)).map((f) => ({ id: f.id, name: f.title, kind: f.kind, mine: f.role === 'owner' }))].slice(0, 20)); }} />}
    </form>
  );
}
