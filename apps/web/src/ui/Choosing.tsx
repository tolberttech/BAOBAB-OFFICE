/** Says that every click chooses one more thing, for people without a Shift key at hand, and lets them stop. */
import { t } from '../i18n.ts';
import { Button } from './kit.tsx';

export function Choosing({ n, onDone }: { n: number; onDone: () => void }) {
  return <div className="choosing" role="status"><span>{n ? t('{n} chosen. Click the others too.', { n }) : t('Click the things you want.')}</span><Button onClick={onDone}>{t('Done')}</Button></div>;
}
