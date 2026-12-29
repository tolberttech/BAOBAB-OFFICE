import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findTimes, join, type Span } from '../src/free.ts';

const at = (s: string) => Date.parse(`${s}Z`), HOUR = 3_600_000, look = { from: at('2027-01-05T10:10'), long: HOUR, zone: 'Africa/Monrovia', hours: [8, 17] as [number, number], days: [1, 2, 3, 4, 5], ahead: 14 };
test('busy times are joined', () => assert.deepEqual(join([[5, 6], [1, 3], [2, 4], [4, 5], [9, 9]]), [[1, 6]]));
test('a time that suits everybody comes first, on working days and in working hours', () => {
  const ama: Span[] = [[at('2027-01-05T10:00'), at('2027-01-05T16:30')]], kofi: Span[] = [[at('2027-01-06T08:00'), at('2027-01-06T12:00')]], [first, second, third] = findTimes({ ...look, people: [ama, kofi] });
  assert.equal(first!.at, at('2027-01-06T12:00')); assert.deepEqual(first!.missing, []); assert.equal(second!.at, at('2027-01-06T14:00')); assert.equal(third!.at, at('2027-01-07T08:00'));
  assert.equal(findTimes({ ...look, from: at('2027-01-08T16:30'), people: [] })[0]!.at, at('2027-01-11T08:00'), 'after Friday comes Monday');
});
test('when nothing suits everybody, the fewest are missing; and hours are those of the zone', () => {
  const always: Span[] = [[0, at('2030-01-01T00:00')]], found = findTimes({ ...look, people: [always, []] }); assert.equal(found.length, 5); assert.deepEqual(found[0]!.missing, [0]);
  assert.equal(findTimes({ ...look, zone: 'Asia/Tokyo', people: [] })[0]!.at, at('2027-01-05T23:00')); assert.deepEqual(findTimes({ ...look, long: 10 * HOUR, people: [] }), []);
});
