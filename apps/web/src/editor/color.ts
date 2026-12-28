/** One steady colour for each person. The same list is in styles.css as .change-0 to .change-7. */
export const COLORS = ['#1d6b3f', '#1f4d8f', '#8a4b08', '#7a2e6b', '#0f6674', '#9b2c2c', '#4a5a1c', '#5b3fa0'];
export const colorNumber = (s: string) => [...s].reduce((n, c) => (n * 31 + c.codePointAt(0)!) >>> 0, 7) % COLORS.length;
export const colorOf = (s: string) => COLORS[colorNumber(s)]!;
