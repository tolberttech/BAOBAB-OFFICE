import { useSyncExternalStore } from 'react';
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());
addEventListener('popstate', tell);
export function go(path: string, replace = false) { if (path !== location.pathname) { history[replace ? 'replaceState' : 'pushState'](null, '', path); tell(); } }
export const usePath = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => location.pathname);
