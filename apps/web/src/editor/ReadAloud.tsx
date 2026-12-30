import type { Editor } from '@tiptap/core';
import Bar from '../aloud/Bar.tsx';
import { editorReader } from './reader.ts';

export default function ReadAloud({ editor, onClose }: { editor: Editor; onClose: () => void }) { return <Bar open={() => editorReader(editor)} onClose={onClose} />; }
