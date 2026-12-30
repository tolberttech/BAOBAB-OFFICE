import { colorOf } from '../editor/color.ts';
import { X } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { t } from '../i18n.ts';

type Look = 'plain' | 'primary' | 'green' | 'blue' | 'gold' | 'danger' | 'quiet' | 'purple' | 'teal' | 'rose';
export function Button({ look = 'plain', icon, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: Look; icon?: ReactNode }) {
  return <button type="button" {...rest} className={`button ${look} ${rest.className ?? ''}`}>{icon}{children}</button>;
}
/** A button that shows only a picture. Its label is read aloud and shown on hover. */
export function IconButton({ label, active, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return <button type="button" title={label} aria-label={label} {...(active === undefined ? {} : { 'aria-pressed': active })} {...rest} className={`icon-button ${rest.className ?? ''}`}>{children}</button>;
}

// A browser may close a dialog without asking (a second Escape); then the page has to know as well.
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const d = ref.current; if (!d || d.open) return; const first = d.contains(document.activeElement) ? document.activeElement as HTMLElement : null; d.showModal(); (first ?? d.querySelector<HTMLElement>('.dialog-body > :not(header) :is(input:not([type=radio]:not(:checked)), select, textarea):not(:disabled)'))?.focus(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} className={wide ? 'wide' : ''} onCancel={(e) => { e.preventDefault(); onClose(); }} onClose={(e) => { if (e.target === e.currentTarget) onClose(); }} onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="dialog-body">
        <header><h2 id={id}>{title}</h2><IconButton label={t('Close')} onClick={onClose}><X /></IconButton></header>
        {children}
      </div>
    </dialog>
  );
}

// The command window asks for what stands in closed panels: for a moment they are all there, but not to be seen.
let listing = false; const listers = new Set<() => void>(), listen = (f: () => void) => { listers.add(f); return () => { listers.delete(f); }; };
export function listPanels(on: boolean) { listing = on; for (const f of listers) f(); }

/** A button that opens a panel under itself. `menu` panels hold a list of actions and close after one is chosen. */
export function Popover({ button, label, children, menu, className = '', align = 'left', disabled }: { button: ReactNode; label: string; children: (close: () => void) => ReactNode; menu?: boolean; className?: string; align?: 'left' | 'right'; disabled?: boolean }) {
  const [open, setOpen] = useState(false), [place, setPlace] = useState({ left: 0, top: 0, maxHeight: 0 } as { left: number; top?: number; bottom?: number; maxHeight: number }), trigger = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null), listed = useSyncExternalStore(listen, () => listing);
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    if (!open) return;
    // Placed on the page itself, so a scrolling toolbar cannot cut it off.
    const b = trigger.current!.getBoundingClientRect(), w = panel.current!.offsetWidth;
    const left = Math.max(8, Math.min(align === 'right' ? b.right - w : b.left, innerWidth - w - 8)), below = innerHeight - b.bottom - 16, above = b.top - 16;
    // Upwards when there is too little room below and more above.
    setPlace(panel.current!.scrollHeight > below && above > below ? { left, bottom: innerHeight - b.top + 4, maxHeight: above } : { left, top: b.bottom + 4, maxHeight: below });
    if (menu) panel.current!.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    const outside = (e: PointerEvent) => { if (!panel.current?.contains(e.target as globalThis.Node) && !trigger.current?.contains(e.target as globalThis.Node)) close(); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); trigger.current?.focus(); }
      if (menu && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        const items = [...panel.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')], i = items.indexOf(document.activeElement as HTMLElement);
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    addEventListener('pointerdown', outside, true); addEventListener('keydown', key, true); addEventListener('resize', close);
    return () => { removeEventListener('pointerdown', outside, true); removeEventListener('keydown', key, true); removeEventListener('resize', close); };
  }, [open, align, menu, close]);
  return (
    <>
      <button ref={trigger} type="button" disabled={disabled} title={label} aria-label={label} aria-expanded={open} aria-haspopup={menu ? 'menu' : 'dialog'} className={`popover-button ${className}`} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(!open)}>{button}</button>
      {listed && !open && !disabled && <div hidden inert data-listed>{children(close)}</div>}
      {open && <div ref={panel} className={menu ? 'panel menu' : 'panel'} role={menu ? 'menu' : 'dialog'} aria-label={label} style={{ ...place, visibility: place.maxHeight ? 'visible' : 'hidden' }} onClick={menu ? close : undefined}>{children(close)}</div>}
    </>
  );
}
export function MenuItem({ icon, children, hint, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon?: ReactNode; hint?: string }) {
  return <button type="button" role="menuitem" onMouseDown={(e) => e.preventDefault()} {...rest}>{icon ?? <span className="no-icon" />}<span>{children}</span>{hint && <kbd>{hint}</kbd>}</button>;
}

export function Field({ label, hint, error, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label><input id={id} aria-describedby={hint || error ? `${id}-hint` : undefined} aria-invalid={!!error} {...rest} />{(error || hint) && <small id={`${id}-hint`} className={error ? 'error' : ''}>{error ?? hint}</small>}</div>;
}

// ---- Short messages at the bottom of the screen ---------------------------------------------------------------------
interface Toast { id: number; text: string; error?: boolean; action?: { label: string; run: () => void } }
let toasts: Toast[] = [], nextToast = 1;
const watchers = new Set<() => void>();
const show = (list: Toast[]) => { toasts = list; watchers.forEach((f) => f()); };
/** Says something for a few seconds. The answer takes it away sooner, for example when the work it speaks of is done. */
export function toast(text: string, options: { error?: boolean; action?: Toast['action']; stay?: boolean } = {}): () => void {
  const id = nextToast++; text = t(text);
  show([...toasts.filter((x) => x.text !== text), { id, text, ...options }].slice(-3));
  if (!options.stay) setTimeout(() => show(toasts.filter((x) => x.id !== id)), options.error || options.action ? 9000 : 4000);
  return () => show(toasts.filter((x) => x.id !== id));
}
export function Toasts() {
  const list = useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, () => toasts);
  return <div className="toasts" role="status" aria-live="polite">{list.map((x) => (
    <div key={x.id} className={x.error ? 'toast error' : 'toast'}><span>{x.text}</span>{x.action && <button type="button" onClick={() => { x.action!.run(); show(toasts.filter((y) => y.id !== x.id)); }}>{x.action.label}</button>}<IconButton label={t('Close')} onClick={() => show(toasts.filter((y) => y.id !== x.id))}><X /></IconButton></div>
  ))}</div>;
}

export function Avatar({ name, color, decorative }: { name: string; color?: string; decorative?: boolean }) {
  return <span className="avatar" title={name} style={{ background: color ?? colorOf(name) }} {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': name })}>{name.trim().split(/\s+/).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase()}</span>;
}
export { colorOf };

export const Logo = () => <span className="logo"><img src="/icon.svg" alt="" width="30" height="30" /><span><b>Baobab</b> Office</span></span>;

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'document';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
