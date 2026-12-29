/** What happens on a slide while presenting: things come in, stand out and go away again, at a click or by themselves after what came before. */
import type { Item, Slide } from './model.ts';

export const ENTERS = ['appear', 'fade', 'fly', 'zoom', 'wipe'] as const;
export type Enter = (typeof ENTERS)[number];
export const STRESSES = ['pulse', 'spin', 'shake', 'grow', 'dim'] as const;
export type Stress = (typeof STRESSES)[number];
/** What a thing can do: come in, stand out, go out. Each once. */
export const DOES = ['in', 'on', 'out'] as const;
export type Does = (typeof DOES)[number];
/** Kept in the thing itself, so that people who change different things do not get in each other's way. `turn` is the place in the order; what has the same number happens together. `Self` begins by itself after the turn before. */
export interface Acting {
  /** How it comes in. Without this it is there from the start. */ enter?: Enter; turn?: number; enterSelf?: 1; /** Seconds. */ enterPace?: number; /** One paragraph after the other. */ each?: 1;
  stress?: Stress; stressTurn?: number; stressSelf?: 1; stressPace?: number;
  out?: Enter; outTurn?: number; outSelf?: 1; outPace?: number;
}
export const FIELDS = { in: ['enter', 'turn', 'enterSelf', 'enterPace'], on: ['stress', 'stressTurn', 'stressSelf', 'stressPace'], out: ['out', 'outTurn', 'outSelf', 'outPace'] } as const satisfies Record<Does, readonly (keyof Acting)[]>;
export const PACE: Record<Does, number> = { in: 0.5, on: 1, out: 0.5 };
/** How much larger a thing becomes that grows, and how pale one that steps back. */
export const GROWN = 1.25, DIMMED = 0.35;

export function cleanActing(r: Record<string, unknown>): Acting {
  const out: Record<string, unknown> = {}, one = (v: unknown, from: readonly string[]) => (typeof v === 'string' && from.includes(v) ? v : undefined);
  for (const d of DOES) {
    const [how, turn, self, pace] = FIELDS[d], is = one(r[how], d === 'on' ? STRESSES : ENTERS); if (!is) continue; out[how] = is;
    const n = r[turn], s = r[pace]; if (typeof n === 'number' && Number.isFinite(n)) out[turn] = Math.min(999, Math.max(1, Math.round(n))); if (r[self]) out[self] = 1;
    if (typeof s === 'number' && Number.isFinite(s)) { const p = Math.min(30, Math.max(0.1, Math.round(s * 10) / 10)); if (p !== PACE[d]) out[pace] = p; }
  }
  if (out.enter && r.each) out.each = 1; return out as Acting;
}

export interface Part { item: Item; does: Does }
export interface Turn { self: boolean; parts: Part[] }
/** The order as people arrange it. */
export function turnsOf(s: Pick<Slide, 'items'>): Turn[] {
  const all = new Map<number, Turn>();
  for (const item of s.items) for (const does of DOES) { const [how, turn, self] = FIELDS[does]; if (!item[how]) continue; const n = item[turn] ?? 1, t = all.get(n); if (!t) all.set(n, { self: !!item[self], parts: [{ item, does }] }); else { t.parts.push({ item, does }); t.self &&= !!item[self]; } }
  return [...all].sort((a, b) => a[0] - b[0]).map(([, t]) => t);
}

export interface Act { id: string; does: Does; how: Enter | Stress; pace: number; /** One paragraph of its words. */ para?: number }
/** What happens as soon as the slide is there, and at each click. What stands in one list happens at once, the lists one after the other. */
export interface Play { opening: Act[][]; clicks: Act[][][] }
export function playOf(s: Pick<Slide, 'items'>): Play {
  const play: Play = { opening: [], clicks: [] };
  for (const { self, parts } of turnsOf(s)) {
    const steps: Act[][] = [[]], at = (n: number) => steps[n] ??= [];
    for (const { item: i, does } of parts) {
      const [how, , , pace] = FIELDS[does], act: Act = { id: i.id, does, how: i[how]!, pace: i[pace] ?? PACE[does] }, said = does === 'in' && i.each && i.kind === 'shape' ? i.text.map((p, n) => (p.runs.length ? n : -1)).filter((n) => n >= 0) : [];
      if (said.length > 1) said.forEach((para, n) => at(n).push({ ...act, para })); else at(0).push(act);
    }
    for (const step of steps) if (!self) play.clicks.push([step]); else (play.clicks.at(-1) ?? play.opening).push(step);
  }
  return play;
}
export const lengthOf = (stages: Act[][]) => stages.reduce((n, l) => n + Math.max(0, ...l.map((a) => (a.how === 'appear' ? 0 : a.pace))), 0);

/** How a thing, or one of its paragraphs, is after so many clicks, and what moves right now. */
export interface Moment { hidden: boolean; grown: boolean; dimmed: boolean; moves: { does: Does; how: Enter | Stress; pace: number; wait: number }[] }
export function momentsAt(s: Pick<Slide, 'items'>, step: number): Map<string, Moment> {
  const { opening, clicks } = playOf(s), all = new Map<string, Moment>(), get = (k: string) => { let m = all.get(k); if (!m) all.set(k, m = { hidden: false, grown: false, dimmed: false, moves: [] }); return m; }, seen = new Set<string>();
  // Whatever comes in before it goes out is not there at first.
  for (const a of [...opening.flat(), ...clicks.flat(2)]) { const k = a.para === undefined ? a.id : `${a.id}:${a.para}`; if (a.para !== undefined && !seen.has(a.id)) { seen.add(a.id); get(a.id).hidden = true; } if (seen.has(k)) continue; seen.add(k); get(k).hidden = a.does === 'in'; }
  [opening, ...clicks].slice(0, step + 1).forEach((stages, n) => {
    let wait = 0; for (const stage of stages) {
      for (const { id, does, how, pace, para } of stage) {
        const m = get(para === undefined ? id : `${id}:${para}`); if (does === 'in') { m.hidden = false; if (para !== undefined) { const box = get(id); if (box.hidden) { box.hidden = false; if (n === step) box.moves.push({ does, how: 'appear', pace, wait }); } } } else if (does === 'out') m.hidden = n < step; else if (how === 'grow') m.grown = true; else if (how === 'dim') m.dimmed = true;
        if (n === step) m.moves.push({ does, how, pace, wait });
      }
      wait += lengthOf([stage]);
    }
  });
  return all;
}
/** For taking all of it away. */
export const STILL = Object.fromEntries([...DOES.flatMap((d) => FIELDS[d]), 'each'].map((k) => [k, undefined])) as Record<keyof Acting, undefined>;
