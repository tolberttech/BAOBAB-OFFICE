/** Tells the sheets how this person writes numbers and dates. Imported by everything that shows or reads them. */
import { setWriting } from '@baobab/sheets';
import { comma, language } from '../i18n.ts';
setWriting({ comma, lang: language });
