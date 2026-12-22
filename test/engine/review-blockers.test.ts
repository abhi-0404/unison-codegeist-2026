import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPair } from '../../src/engine/check';
import type { Lang } from '../../src/engine/types';
import { page } from '../dev/markup';
import { ex } from './facts/helpers';

/* Code review findings on the cycle 1 and 2 rules. The sentences are invented. A changed value must never AGREE. */

function verdicts(source: string, target: string, lang: Lang): string[] {
  const { result } = checkPair(page(source), page(target), { lang: 'en' }, { lang });
  return result.findings.map((f) => `${f.verdict} ${f.source?.fact.quote ?? '-'} > ${f.target?.fact.quote ?? '-'}`);
}

function noAgrees(source: string, target: string, lang: Lang): void {
  const v = verdicts(source, target, lang);
  assert.ok(v.length > 0 && !v.some((x) => x.startsWith('AGREES')), `${source} | ${target} => ${v.join('; ')}`);
}

test('blocker 1: only plain calendar stems make a German compound a length of time', () => {
  noAgrees('It takes 3 hours.', 'Es dauert 3 Viertelstunden.', 'de');
  noAgrees('It takes 2 hours.', 'Es dauert 2 Doppelstunden.', 'de');
  noAgrees('It takes 2 days.', 'Es dauert 2 Halbtage.', 'de');
  noAgrees('It takes 4 hours.', 'Es dauert 4 Halbstunden.', 'de');
  noAgrees('It takes 3 weeks.', 'Es dauert 3 Doppelwochen.', 'de');
  noAgrees('It uses 8 hours.', 'Es nutzt 8 Kilowattstunden.', 'de');
  noAgrees('It uses 8 hours.', 'Es nutzt 8 Amperestunden.', 'de');
  noAgrees('It uses 8 hours.', 'Es nutzt 8 Wattstunden.', 'de');
  noAgrees('It uses 8 hours.', 'Es nutzt 8 Megawattstunden.', 'de');
  noAgrees('It takes 3 hours.', 'Es dauert 3 Dreiviertelstunden.', 'de');
  assert.deepEqual(ex('de', '3 Viertelstunden'), ['number:3=3']);
  assert.deepEqual(ex('de', '3 Freitage'), ['number:3=3']);
  assert.deepEqual(ex('de', '25 Urlaubstage'), ['duration:25/day=25 Urlaubstage']);
  assert.deepEqual(ex('de', '4 Krankheitstage'), ['duration:4/day=4 Krankheitstage']);
});

test('blocker 2: kinds never hide a swap of roles', () => {
  noAgrees('In 2019, section 3 listed 12 offices.', '3 Standorte standen im Jahr 2019 in Abschnitt 12.', 'de');
  noAgrees('Since 2019, 12 offices use section 3.', 'Abschnitt 12 gilt für 3 Standorte seit 2019.', 'de');
  noAgrees('Section 3 applies to 12 offices, see chapter 7.', 'Kapitel 7: 3 Standorte sind in Abschnitt 12.', 'de');
  noAgrees('Section 3 lists 12 offices.', '3 Standorte stehen in Abschnitt 12.', 'de');
  assert.deepEqual(verdicts('Section 3 applies to all 12 offices since 2019.', 'Abschnitt 3 gilt seit 2019 für alle 12 Standorte.', 'de'), [
    'AGREES 3 > 3',
    'AGREES 12 > 12',
    'AGREES 2019 > 2019',
  ]);
});

test('blocker 3: a month that is not next to the range, or not alone in the block, does not bridge', () => {
  noAgrees(
    'Registration closes in August and the event runs from 10 to 21 August.',
    'La inscripción cierra en agosto y el evento es del 10 al 21 en septiembre.',
    'es',
  );
  noAgrees('The event runs from 10 to 21 August.', 'Die Veranstaltung läuft vom 10. bis 21. im Juli, im August ist sie zu.', 'de');
  noAgrees('Closed from 10 to 21 August.', 'Cerrado del 10 al 21, nicht im August, sondern im Oktober.', 'de');
  noAgrees('Closed from 10 to 21 August.', 'Cerrado del 10 al 21 de este mes, no de agosto.', 'es');
  assert.deepEqual(verdicts('Closed from 10 to 21 August.', 'En agosto cerramos del 10 al 21.', 'es'), ['AGREES 10 > 10', 'AGREES 21 August > 21']);
});

test('major 4: a fraction after a length is part of it', () => {
  noAgrees('Valid for 1 year.', 'Valable un an et demi.', 'fr');
  noAgrees('Valid for 1 year.', 'Válido por un año y medio.', 'es');
  noAgrees('Valid for 1 day.', 'Valable un jour et demi.', 'fr');
  noAgrees('Valid for 1 month.', 'Valable un mois et demi.', 'fr');
  noAgrees('Valid for 2 weeks.', 'Valable deux semaines et demie.', 'fr');
  noAgrees('Valid for 3 days.', 'Válido 3 días y medio.', 'es');
  noAgrees('Valid for 3 days.', 'Valable 3 jours et demi.', 'fr');
  noAgrees('Valid for 1 hour.', 'Válido una hora y cuarto.', 'es');
  noAgrees('Valid for 1 hour.', 'Valable une heure et quart.', 'fr');
  noAgrees('Valid for 1 hour.', 'Válido una hora y tres cuartos.', 'es');
  noAgrees('Valid for 2 hours.', 'Gültig für 2 Stunden und einer halben.', 'de');
  noAgrees('Valid for a day and a half.', 'Gültig für einen Tag.', 'de');
  assert.deepEqual(ex('fr', 'un an et demi'), ['duration:18/month=un an et demi']);
  assert.deepEqual(ex('es', '3 días y medio'), ['duration:3.5/day=3 días y medio']);
  assert.deepEqual(verdicts('Valid for 3 days and a half.', 'Valable 3 jours et demi.', 'fr'), ['AGREES 3 days and a half > 3 jours et demi']);
});

test('major 5: a part of the day after an hour settles am or pm', () => {
  noAgrees('Closes at 9 am.', 'Schließt um 9 Uhr abends.', 'de');
  noAgrees('Closes at 3 am.', 'Schließt um 3 Uhr nachmittags.', 'de');
  noAgrees('Closes at 7 am.', 'Ferme à 7 heures du soir.', 'fr');
  noAgrees('Closes at 12 noon.', 'Schließt um 12 Uhr nachts.', 'de');
  noAgrees('Closes at 7 in the evening.', 'Cierra a las 7 de la mañana.', 'es');
  assert.deepEqual(verdicts('Closes at 9 pm.', 'Schließt um 9 Uhr abends.', 'de'), ['AGREES 9 pm > 9 Uhr abends']);
  assert.deepEqual(verdicts('Closes at 7 in the evening.', 'Cierra a las 7 de la tarde.', 'es'), ['AGREES 7 in the evening > 7 de la tarde']);
  assert.deepEqual(verdicts('Closes at 12 noon.', 'Schließt um 12 Uhr mittags.', 'de'), ['AGREES 12 noon > 12 Uhr mittags']);
  assert.deepEqual(ex('de', 'um 6 Uhr nachts'), ['time:06:00?=6 Uhr nachts']);
  assert.deepEqual(ex('de', 'um 15 Uhr morgens'), ['time:15:00?=15 Uhr morgens']);
  assert.deepEqual(ex('fr', 'à 3 heures de l’après-midi'), ['time:15:00=3 heures de l’après-midi']);
  assert.deepEqual(ex('de', 'am Montag um 9 Uhr'), ['time:09:00=9 Uhr']);
});

test('minor 1: 6 j/7 is 6 days, never the denominator', () => {
  assert.deepEqual(ex('fr', '24 h/24 et 6 j/7'), ['duration:1440/minute=24 h/24', 'duration:6/day=6 j/7']);
  assert.ok(!verdicts('Support 24/7.', 'Assistance 24 h/24 et 6 j/7.', 'fr').every((x) => x.startsWith('AGREES')));
  assert.deepEqual(verdicts('Support 24/7.', 'Assistance 24 h/24 et 7 j/7.', 'fr'), ['AGREES 24 > 24 h/24', 'AGREES 7 > 7 j/7']);
});
