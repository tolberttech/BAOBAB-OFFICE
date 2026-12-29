import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainText, type Node } from '@baobab/docs';
import { TEMPLATES } from '@baobab/docs/templates';
import { getSchema } from '@tiptap/core';
import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap';
import * as Y from 'yjs';
import { bodyOf } from '../src/body.ts';
import { documentExtensions } from '../src/editor/extensions.ts';

test('the words of a file in the list are the same as in the editor', () => {
  const taken: Node = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'It costs ' }, { type: 'text', text: 'ten', marks: [{ type: 'deletion', attrs: { id: 'a', author: 'Ama', date: '2026-01-01T00:00:00Z' } }] }, { type: 'text', text: 'twelve', marks: [{ type: 'bold' }] }] }] };
  for (const doc of [...TEMPLATES.map((x) => x.doc), taken]) { const y = new Y.Doc(); prosemirrorJSONToYXmlFragment(getSchema(documentExtensions()), doc, y.getXmlFragment('body')); assert.equal(plainText(bodyOf(y.getXmlFragment('body'))), plainText(doc)); }
  assert.ok(!plainText(taken).includes('ten'));
});
