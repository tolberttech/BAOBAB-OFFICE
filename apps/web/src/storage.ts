/** Inside another website many browsers keep the storage shut, and even looking at it fails. Then things are remembered until the page is closed. This must be loaded before everything else. */
export const inFrame = /^\/e\//.test(location.pathname);
class Memory { private all = new Map<string, string>(); get length() { return this.all.size; } key(n: number) { return [...this.all.keys()][n] ?? null; } getItem(k: string) { return this.all.get(k) ?? null; } setItem(k: string, v: string) { this.all.set(k, String(v)); } removeItem(k: string) { this.all.delete(k); } clear() { this.all.clear(); } }
for (const name of ['localStorage', 'sessionStorage'] as const) try { window[name].getItem('baobab'); } catch { Object.defineProperty(window, name, { value: new Memory(), configurable: true }); }
