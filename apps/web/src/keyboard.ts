/**
 * The keyboard on the screen of a phone or tablet. Android makes the page smaller for it, but an iPhone only lays it over the page, so the page is told
 * here how much room is left. While somebody writes, what is not needed for writing makes place (see `data-keys` in `styles.css`).
 */
const writes = (e: Element | null) => e instanceof HTMLTextAreaElement || (e instanceof HTMLElement && e.isContentEditable) || (e instanceof HTMLInputElement && !/^(checkbox|radio|button|submit|file|range|color)$/.test(e.type));

export function watchKeyboard() {
  const seen = window.visualViewport, page = document.documentElement; if (!seen || !matchMedia('(pointer: coarse)').matches) return;
  // The full height is remembered for each width, because it is another one when the phone is turned.
  const full = new Map<number, number>();
  const look = () => {
    if (seen.scale > 1.05) return; const w = Math.round(seen.width), most = Math.max(full.get(w) ?? 0, seen.height); full.set(w, most);
    const open = seen.height < most - 120 && writes(document.activeElement), was = page.hasAttribute('data-keys'); page.toggleAttribute('data-keys', open);
    if (open) page.style.setProperty('--room', `${Math.round(seen.height)}px`); else page.style.removeProperty('--room');
    // An iPhone also pushes the page up, and the tools with it.
    if (open && scrollY && document.querySelector('.writer')) scrollTo(0, 0); if (open && !was) requestAnimationFrame(show);
  };
  /** The line being written may now be behind the keyboard. */
  const show = () => {
    const s = getSelection(), box = (document.activeElement as HTMLElement | null)?.closest('.scroll'); if (!box || !s?.rangeCount) return; const range = s.getRangeAt(0), at = range.getClientRects()[0] ?? (range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement)?.getBoundingClientRect(), under = box.getBoundingClientRect().bottom - 24;
    if (at && at.bottom > under) box.scrollBy(0, at.bottom - under + 24);
  };
  seen.addEventListener('resize', look); seen.addEventListener('scroll', look); document.addEventListener('focusin', look); document.addEventListener('focusout', () => setTimeout(look, 50)); look();
}
