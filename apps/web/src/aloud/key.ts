import { useEffect, useRef } from 'react';
/** Ctrl+Alt+D anywhere in the window. The key that writes a third sign on many keyboards looks the same to a browser, and is left alone. */
export function useDictateKey(run: (() => void) | null) {
  const now = useRef(run); now.current = run;
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.code !== 'KeyD' || !e.altKey || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.getModifierState('AltGraph') || !now.current) return; e.preventDefault(); now.current(); }; addEventListener('keydown', key); return () => removeEventListener('keydown', key); }, []);
}
