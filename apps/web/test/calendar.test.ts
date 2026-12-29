import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readQuick } from '../src/calendar/quick.ts';
import { lastOf, nthOf, remindWords, ruleWords, timeWords, untilWords } from '../src/calendar/say.ts';

const now = '2027-01-05T10:20', q = (s: string) => { const r = readQuick(s, now); return r && [r.title, r.start, r.end, r.place]; };
test('a line in words becomes an event', () => { // the 5th of January 2027 is a Tuesday
  assert.deepEqual(q('Lunch with Esi tomorrow 12:30'), ['Lunch with Esi', '2027-01-06T12:30', '2027-01-06T13:30', '']); assert.deepEqual(q('Lunch with Esi tomorrow at 12:30 for 2 hours at Mama Ruth'), ['Lunch with Esi', '2027-01-06T12:30', '2027-01-06T14:30', 'Mama Ruth']); assert.deepEqual(q('Meeting Friday 3-4pm'), ['Meeting', '2027-01-08T15:00', '2027-01-08T16:00', '']);
  assert.deepEqual(q('Dentist at 9'), ['Dentist', '2027-01-06T09:00', '2027-01-06T10:00', '']); assert.deepEqual(q('Call Ama at 3'), ['Call Ama', '2027-01-05T15:00', '2027-01-05T16:00', '']); assert.deepEqual(q('Independence Day 26 July'), ['Independence Day', '2027-07-26', '2027-07-27', '']); assert.deepEqual(q('Report due January 2nd'), ['Report due', '2028-01-02', '2028-01-03', '']); assert.deepEqual(q('Night bus today 23:00-01:00'), ['Night bus', '2027-01-05T23:00', '2027-01-06T01:00', '']);
  assert.deepEqual(readQuick('Choir every Wednesday 18:00', now)!.rule, { every: 'week', step: 1, days: [3] }); assert.equal(readQuick('Choir every Wednesday 18:00', now)!.start, '2027-01-06T18:00'); assert.deepEqual(readQuick('Pay rent monthly on 1 February', now)!.rule, { every: 'month', step: 1 }); assert.equal(q('Buy 3 bags of rice'), null); assert.equal(q('Party 31 February'), null); assert.deepEqual(q('Dinner tonight at 8'), ['Dinner', '2027-01-05T20:00', '2027-01-05T21:00', '']); assert.equal(q('Marathon training'), null);
});
test('rules, times and reminders in words', () => {
  assert.equal(ruleWords({ every: 'week', step: 1, days: [1, 2, 3, 4, 5] }, '2027-01-05'), 'Every weekday, Monday to Friday'); assert.equal(ruleWords({ every: 'week', step: 2 }, '2027-01-05', ), 'Every 2 weeks on Tuesday'); assert.equal(ruleWords({ every: 'month', step: 1, nth: 1, count: 3 }, '2027-01-05'), 'Every month on the first Tuesday, 3 times'); assert.match(ruleWords({ every: 'year', step: 1, until: '2030-01-05' }, '2027-01-05'), /^Every year on .*January.*, until .*2030/);
  assert.equal(remindWords(90, false), '90 minutes before'); assert.equal(remindWords(1440, false), '1 day before'); assert.match(remindWords(-540, true), /^On the day at 9:00/); assert.match(remindWords(360, true), /^The day before at (6:00|18:00)/); assert.equal(nthOf('2027-01-31'), -1); assert.equal(lastOf('2027-01-26'), true); assert.equal(lastOf('2027-01-19'), false); assert.match(timeWords({ allDay: true, start: '2027-01-05', end: '2027-01-06' }), /Tuesday/); assert.equal(untilWords(600_000), 'In 10 minutes');
});

test('a line in French is read too, and its other words stay', () => {
  const f = (s: string) => { const r = readQuick(s, now, 'fr'); return r && [r.title, r.start.slice(5), r.end.slice(5), r.place]; };
  const cases: [string, [string, string, string, string] | null][] = [
    ['Déjeuner avec Awa demain à 12h30 pendant 2 heures chez Mama Ruth', ['Déjeuner avec Awa', '01-06T12:30', '01-06T14:30', 'chez Mama Ruth']], ['Réunion mardi prochain de 9h à 11h30 à Dakar', ['Réunion', '01-12T09:00', '01-12T11:30', 'Dakar']], ['Dentiste le jeudi 14 janvier 15h', ['Dentiste', '01-14T15:00', '01-14T16:00', '']],
    ['Mon ami arrive vendredi', ['Mon ami arrive', '01-08', '01-09', '']], ['Dîner ce soir à 20h', ['Dîner', '01-05T20:00', '01-05T21:00', '']], ['Appel demain soir à 8h pendant une demi-heure', ['Appel', '01-06T20:00', '01-06T20:30', '']], ['Marché après-demain', ['Marché', '01-07', '01-08', '']], ['Fête le 1er mai à midi', ['Fête', '05-01T12:00', '05-01T13:00', '']],
    ['Visite dans 2 semaines', ['Visite', '01-19', '01-20', '']], ['Cours 14h-15h30 aujourd’hui', ['Cours', '01-05T14:00', '01-05T15:30', '']], ['Acheter 3 sacs de riz', null], ['Fête le 31 février', null], ['Révision du mois de mars', null], ['Bilan le 12/2 pendant 1h30 à 10h', ['Bilan', '02-12T10:00', '02-12T11:30', '']]];
  assert.deepEqual(cases.map(([s]) => [s, f(s)]), cases); assert.deepEqual(readQuick('Chorale tous les mercredis à 18h', now, 'fr')!.rule, { every: 'week', step: 1, days: [3] }); assert.deepEqual(readQuick('Loyer chaque mois le 1er février', now, 'fr')!.rule, { every: 'month', step: 1 });
  assert.equal(readQuick('Mon ami', now, 'fr'), null);
});
