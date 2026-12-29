/** Sounds in a page. What is written while one is recorded remembers the moment, and plays the sound from there. */
import { Node, type Editor } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { isChangeOrigin } from '@tiptap/extension-collaboration';
import { t } from '../i18n.ts';

export const clock = (s: number) => { const n = Math.max(0, Math.floor(s)), h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60; return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(n % 60).padStart(2, '0')}`; };
const PLAY = '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>', MIC = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>', BIN = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
/** "k3j2 83" is second 83 of the sound k3j2. */
const heard = (v: unknown): [string, number] | null => { const m = typeof v === 'string' ? /^([\w.~-]{1,64}) (\d{1,6})$/.exec(v) : null; return m && [m[1]!, Number(m[2])]; };
interface Kept { /** The sound that is being recorded for this page now. */ now: { id: string; since: number } | null; players: Map<string, (at: number) => void> }
const kept = (e: Editor) => (e.storage as unknown as { sound: Kept }).sound;
export const recordingHere = (e: Editor, now: Kept['now']) => { kept(e).now = now; };

export const Sounds = Node.create<{ load: (asset: string) => Promise<string | null> }, Kept>({
  name: 'sound', group: 'block', atom: true, draggable: true, selectable: true,
  addOptions: () => ({ load: async () => null }), addStorage: () => ({ now: null, players: new Map() }),
  addAttributes: () => ({ id: { default: '' }, asset: { default: '' }, name: { default: '' }, seconds: { default: 0 }, began: { default: '' } }),
  parseHTML: () => [{ tag: 'div[data-sound]', getAttrs: (e) => ({ id: e.getAttribute('data-sound'), asset: e.getAttribute('data-asset') ?? '', name: e.getAttribute('data-name') ?? '', seconds: Number(e.getAttribute('data-seconds')) || 0 }) }],
  renderHTML: ({ node: { attrs: a } }) => ['div', { 'data-sound': a.id, 'data-asset': a.asset, 'data-name': a.name, 'data-seconds': a.seconds }],
  addGlobalAttributes: () => [{ types: ['paragraph', 'heading'], attributes: { heard: { default: null, keepOnSplit: false, rendered: false } } }],
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('div'), icon = document.createElement('span'), name = document.createElement('input'), audio = document.createElement('audio'), words = document.createElement('small'), bin = document.createElement('button'), { players } = this.storage; let asset = '', id = '', stopped = false, tries = 0, wish: number | null = null, measured = false;
      dom.className = 'note-sound'; dom.contentEditable = 'false'; icon.innerHTML = MIC; name.maxLength = 200; name.setAttribute('aria-label', t('Name of the sound')); audio.controls = true; audio.preload = 'metadata'; bin.type = 'button'; bin.innerHTML = BIN; bin.title = t('Delete the sound'); bin.setAttribute('aria-label', bin.title); dom.append(icon, name, words, audio, bin);
      const set = (k: string, v: unknown) => { const pos = getPos(); if (typeof pos === 'number' && editor.isEditable) editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, k, v)); };
      const load = async () => { const url = await this.options.load(asset); if (stopped) return; if (url) { audio.src = url; words.textContent = ''; } else { words.textContent = t('This sound is not on this device yet.'); if (tries++ < 8) setTimeout(() => void load(), 1500 * tries); } };
      // Recordings of some browsers do not say how long they are. Looking for their end finds it out.
      audio.addEventListener('loadedmetadata', () => { if (audio.duration === Infinity) audio.currentTime = 1e7; else ready(); }); audio.addEventListener('durationchange', () => { if (!measured && Number.isFinite(audio.duration) && audio.currentTime > 0) { audio.currentTime = 0; ready(); } });
      const ready = () => { measured = true; if (wish !== null) from(wish); }, from = (at: number) => { if (!measured) { wish = at; return; } wish = null; audio.currentTime = at; void audio.play().catch(() => { /* The player is there to press. */ }); };
      const draw = (n: typeof node) => { const a = n.attrs; if (a.id !== id) { if (players.get(id) === from) players.delete(id); id = a.id; players.set(id, from); } if (document.activeElement !== name) name.value = a.name; name.readOnly = !editor.isEditable; bin.hidden = !editor.isEditable; audio.setAttribute('aria-label', a.name || t('Sound')); audio.hidden = !a.asset; dom.toggleAttribute('data-live', !a.asset); if (!a.asset) words.textContent = Date.now() - Date.parse(a.began || '') < 3 * 3_600_000 ? t('Being recorded…') : t('This recording was not finished.'); else if (a.asset !== asset) { asset = a.asset; measured = false; void load(); } };
      name.addEventListener('change', () => set('name', name.value.trim())); name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); name.blur(); editor.commands.focus(); } }); bin.addEventListener('click', () => { const pos = getPos(); if (typeof pos === 'number') editor.chain().deleteRange({ from: pos, to: pos + 1 }).focus().run(); }); const look = () => { name.readOnly = !editor.isEditable; bin.hidden = !editor.isEditable; }; editor.on('update', look); draw(node);
      return { dom, update: (n) => { if (n.type.name !== 'sound') return false; draw(n); return true; }, stopEvent: (e) => e.target !== dom && e.target !== icon, ignoreMutation: () => true, destroy: () => { stopped = true; editor.off('update', look); audio.pause(); if (players.get(id) === from) players.delete(id); } };
    };
  },
  addProseMirrorPlugins() {
    const { storage, editor } = this;
    return [new Plugin({
      appendTransaction: (all, _old, state) => { if (!storage.now || !all.some((x) => x.docChanged && !isChangeOrigin(x))) return null; const { $from } = state.selection, p = $from.parent; if (!$from.depth || !p.content.size || p.attrs.heard !== null || !('heard' in p.attrs)) return null; return state.tr.setNodeAttribute($from.before(), 'heard', `${storage.now.id} ${Math.max(0, Math.round((Date.now() - storage.now.since) / 1000) - 3)}`); },
      props: { decorations: ({ doc }) => { const there = new Set<string>(), all: Decoration[] = []; doc.forEach((n) => { if (n.type.name === 'sound' && n.attrs.asset) there.add(n.attrs.id); }); if (!there.size) return null;
        doc.descendants((n, pos) => { const h = n.isTextblock && heard(n.attrs.heard); if (h && there.has(h[0])) all.push(Decoration.widget(pos + 1, () => { const b = document.createElement('button'), say = t('Play from {time}', { time: clock(h[1]) }); b.type = 'button'; b.className = 'note-heard'; b.contentEditable = 'false'; b.innerHTML = PLAY; b.title = say; b.setAttribute('aria-label', say); b.addEventListener('mousedown', (e) => e.preventDefault()); b.addEventListener('click', () => kept(editor).players.get(h[0])?.(h[1])); return b; }, { side: -1, key: `heard ${n.attrs.heard}`, ignoreSelection: true, stopEvent: () => true })); return !n.isTextblock; }); return DecorationSet.create(doc, all); } },
    })];
  },
});
