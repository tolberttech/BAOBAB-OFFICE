/** Numbers of calls, kept apart so that they can be tested without a browser. */
/** 75 seconds are 1:15. */
export const lasting = (s: number) => `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor(s / 60) % 60).padStart(s >= 3600 ? 2 : 1, '0')}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
/** How much one camera picture may cost, so that everything sent together stays below about 1.2 megabits a second. */
export function share(people: number): { bits: number; smaller: number; frames: number } { const others = Math.max(1, people - 1); return others === 1 ? { bits: 1_100_000, smaller: 1, frames: 24 } : others <= 3 ? { bits: Math.floor(1_200_000 / others), smaller: 1.5, frames: 24 } : { bits: Math.floor(1_000_000 / others), smaller: 3, frames: 15 }; }
/** Columns in which so many pictures of 16 to 9 are largest in a room of this size. */
export function columns(n: number, width: number, height: number, gap = 10): number { let best = 1, most = 0; for (let c = 1; c <= n; c++) { const rows = Math.ceil(n / c), w = Math.min((width - gap * (c - 1)) / c, ((height - gap * (rows - 1)) / rows) * 16 / 9); if (w > most + 1) { most = w; best = c; } } return best; }
