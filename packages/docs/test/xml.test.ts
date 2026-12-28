import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseXml, textOf } from '../src/docx/xml.ts';

test('characters written as numbers are read, once', () => { assert.equal(textOf(parseXml('<t>caf&#233; &#x20A6;5 &amp;#10; &lt;b&gt;</t>')), 'café ₦5 &#10; <b>'); });
