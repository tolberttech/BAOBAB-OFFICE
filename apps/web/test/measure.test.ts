import assert from 'node:assert/strict';
import { test } from 'node:test';
import { columns, lasting, share } from '../src/teams/measure.ts';

test('calls: time, data and places', () => {
  assert.deepEqual([0, 75, 3600, 3725].map(lasting), ['0:00', '1:15', '1:00:00', '1:02:05']);
  for (let n = 2; n <= 8; n++) assert.ok(share(n).bits * (n - 1) <= 1_200_000, `${n} people`);
  assert.deepEqual([[1, 1000, 600], [2, 1000, 600], [2, 390, 700], [4, 1000, 600], [8, 1300, 700], [6, 390, 700]].map(([n, w, h]) => columns(n!, w!, h!)), [1, 1, 1, 2, 3, 1]);
});
