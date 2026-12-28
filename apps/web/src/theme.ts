export type Theme = 'system' | 'light' | 'dark';
export const theme = (): Theme => (localStorage.getItem('baobab-theme') as Theme | null) ?? 'system';
const dark = matchMedia('(prefers-color-scheme: dark)');
export function applyTheme(next?: Theme) {
  if (next) localStorage.setItem('baobab-theme', next);
  const now = theme();
  document.documentElement.dataset.theme = now === 'system' ? (dark.matches ? 'dark' : 'light') : now;
}
dark.addEventListener('change', () => applyTheme());
