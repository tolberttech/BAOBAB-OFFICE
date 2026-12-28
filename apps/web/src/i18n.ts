/**
 * Every sentence people see goes through t(), written in English where it is used. A language is a table from those sentences to its own.
 * English is the only language offered: another is added here once a speaker has translated it and it has been tested on screen.
 */
const LANGUAGES: Record<string, Record<string, string>> = { en: {} };
export const locale = navigator.languages.find((l) => l.slice(0, 2) in LANGUAGES) ?? 'en';
const words = LANGUAGES[locale.slice(0, 2)]!;

export const t = (text: string, values: Record<string, string | number> = {}): string => (words[text] ?? text).replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

export function when(date: string | Date): string {
  const d = new Date(date), minutes = (Date.now() - d.getTime()) / 60_000;
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (minutes < 1) return t('Just now');
  if (minutes < 60) return relative.format(-Math.round(minutes), 'minute');
  if (minutes < 60 * 12) return relative.format(-Math.round(minutes / 60), 'hour');
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat(locale, minutes < 60 * 24 * 6 ? { weekday: 'short', hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }).format(d);
}
export const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : bytes < 1024 ** 3 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${(bytes / 1024 ** 3).toFixed(1)} GB`);
