/** Choosing the language of the app, on this device. */
import { Languages } from 'lucide-react';
import { chooseLanguage, chosen, language, LANGUAGES, t, type Language } from './i18n.ts';

export const LanguageChoice = ({ small }: { small?: boolean }) => <label className={small ? 'language small' : 'field language'}>{small ? <><Languages aria-hidden="true" /><span className="sr">{t('Language')}</span></> : t('Language')}
  <select value={small ? language : chosen ?? ''} onChange={(e) => chooseLanguage((e.target.value || null) as Language | null)}>{!small && <option value="">{t('Same as this browser')}</option>}{LANGUAGES.map((l) => <option key={l.id} value={l.id} lang={l.id}>{l.name}</option>)}</select>
  {!small && !LANGUAGES.find((l) => l.id === language)!.checked && <small>{t('This translation is new, and has not been checked by a native speaker yet. Tell us what sounds wrong.')}</small>}</label>;
