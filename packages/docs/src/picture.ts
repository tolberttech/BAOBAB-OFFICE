/** How a picture in the text looks: where it stands, which part of it shows, how it is turned and what is around it. */
export type Cut = [left: number, top: number, right: number, bottom: number];
export const PICTURE_FORMS = ['round', 'oval'] as const;
/** Where a picture stands when the text does not make room for it. */
export const FREE = ['behind', 'front'] as const;
export const isFree = (side: unknown): side is (typeof FREE)[number] => side === 'behind' || side === 'front';
export interface PictureLook { /** Beside the text, or at a free place behind it or in front of it, instead of in the line. */ side: 'left' | 'right' | (typeof FREE)[number] | null; /** A free place, in pixels from the left edge of the text and from the top of the paragraph that holds the picture. */ x: number; y: number; /** The parts of the picture that are cut off, from 0 to 1. */ crop: Cut | null; /** Degrees, clockwise. */ turn: number; flip: 'h' | 'v' | 'hv' | null; /** The colour of the line around it. */ line: string | null; /** The width of that line, in points. */ lineWidth: number; form: (typeof PICTURE_FORMS)[number] | null }
export const PLAIN_PICTURE: PictureLook = { side: null, x: 0, y: 0, crop: null, turn: 0, flip: null, line: null, lineWidth: 1, form: null };

/** A cut from a list or from words such as "0.1 0 0.2 0". At least a twentieth of the picture stays. */
export function cleanCut(v: unknown): Cut | null {
  const n = (typeof v === 'string' ? v.split(' ') : Array.isArray(v) ? v : []).map((x) => Math.round(Math.min(0.95, Math.max(0, Number(x) || 0)) * 1e4) / 1e4); if (n.length !== 4 || !n.some((x) => x > 0.0005)) return null;
  const [l, t, r, b] = n as Cut; return l + r > 0.95 || t + b > 0.95 ? null : [l, t, r, b];
}
export function cleanPicture(a: Record<string, unknown> | undefined): PictureLook {
  const turn = Math.round(Number(a?.turn) || 0), width = Number(a?.lineWidth);
  const side = a?.side === 'left' || a?.side === 'right' || isFree(a?.side) ? a.side : null, at = (v: unknown) => (isFree(side) ? Math.round(Math.min(4000, Math.max(-2000, Number(v) || 0))) || 0 : 0);
  return { side, x: at(a?.x), y: at(a?.y), crop: cleanCut(a?.crop), turn: ((turn % 360) + 360) % 360, flip: a?.flip === 'h' || a?.flip === 'v' || a?.flip === 'hv' ? a.flip : null, line: typeof a?.line === 'string' && /^#[0-9a-f]{6}$/i.test(a.line) ? a.line.toLowerCase() : null, lineWidth: width >= 0.25 && width <= 12 ? width : 1, form: PICTURE_FORMS.find((f) => f === a?.form) ?? null };
}
/** Only what differs from a plain picture, as it is kept in a document. */
export const pictureAttrs = (a: Record<string, unknown> | undefined): Partial<PictureLook> => { const l = cleanPicture(a); return Object.fromEntries(Object.entries(l).filter(([k, v]) => (k === 'lineWidth' ? l.line !== null && v !== 1 : v))) as Partial<PictureLook>; };
/** The room a turned picture takes, for one that is `w` wide and `h` high. */
export const roomOf = (w: number, h: number, turn: number): [w: number, h: number] => { const r = (turn * Math.PI) / 180, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r)); return [w * c + h * s, w * s + h * c]; };
/** Whether a turn stands a picture on its side. Excel then keeps the place of a picture as high as it is wide. */
export const onSide = (turn: number): boolean => { const t = ((turn % 180) + 180) % 180; return t >= 45 && t < 135; };
/** The corners of a picture, for a style sheet: as round as in Word, a sixth of its shorter side. */
export const cornersOf = (form: PictureLook['form'], w: number, h: number): string => (form === 'oval' ? '50%' : form === 'round' && w > 0 && h > 0 ? `${((100 / 6) * Math.min(1, h / w)).toFixed(2)}% / ${((100 / 6) * Math.min(1, w / h)).toFixed(2)}%` : '');
