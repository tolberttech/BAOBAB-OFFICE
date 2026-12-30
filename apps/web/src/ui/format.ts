/** Numbers as people read them. */
import { locale } from '../i18n.ts';

/** How large a file is, in the language of the app. */
export function sizeText(bytes: number): string {
  const [unit, n] = bytes < 1e6 ? ['kilobyte', Math.max(1, bytes / 1e3)] : bytes < 1e9 ? ['megabyte', bytes / 1e6] : ['gigabyte', bytes / 1e9];
  return new Intl.NumberFormat(locale, { style: 'unit', unit: unit as string, maximumFractionDigits: unit !== 'kilobyte' && (n as number) < 10 ? 1 : 0 }).format(n as number);
}
