/** A text whose parts look different. */
import type { CSSProperties } from 'react';
import type { PartLook, Style } from '@baobab/sheets';
import { family } from './measure.ts';

/** Lines of the cell itself cannot be taken away from a part by CSS, so a part without them stands apart from the line. */
function css(l: PartLook, base: Style): CSSProperties {
  const u = l.u ?? base.u, s = l.s ?? base.s, less = (base.u && l.u === 0) || (base.s && l.s === 0);
  return { ...(l.b !== undefined ? { fontWeight: l.b ? 700 : 400 } : {}), ...(l.i !== undefined ? { fontStyle: l.i ? 'italic' : 'normal' } : {}), ...(l.color ? { color: l.color } : {}), ...(l.size || l.up ? { fontSize: l.size ? `${l.size * (l.up ? 0.68 : 1)}pt` : '0.68em' } : {}), ...(l.font ? { fontFamily: family({ font: l.font }) } : {}), ...(l.up ? { verticalAlign: l.up > 0 ? 'super' : 'sub', lineHeight: 0 } : {}), ...(l.u || l.s || less ? { textDecoration: u || s ? `${u ? 'underline ' : ''}${s ? 'line-through' : ''}` : 'none' } : {}), ...(less ? { display: 'inline-block', whiteSpace: 'pre' } : {}) };
}
export const Parts = ({ parts, base = {} }: { parts: { text: string; look: PartLook }[]; base?: Style }) => <>{parts.map((p, i) => <span key={i} style={css(p.look, base)}>{p.text}</span>)}</>;
