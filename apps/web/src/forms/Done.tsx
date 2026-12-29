/** What comes after sending: thanks, and in a quiz the marks and the right answers. */
import './look.css';
import { CircleCheck, CircleX, Hourglass } from 'lucide-react';
import type { ReactNode } from 'react';
import { asks, words, type Data, type FormContent, type Marks, type Question } from '@baobab/forms';
import { t } from '../i18n.ts';

export interface Sent { thanks: string; marks: Marks | null; right: Question[] | null; again: boolean }
export const rightWords = (q: Question) => (q.type === 'choice' ? q.choices!.filter((c) => c.right).map((c) => c.text).join('; ') : (q.accept ?? []).join(t(' or ')));
export function Marked({ form, data, marks, right }: { form: FormContent; data: Data; marks: Marks; right: Question[] }) {
  const n = new Map(right.map((q) => [q.id, q])); return <ul className="forms-marked">{form.questions.filter((q) => asks(q) && marks.each[q.id]).map((q) => { const m = marks.each[q.id]!, r = n.get(q.id), good = m.points >= m.of; return <li key={q.id} data-good={m.open ? undefined : good}>{m.open ? <Hourglass aria-label={t('To be read')} /> : good ? <CircleCheck aria-label={t('Right')} /> : <CircleX aria-label={t('Wrong')} />}<div><b>{q.title || t('Question')}</b><span>{t('Your answer: {answer}', { answer: words(q, data[q.id]) || t('none') })}</span>{!good && !m.open && r && <span>{t('Right: {answer}', { answer: rightWords(r) })}</span>}</div><small>{m.open ? t('{n} marks, read by a person', { n: m.of }) : t('{n} of {of}', { n: m.points, of: m.of })}</small></li>; })}</ul>;
}
export function Done({ form, data, sent, children }: { form: FormContent; data: Data; sent: Sent; children?: ReactNode }) {
  const open = sent.marks && Object.values(sent.marks.each).some((x) => x.open); return <div className="forms-sheet" data-color={form.color}><div className="forms-done"><CircleCheck /><h1>{t('Your answers have been sent')}</h1><p>{sent.thanks || t('Thank you.')}</p>{sent.marks && sent.marks.of > 0 && <p className="forms-score"><b>{sent.marks.points}</b> {t('of {n} marks', { n: sent.marks.of })}{open && <small>{t('Some answers will still be read by a person.')}</small>}</p>}{children}</div>{sent.marks && sent.right && sent.marks.of > 0 && <Marked form={form} data={data} marks={sent.marks} right={sent.right} />}</div>;
}
