import { isOwn, LAYOUT_NAMES, layoutName, type MasterPage, type Presentation } from '@baobab/slides';
import { t } from '../i18n.ts';

/** The name of a layout or of the page behind every slide, as people see it. */
export const pageName = (k: MasterPage, show: Pick<Presentation, 'masters'>): string => (k === 'all' ? t('Every slide') : isOwn(k) ? layoutName(show, k) : t(LAYOUT_NAMES[k]));
