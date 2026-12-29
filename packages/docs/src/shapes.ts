/** The shapes of Slides and Sheets: their outlines as SVG paths, with the same proportions as in Office, and what Office calls them. */
export const SHAPES = ['rect', 'round', 'ellipse', 'triangle', 'rightTriangle', 'diamond', 'parallelogram', 'hexagon', 'pentagonArrow', 'chevron', 'arrowRight', 'arrowLeft', 'arrowUp', 'arrowDown', 'arrowBoth', 'star', 'plus', 'speech'] as const;
export type ShapeName = (typeof SHAPES)[number];

const poly = (...p: [number, number][]) => `M${p.map(([x, y]) => `${+x.toFixed(2)} ${+y.toFixed(2)}`).join('L')}Z`;
export function shapeOutline(shape: ShapeName, w: number, h: number): string {
  const s = Math.min(w, h), P = (...p: [number, number][]) => poly(...p);
  switch (shape) {
    case 'round': { const r = s * 0.16667; return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`; }
    case 'ellipse': return `M0 ${h / 2}A${w / 2} ${h / 2} 0 1 1 ${w} ${h / 2}A${w / 2} ${h / 2} 0 1 1 0 ${h / 2}Z`;
    case 'triangle': return P([w / 2, 0], [w, h], [0, h]);
    case 'rightTriangle': return P([0, 0], [w, h], [0, h]);
    case 'diamond': return P([w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]);
    case 'parallelogram': { const d = s * 0.25; return P([d, 0], [w, 0], [w - d, h], [0, h]); }
    case 'hexagon': { const d = s * 0.25; return P([d, 0], [w - d, 0], [w, h / 2], [w - d, h], [d, h], [0, h / 2]); }
    case 'pentagonArrow': { const d = s * 0.5; return P([0, 0], [w - d, 0], [w, h / 2], [w - d, h], [0, h]); }
    case 'chevron': { const d = s * 0.5; return P([0, 0], [w - d, 0], [w, h / 2], [w - d, h], [0, h], [d, h / 2]); }
    case 'arrowRight': { const d = s * 0.5; return P([0, h / 4], [w - d, h / 4], [w - d, 0], [w, h / 2], [w - d, h], [w - d, h * 0.75], [0, h * 0.75]); }
    case 'arrowLeft': { const d = s * 0.5; return P([w, h / 4], [d, h / 4], [d, 0], [0, h / 2], [d, h], [d, h * 0.75], [w, h * 0.75]); }
    case 'arrowUp': { const d = s * 0.5; return P([w / 4, h], [w / 4, d], [0, d], [w / 2, 0], [w, d], [w * 0.75, d], [w * 0.75, h]); }
    case 'arrowDown': { const d = s * 0.5; return P([w / 4, 0], [w / 4, h - d], [0, h - d], [w / 2, h], [w, h - d], [w * 0.75, h - d], [w * 0.75, 0]); }
    case 'arrowBoth': { const d = Math.min(s * 0.5, w / 2); return P([0, h / 2], [d, 0], [d, h / 4], [w - d, h / 4], [w - d, 0], [w, h / 2], [w - d, h], [w - d, h * 0.75], [d, h * 0.75], [d, h]); }
    case 'star': return P(...Array.from({ length: 10 }, (_, i): [number, number] => { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.2 : 0.5; return [w / 2 + (w * r * Math.cos(a)) * 1.0515, h * 0.5528 + h * r * Math.sin(a) * 1.1056]; }));
    case 'plus': { const d = s * 0.25; return P([d, 0], [w - d, 0], [w - d, d], [w, d], [w, h - d], [w - d, h - d], [w - d, h], [d, h], [d, h - d], [0, h - d], [0, d], [d, d]); }
    case 'speech': return P([0, 0], [w, 0], [w, h], [w * 0.4167, h], [w * 0.2917, h * 1.125], [w * 0.1667, h], [0, h]);
    default: return P([0, 0], [w, 0], [w, h], [0, h]);
  }
}
export const SHAPE_PRESETS: Record<ShapeName, string> = { rect: 'rect', round: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', rightTriangle: 'rtTriangle', diamond: 'diamond', parallelogram: 'parallelogram', hexagon: 'hexagon', pentagonArrow: 'homePlate', chevron: 'chevron', arrowRight: 'rightArrow', arrowLeft: 'leftArrow', arrowUp: 'upArrow', arrowDown: 'downArrow', arrowBoth: 'leftRightArrow', star: 'star5', plus: 'plus', speech: 'wedgeRectCallout' };
export const PRESET_SHAPES: Record<string, ShapeName> = { ...Object.fromEntries(Object.entries(SHAPE_PRESETS).map(([k, v]) => [v, k as ShapeName])), flowChartProcess: 'rect', flowChartTerminator: 'round', flowChartAlternateProcess: 'round', flowChartConnector: 'ellipse', flowChartDecision: 'diamond', flowChartInputOutput: 'parallelogram', flowChartPreparation: 'hexagon', mathPlus: 'plus', snipRoundRect: 'round' };
/** What comes near to the other shapes of Office. */
export const NEAR_SHAPES: Record<string, ShapeName> = { round1Rect: 'round', round2SameRect: 'round', round2DiagRect: 'round', snip1Rect: 'rect', snip2SameRect: 'rect', snip2DiagRect: 'rect', plaque: 'round', wedgeRoundRectCallout: 'speech', wedgeEllipseCallout: 'speech', star4: 'star', star6: 'star', star8: 'star', octagon: 'hexagon', heptagon: 'hexagon', pentagon: 'hexagon', trapezoid: 'parallelogram', stripedRightArrow: 'arrowRight', notchedRightArrow: 'arrowRight', frame: 'rect', bevel: 'rect', foldedCorner: 'rect' };
