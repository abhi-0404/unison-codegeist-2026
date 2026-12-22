import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPair } from '../../src/engine/check';
import type { Lang } from '../../src/engine/types';
import { page } from '../dev/markup';
import { ex } from './facts/helpers';

/* Cycle 2 fixes after the frozen run. The sentences are invented. */

function verdicts(source: string, target: string, lang: Lang): string[] {
  const { result } = checkPair(page(source), page(target), { lang: 'en' }, { lang });
  return result.findings.map((f) => `${f.verdict} ${f.source?.fact.quote ?? '-'} > ${f.target?.fact.quote ?? '-'}`);
}

test('a natural reorder of a section number, a count and a year is not a swap', () => {
  assert.deepEqual(verdicts('Section 3 applies to all 12 offices since 2019.', 'Abschnitt 3 gilt seit 2019 für alle 12 Standorte.', 'de'), [
    'AGREES 3 > 3',
    'AGREES 12 > 12',
    'AGREES 2019 > 2019',
  ]);
  assert.deepEqual(verdicts('Article 5 covers 8 sites since 2021.', 'Depuis 2021, l’article 5 couvre 8 sites.', 'fr'), [
    'AGREES 5 > 5',
    'AGREES 8 > 8',
    'AGREES 2021 > 2021',
  ]);
});

test('swapped values of the same kind are still CANNOT TELL', () => {
  const sections = verdicts('Section 3 applies to staff, and section 4 to visitors.', 'Abschnitt 4 gilt für Besucher, und Abschnitt 3 für Mitarbeitende.', 'de');
  assert.ok(sections.length > 0 && sections.every((x) => x.startsWith('CANNOT TELL')), sections.join('; '));
  const years = verdicts('It started in 2019 and ended in 2021.', 'Es endete im Jahr 2021 und begann im Jahr 2019.', 'de');
  assert.ok(years.length > 0 && years.every((x) => x.startsWith('CANNOT TELL')), years.join('; '));
  const plain = verdicts('We have 7 sites and 12 staff.', 'Wir haben 12 Mitarbeitende und 7 Standorte.', 'de');
  assert.ok(plain.length > 0 && plain.every((x) => x.startsWith('CANNOT TELL')), plain.join('; '));
});

test('a changed section number is still reported', () => {
  assert.deepEqual(verdicts('Section 3 applies to all 12 offices.', 'Abschnitt 5 gilt für 12 Standorte.', 'de'), ['DIFFERS 3 > 5', 'AGREES 12 > 12']);
});

test('German compounds that end in a unit are lengths of time', () => {
  assert.deepEqual(ex('de', '25 Urlaubstage'), ['duration:25/day=25 Urlaubstage']);
  assert.deepEqual(ex('de', 'zwei Feiertage'), ['duration:2/day=zwei Feiertage']);
  assert.deepEqual(ex('de', '6 Betriebsstunden'), ['duration:360/minute=6 Betriebsstunden']);
  assert.deepEqual(ex('de', '3 Arbeitswochen'), ['duration:21/day=3 Arbeitswochen']);
  assert.deepEqual(ex('de', '3 Etagen und 4 Montage'), ['number:3=3', 'number:4=4']);
  assert.deepEqual(ex('en', '25 vacation days'), ['duration:25/day=25 vacation days']);
  assert.deepEqual(verdicts('You get 25 days of leave.', 'Sie haben 25 Urlaubstage.', 'de'), ['AGREES 25 days > 25 Urlaubstage']);
  assert.deepEqual(verdicts('You get 25 vacation days.', 'Sie haben 25 Urlaubstage.', 'de'), ['AGREES 25 vacation days > 25 Urlaubstage']);
  assert.deepEqual(verdicts('You get 25 vacation days.', 'Sie haben 24 Urlaubstage.', 'de'), ['DIFFERS 25 vacation days > 24 Urlaubstage']);
});

test('business day compounds stay apart from calendar days', () => {
  assert.deepEqual(ex('de', '10 Urlaubsarbeitstage'), ['duration:10/business-day=10 Urlaubsarbeitstage']);
  assert.deepEqual(verdicts('Notice of 25 calendar days.', 'Frist von 25 Arbeitstagen.', 'de'), ['CANNOT TELL 25 calendar days > 25 Arbeitstagen']);
  assert.deepEqual(verdicts('Notice of 25 days.', 'Frist von 25 Werktagen.', 'de'), ['CANNOT TELL 25 days > 25 Werktagen']);
});

test('a fortnight is 14 days', () => {
  assert.deepEqual(ex('en', 'in a fortnight'), ['duration:14/day=a fortnight']);
  assert.deepEqual(ex('es', 'durante una quincena'), ['duration:14/day?=una quincena']);
  assert.deepEqual(verdicts('Absent for more than a fortnight.', 'Länger als vierzehn Tage abwesend.', 'de'), ['AGREES a fortnight > vierzehn Tage']);
  assert.deepEqual(verdicts('Absent for a fortnight.', 'Absent pendant quinze jours.', 'fr'), ['AGREES a fortnight > quinze jours']);
  assert.deepEqual(verdicts('Absent for a fortnight.', 'Länger als drei Wochen abwesend.', 'de'), ['DIFFERS a fortnight > drei Wochen']);
});
