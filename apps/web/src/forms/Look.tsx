/** A form to look at only: for people with a link to the file, and for earlier versions. */
import './look.css';
import { useCallback } from 'react';
import { asks, type FormContent } from '@baobab/forms';
import { assetUrl } from '../assets.ts';
import { Asked, Cover, Input, numbersOf } from './Fill.tsx';

export default function Look({ file, content }: { file: string; content: FormContent }) {
  const picture = useCallback((h: string) => assetUrl(file, h), [file]), numbers = numbersOf(content.questions);
  return <div className="forms-sheet forms-look" data-color={content.color}><Cover form={content} picture={picture} />{content.questions.map((q) => <Asked key={q.id} q={q} n={numbers.get(q.id) ?? null} quiz={content.quiz} picture={picture} id={`look-${q.id}`}>{asks(q) && <Input q={q} value={undefined} set={() => {}} still names={`look-${q.id}`} />}</Asked>)}</div>;
}
