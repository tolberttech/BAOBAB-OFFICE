/** Decorative lettering, as WordArt in PowerPoint: words that change colour, have an outline or a glow, or stand on a bow. */
import type { Color, Shadow } from './model.ts';

export const BENDS = ['arch', 'bowl', 'circle', 'wave', 'rise', 'fall'] as const;
export type Bend = (typeof BENDS)[number];
/** `to` is what the colour of the words changes into, `dir` where to, in degrees: 0 is to the right, 90 is down. */
export interface Art { to?: Color; dir?: number; edge?: Color; edgeW?: number; glow?: Color; /** How far the glow reaches. */ glowR?: number; bend?: Bend }
/** What PowerPoint calls the same forms. Its own circle begins at the left; a bow that begins just behind the lowest point goes all around too, with the words centred at the top. */
export const WARPS: Record<Bend, string> = { arch: 'textArchUp', bowl: 'textArchDown', circle: 'textArchUp', wave: 'textWave1', rise: 'textSlantUp', fall: 'textSlantDown' };
export const CIRCLE_FROM = 5_460_000;
export const bendFrom = (warp: string | undefined, from: number | undefined): Bend | undefined => (warp === 'textCircle' ? 'circle' : warp === 'textArchUp' ? (from !== undefined && from > 5_400_000 && from < 8_100_000 ? 'circle' : 'arch') : BENDS.find((b) => WARPS[b] === warp));

/** Bows that words stand on, inside a box. */
export function bowOf(bend: 'arch' | 'bowl' | 'circle', w: number, h: number): string {
  const a = w / 2, b = h / 2; return bend === 'arch' ? `M0 ${b}A${a} ${b} 0 0 1 ${w} ${b}` : bend === 'bowl' ? `M0 ${b}A${a} ${b} 0 0 0 ${w} ${b}` : `M${a} ${h}A${a} ${b} 0 0 1 ${a} 0A${a} ${b} 0 0 1 ${a} ${h}`;
}
/** The other forms fill their box: how high the words are there, and how far down they begin at a place from 0 (left) to 1 (right), as parts of its height. */
export function bandOf(bend: 'wave' | 'rise' | 'fall'): { high: number; top: (t: number) => number } {
  if (bend === 'wave') return { high: 0.75, top: (t) => 0.125 + 1.25 * t * (1 - t) * (2 * t - 1) };
  return { high: 4 / 9, top: bend === 'rise' ? (t) => (5 / 9) * (1 - t) : (t) => (5 / 9) * t };
}

/** Looks to begin with. All use colours of the theme, so they change with it. */
export const LETTERINGS: { id: string; name: string; color: Color; art: Art; shadow?: Shadow; back?: Color }[] = [
  { id: 'dawn', name: 'Dawn', color: 'a3', art: { to: 'a4', dir: 90 } },
  { id: 'river', name: 'River', color: 'a2', art: { to: 'a1', dir: 0 } },
  { id: 'dusk', name: 'Dusk', color: 'a5', art: { to: 'a4', dir: 0 } },
  { id: 'edge', name: 'Edged', color: 'lt1', art: { edge: 'a1', edgeW: 1.5 } },
  { id: 'gold', name: 'Gold edge', color: 'a1', art: { edge: 'a3', edgeW: 1.5 } },
  { id: 'glow', name: 'Glow', color: 'lt1', art: { edge: 'a2', edgeW: 1, glow: 'a2', glowR: 10 } },
  { id: 'stamp', name: 'Stamp', color: 'a4', art: {}, shadow: { blur: 0, far: 4, dir: 45, color: 'a3', clear: 0 } },
  { id: 'lift', name: 'Lifted', color: 'a2', art: {}, shadow: { blur: 6, far: 6, dir: 90, color: '#000000', clear: 60 } },
];
