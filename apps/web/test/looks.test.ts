/** Each app has its own look.css, but once two apps have been opened the styles of both are there. So no two may dress the same name. */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

test('no two apps give a look of their own to the same name', () => {
  const src = new URL('../src/', import.meta.url), by = new Map<string, Set<string>>();
  for (const app of readdirSync(src)) {
    const file = new URL(`${app}/look.css`, src); if (!existsSync(file)) continue;
    const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    // A rule for one name alone, such as ".box" or ".box, .other", reaches every element with that name, in any app.
    for (const [, list] of css.matchAll(/([^{};]+)\{/g)) for (const one of list!.split(',')) { const name = /^\.([\w-]+)$/.exec(one.trim())?.[1]; if (name) by.set(name, (by.get(name) ?? new Set()).add(app)); }
  }
  assert.ok(by.size > 100); assert.deepEqual([...by].filter(([, apps]) => apps.size > 1).map(([name, apps]) => `.${name}: ${[...apps].join(', ')}`), []);
});
