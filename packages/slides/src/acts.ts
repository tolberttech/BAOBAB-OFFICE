/** What happens on a slide while presenting: things come in, stand out and go away again, at a click or by themselves after what came before. */
import type { Item, Slide } from './model.ts';

export const ENTERS = ['appear', 'fade', 'fly', 'zoom', 'wipe'] as const;
export type Enter = (typeof ENTERS)[number];
export const STRESSES = ['pulse', 'spin', 'shake', 'grow', 'dim'] as const;
export type Stress = (typeof STRESSES)[number];
/** The ways a thing can go to another place: straight, in a bow, in a circle back to where it was, or as somebody drew it. */
export const WAYS = ['line', 'bow', 'circle', 'free'] as const;
export type Way = (typeof WAYS)[number];
export type Spot = [number, number];
/** What a thing can do: come in, stand out, go to another place, go out. Each once. */
export const DOES = ['in', 'on', 'go', 'out'] as const;
export type Does = (typeof DOES)[number];
/** Kept in the thing itself, so that people who change different things do not get in each other's way. `turn` is the place in the order; what has the same number happens together. `Self` begins by itself after the turn before. */
export interface Acting {
  /** How it comes in. Without this it is there from the start. */ enter?: Enter; turn?: number; enterSelf?: 1; /** Seconds. */ enterPace?: number; /** Seconds before it begins. */ enterWait?: number; /** One paragraph after the other. */ each?: 1;
  stress?: Stress; stressTurn?: number; stressSelf?: 1; stressPace?: number; stressWait?: number;
  go?: Way; goTurn?: number; goSelf?: 1; goPace?: number; goWait?: number; /** How far it goes, across and down. Of a circle: to the place opposite. */ goTo?: Spot; /** A drawn way: across and down from where it stood, one place after the other. */ goWay?: number[];
  out?: Enter; outTurn?: number; outSelf?: 1; outPace?: number; outWait?: number;
}
export const FIELDS = { in: ['enter', 'turn', 'enterSelf', 'enterPace', 'enterWait'], on: ['stress', 'stressTurn', 'stressSelf', 'stressPace', 'stressWait'], go: ['go', 'goTurn', 'goSelf', 'goPace', 'goWait'], out: ['out', 'outTurn', 'outSelf', 'outPace', 'outWait'] } as const satisfies Record<Does, readonly (keyof Acting)[]>;
export const PACE: Record<Does, number> = { in: 0.5, on: 1, go: 1.5, out: 0.5 };
/** What belongs to going besides the fields that all have. */
export const GOING = ['goTo', 'goWay'] as const, FAR = 5000, MOST_SPOTS = 120;
/** How much larger a thing becomes that grows, and how pale one that steps back. */
export const GROWN = 1.25, DIMMED = 0.35;

export function cleanActing(r: Record<string, unknown>): Acting {
  const out: Record<string, unknown> = {}, one = (v: unknown, from: readonly string[]) => (typeof v === 'string' && from.includes(v) ? v : undefined);
  for (const d of DOES) {
    const [how, turn, self, pace, wait] = FIELDS[d], is = one(r[how], d === 'on' ? STRESSES : d === 'go' ? WAYS : ENTERS), w = r[wait]; if (!is) continue;
    if (d === 'go') { const spot = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(FAR, Math.max(-FAR, v)) * 10) / 10 : 0); if (is === 'free') { const way = Array.isArray(r.goWay) ? r.goWay.slice(0, 2 * MOST_SPOTS).map(spot) : []; if (way.length < 2 || way.length % 2) continue; out.goWay = way; } else { const to = Array.isArray(r.goTo) ? r.goTo : [200, 0]; out.goTo = [spot(to[0]), spot(to[1])]; } }
    out[how] = is; if (typeof w === 'number' && w >= 0.1) out[wait] = Math.min(60, Math.round(w * 10) / 10);
    const n = r[turn], s = r[pace]; if (typeof n === 'number' && Number.isFinite(n)) out[turn] = Math.min(999, Math.max(1, Math.round(n))); if (r[self]) out[self] = 1;
    if (typeof s === 'number' && Number.isFinite(s)) { const p = Math.min(30, Math.max(0.1, Math.round(s * 10) / 10)); if (p !== PACE[d]) out[pace] = p; }
  }
  if (out.enter && r.each) out.each = 1; return out as Acting;
}

/** The way a thing goes, from where it stands, as places near to each other. */
export function wayOf(i: Pick<Acting, 'go' | 'goTo' | 'goWay'>): Spot[] {
  const [x, y] = i.goTo ?? [0, 0], along = (n: number, f: (t: number) => Spot): Spot[] => Array.from({ length: n + 1 }, (_, k) => f(k / n));
  if (i.go === 'free') return [[0, 0], ...Array.from({ length: Math.floor((i.goWay?.length ?? 0) / 2) }, (_, k): Spot => [i.goWay![2 * k]!, i.goWay![2 * k + 1]!])];
  if (i.go === 'bow') return along(24, (t) => { const up = 1.4 * t * (1 - t); return [x * t + y * up, y * t - x * up]; });
  if (i.go === 'circle') return along(48, (t) => { const a = 2 * Math.PI * t, c = (1 - Math.cos(a)) / 2, s = Math.sin(a) / 2; return [x * c - y * s, y * c + x * s]; });
  return [[0, 0], [x, y]];
}
/** `n` steps along a way, all equally long, or slower at both ends as things really move. */
export function stepsOf(way: Spot[], n: number, soft = false): Spot[] {
  const ends = [0]; for (let k = 1; k < way.length; k++) ends.push(ends[k - 1]! + Math.hypot(way[k]![0] - way[k - 1]![0], way[k]![1] - way[k - 1]![1])); const all = ends.at(-1)!; let k = 1;
  return Array.from({ length: n + 1 }, (_, j): Spot => { if (!all) return way.at(-1)!; const t = j / n, at = all * (soft ? t * t * (3 - 2 * t) : t); while (k < way.length - 1 && ends[k]! < at) k++; const a = way[k - 1]!, b = way[k]!, part = Math.min(1, (at - ends[k - 1]!) / (ends[k]! - ends[k - 1]! || 1)); return [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part]; });
}
/** Finds out which of the ways a drawn one is, so that it can be changed as such. */
export function knownWay(way: Spot[]): Pick<Acting, 'go' | 'goTo' | 'goWay'> {
  const round = (s: Spot): Spot => [Math.round(s[0] * 10) / 10, Math.round(s[1] * 10) / 10], far = way.reduce((a, b) => (Math.hypot(...b) > Math.hypot(...a) ? b : a), [0, 0] as Spot), mine = stepsOf(way, 24), near = Math.max(2, Math.hypot(...far) * 0.015);
  for (const go of ['line', 'bow', 'circle'] as const) { const goTo = round(go === 'circle' ? far : way.at(-1)!); if (stepsOf(wayOf({ go, goTo }), 24).every((s, k) => Math.hypot(s[0] - mine[k]![0], s[1] - mine[k]![1]) <= near)) return { go, goTo }; }
  return { go: 'free', goWay: (way.length - 1 > MOST_SPOTS ? stepsOf(way, MOST_SPOTS) : way).slice(1).flatMap(round) };
}

export interface Part { item: Item; does: Does }
export interface Turn { self: boolean; parts: Part[] }
/** The order as people arrange it. */
export function turnsOf(s: Pick<Slide, 'items'>): Turn[] {
  const all = new Map<number, Turn>();
  for (const item of s.items) for (const does of DOES) { const [how, turn, self] = FIELDS[does]; if (!item[how]) continue; const n = item[turn] ?? 1, t = all.get(n); if (!t) all.set(n, { self: !!item[self], parts: [{ item, does }] }); else { t.parts.push({ item, does }); t.self &&= !!item[self]; } }
  return [...all].sort((a, b) => a[0] - b[0]).map(([, t]) => t);
}

export interface Act { id: string; does: Does; how: Enter | Stress | Way; pace: number; /** Seconds before it begins. */ wait?: number; /** The way it goes. */ way?: Spot[]; /** One paragraph of its words. */ para?: number }
/** What happens as soon as the slide is there, and at each click. What stands in one list happens at once, the lists one after the other. */
export interface Play { opening: Act[][]; clicks: Act[][][] }
export function playOf(s: Pick<Slide, 'items'>): Play {
  const play: Play = { opening: [], clicks: [] };
  for (const { self, parts } of turnsOf(s)) {
    const steps: Act[][] = [[]], at = (n: number) => steps[n] ??= [];
    for (const { item: i, does } of parts) {
      const [how, , , pace, wait] = FIELDS[does], act: Act = { id: i.id, does, how: i[how]!, pace: i[pace] ?? PACE[does], ...(i[wait] ? { wait: i[wait] } : {}), ...(does === 'go' ? { way: wayOf(i) } : {}) }, said = does === 'in' && i.each && i.kind === 'shape' ? i.text.map((p, n) => (p.runs.length ? n : -1)).filter((n) => n >= 0) : [];
      if (said.length > 1) said.forEach((para, n) => at(n).push({ ...act, para })); else at(0).push(act);
    }
    for (const step of steps) if (!self) play.clicks.push([step]); else (play.clicks.at(-1) ?? play.opening).push(step);
  }
  return play;
}
export const lengthOf = (stages: Act[][]) => stages.reduce((n, l) => n + Math.max(0, ...l.map((a) => (a.wait ?? 0) + (a.how === 'appear' ? 0 : a.pace))), 0);

/** Seconds between the clicks of a slide that goes on by itself after `own` seconds: as they were recorded, or evenly, but what moves comes to its end first. */
export function staysOf(s: Pick<Slide, 'items' | 'beats'>, own: number): number[] {
  const { opening, clicks } = playOf(s), beats = clicks.length && s.beats?.length === clicks.length ? s.beats : null;
  return Array.from({ length: clicks.length + 1 }, (_, n) => (beats ? Math.max(0.05, (beats[n] ?? own) - (beats[n - 1] ?? 0)) : Math.max(own / (clicks.length + 1), lengthOf(n ? clicks[n - 1]! : opening) + 0.2)));
}

/** How a thing, or one of its paragraphs, is after so many clicks, and what moves right now. */
export interface Moment { hidden: boolean; grown: boolean; dimmed: boolean; /** How far it has gone from its place. */ at?: Spot; moves: { does: Does; how: Enter | Stress | Way; pace: number; wait: number; way?: Spot[] }[] }
export function momentsAt(s: Pick<Slide, 'items'>, step: number): Map<string, Moment> {
  const { opening, clicks } = playOf(s), all = new Map<string, Moment>(), get = (k: string) => { let m = all.get(k); if (!m) all.set(k, m = { hidden: false, grown: false, dimmed: false, moves: [] }); return m; }, seen = new Set<string>();
  // Whatever comes in before it goes out is not there at first.
  for (const a of [...opening.flat(), ...clicks.flat(2)]) { const k = a.para === undefined ? a.id : `${a.id}:${a.para}`; if (a.para !== undefined && !seen.has(a.id)) { seen.add(a.id); get(a.id).hidden = true; } if (seen.has(k)) continue; seen.add(k); get(k).hidden = a.does === 'in'; }
  [opening, ...clicks].slice(0, step + 1).forEach((stages, n) => {
    let wait = 0; for (const stage of stages) {
      for (const { id, does, how, pace, para, way, wait: own = 0 } of stage) {
        const m = get(para === undefined ? id : `${id}:${para}`); if (does === 'in') { m.hidden = false; if (para !== undefined) { const box = get(id); if (box.hidden) { box.hidden = false; if (n === step) box.moves.push({ does, how: 'appear', pace, wait: wait + own }); } } } else if (does === 'out') m.hidden = n < step; else if (way) m.at = way.at(-1)!; else if (how === 'grow') m.grown = true; else if (how === 'dim') m.dimmed = true;
        if (n === step) m.moves.push({ does, how, pace, wait: wait + own, ...(way ? { way } : {}) });
      }
      wait += lengthOf([stage]);
    }
  });
  return all;
}
/** For taking all of it away. */
export const STILL = Object.fromEntries([...DOES.flatMap((d) => FIELDS[d]), ...GOING, 'each'].map((k) => [k, undefined])) as Record<keyof Acting, undefined>;
