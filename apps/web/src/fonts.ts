/** Fonts with the same letter widths, so lines break in the same places on a computer without Microsoft's fonts. */
export const FALLBACK: Record<string, string> = { Calibri: 'Carlito, "Segoe UI", sans-serif', Cambria: 'Caladea, Georgia, serif', Arial: '"Liberation Sans", Helvetica, sans-serif', 'Times New Roman': '"Liberation Serif", Times, serif', Georgia: 'Gelasio, serif', 'Courier New': '"Liberation Mono", monospace' };
/** How high a single line of each font is, for a letter size of 1. Word and PDF count line spacing from this height, and browsers from the letter size. */
const HEIGHTS: Record<string, number> = { Calibri: 1.221, Cambria: 1.172, Arial: 1.149, 'Times New Roman': 1.149, Georgia: 1.136, Verdana: 1.215, 'Courier New': 1.133 };
export const heightOf = (font: string) => HEIGHTS[font] ?? 1.17;
export const FONTS = ['Calibri', 'Cambria', 'Arial', 'Times New Roman', 'Georgia', 'Verdana', 'Courier New'];
