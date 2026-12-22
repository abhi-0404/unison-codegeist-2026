import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPair } from '../../src/engine/check';
import type { Lang } from '../../src/engine/types';
import { page } from '../dev/markup';
import { ex } from './facts/helpers';

/*
 * One small test per cause fixed after the second blind development set. The sentences are invented.
 * The engine must read the same fact on both sides of a pair, and a changed value must never AGREE.
 */

function verdicts(source: string, target: string, lang: Lang): string[] {
  const { result } = checkPair(page(source), page(target), { lang: 'en' }, { lang });
  return result.findings.map((f) => `${f.verdict} ${f.source?.fact.quote ?? '-'} > ${f.target?.fact.quote ?? '-'}`);
}

test('cause 1: hour ranges and bare hours line up with the translation', () => {
  assert.deepEqual(verdicts('Open daily 9-17.', 'Täglich von 9 bis 17 Uhr geöffnet.', 'de'), ['AGREES 9 > 9', 'AGREES 17 > 17 Uhr']);
  assert.deepEqual(verdicts('Open daily 9-17.', 'Ouvert tous les jours de 9 h à 17 h.', 'fr'), ['AGREES 9 > 9 h', 'AGREES 17 > 17 h']);
  assert.deepEqual(verdicts('Open daily 9-17.', 'Abierto cada día de 9 a 17 h.', 'es'), ['AGREES 9 > 9', 'AGREES 17 > 17 h']);
  assert.deepEqual(verdicts('Open daily 9:00-17:00.', 'Ouvert tous les jours 9 h-17 h.', 'fr'), ['AGREES 9:00 > 9 h', 'AGREES 17:00 > 17 h']);
  assert.deepEqual(verdicts('Open 8:30-16:30.', 'Ouvert 8 h 30-16 h 30.', 'fr'), ['AGREES 8:30 > 8 h 30', 'AGREES 16:30 > 16 h 30']);
});

test('cause 1: a changed end of a range is reported, never agreed', () => {
  const v = verdicts('Open daily 9-17.', 'Täglich von 9 bis 18 Uhr geöffnet.', 'de');
  assert.deepEqual(v, ['AGREES 9 > 9', 'DIFFERS 17 > 18 Uhr']);
});

test('cause 1: one bare number never matches a lone time, and equal numbers are left alone', () => {
  assert.ok(!verdicts('Room 9 is free.', 'Um 9 Uhr ist der Raum frei.', 'de').some((x) => x.startsWith('AGREES')));
  assert.deepEqual(verdicts('See pages 9-17.', 'Siehe Seiten 9-17.', 'de'), ['AGREES 9 > 9', 'AGREES 17 > 17']);
});

test('cause 2: hours are lengths after an amount word and times after a clock word', () => {
  assert.deepEqual(ex('fr', 'Jusqu’à 20 heures par mois'), ['duration:1200/minute=20 heures']);
  assert.deepEqual(ex('fr', 'moins de 8 heures'), ['duration:480/minute=8 heures']);
  assert.deepEqual(ex('fr', 'à 8 heures'), ['time:08:00=8 heures']);
  assert.deepEqual(ex('fr', 'jusqu’à 17 h'), ['time:17:00=17 h']);
  assert.deepEqual(ex('es', 'más de 6 horas'), ['duration:360/minute=6 horas']);
  assert.deepEqual(ex('es', 'hasta 3 horas'), ['duration:180/minute=3 horas']);
  assert.deepEqual(ex('es', 'a las 17 horas'), ['time:17:00=17 horas']);
  assert.deepEqual(verdicts('Never longer than 4 hours.', 'Jamais plus de 4 heures.', 'fr'), ['AGREES 4 hours > 4 heures']);
  assert.deepEqual(verdicts('At most 2 hours.', 'Máximo de 3 horas por reserva.', 'es'), ['DIFFERS 2 hours > 3 horas']);
});

test('cause 3: spoken clock times, noon and spelled-out lengths', () => {
  assert.deepEqual(ex('de', 'um Viertel nach drei am Nachmittag'), ['time:15:15=Viertel nach drei am Nachmittag']);
  assert.deepEqual(ex('de', 'am Montag um 9 Uhr'), ['time:09:00=9 Uhr']);
  assert.deepEqual(ex('de', 'um Viertel vor neun'), ['time:08:45?=Viertel vor neun']);
  assert.deepEqual(ex('fr', 'à midi'), ['time:12:00=midi']);
  assert.deepEqual(ex('fr', 'le Midi'), []);
  assert.deepEqual(ex('en', 'about a quarter of an hour'), ['duration:15/minute=a quarter of an hour']);
  assert.deepEqual(ex('en', 'an hour and a half'), ['duration:90/minute=an hour and a half']);
  assert.deepEqual(ex('de', 'eine halbe Stunde'), ['duration:30/minute=eine halbe Stunde']);
  assert.deepEqual(ex('fr', 'une heure et demie'), ['duration:90/minute=une heure et demie']);
  assert.deepEqual(ex('es', 'media hora'), ['duration:30/minute=media hora']);
  assert.deepEqual(verdicts('Valid for 90 minutes.', 'Gültig für anderthalb Stunden.', 'de'), ['AGREES 90 minutes > anderthalb Stunden']);
  assert.ok(!verdicts('Takes a quarter of an hour.', 'Dauert eine Stunde.', 'de').some((x) => x.startsWith('AGREES')));
});

test('cause 3: the pm after a range belongs to its start', () => {
  assert.deepEqual(ex('en', '1:30-3:00 pm'), ['time:13:30=1:30', 'time:15:00=3:00 pm']);
  assert.deepEqual(ex('en', '11:00-1:00 pm'), ['time:11:00=11:00', 'time:13:00=1:00 pm']);
  assert.deepEqual(ex('en', '9-5 pm'), ['time:09:00=9', 'time:17:00=5 pm']);
  assert.deepEqual(verdicts('Wed 1:30-3:00 pm.', 'Mi 13:30-15:00 Uhr.', 'de'), ['AGREES 1:30 > 13:30', 'AGREES 3:00 pm > 15:00 Uhr']);
});

test('cause 4: dates without a year', () => {
  assert.deepEqual(ex('de', 'bis zum 31.12. einreichen'), ['date:--12-31=31.12.']);
  assert.deepEqual(ex('de', 'siehe Abschnitt 4.2. unten'), ['number:4.2=4.2']);
  assert.deepEqual(verdicts('Due by 31 December.', 'Fällig bis zum 31.12.', 'de'), ['AGREES 31 December > 31.12.']);
  assert.deepEqual(verdicts('Closed from 10 to 21 August.', 'Im August geschlossen vom 10. bis 21.', 'de').filter((x) => x.startsWith('AGREES')).length, 0);
  assert.deepEqual(verdicts('Closed from 10 to 21 August.', 'En agosto cerramos del 10 al 21.', 'es'), ['AGREES 10 > 10', 'AGREES 21 August > 21']);
  assert.ok(!verdicts('Closed from 10 to 21 August.', 'En septiembre cerramos del 10 al 21.', 'es').some((x) => x.startsWith('AGREES')));
});

test('cause 5: quantity words, phone numbers, versions and 24/7', () => {
  assert.deepEqual(ex('de', 'davon tausend Kunden'), ['number:1000=tausend']);
  assert.deepEqual(ex('fr', 'Appelez le 0800 555 777.'), ['code:0800555777=0800 555 777']);
  assert.deepEqual(ex('en', 'Release 6.1 is out'), ['code:v6.1=Release 6.1']);
  assert.deepEqual(ex('es', 'Versión 6.1'), ['code:v6.1=Versión 6.1']);
  assert.deepEqual(ex('fr', 'une seconde validation'), []);
  assert.deepEqual(ex('fr', 'attendez une seconde.'), ['duration:1/second=une seconde']);
  assert.deepEqual(ex('fr', '24 h/24 et 7 j/7'), ['duration:1440/minute=24 h/24', 'duration:7/day=7 j/7']);
  assert.deepEqual(ex('de', 'von 30 auf 45 Sekunden'), ['duration:0.5/minute=30', 'duration:0.75/minute=45 Sekunden']);
  assert.deepEqual(ex('es', 'el tercer trimestre'), ['number:3=tercer']);
  assert.deepEqual(verdicts('Staffed 24/7.', 'Joignable 24 h/24 et 7 j/7.', 'fr'), ['AGREES 24 > 24 h/24', 'AGREES 7 > 7 j/7']);
});

test('lengths in days against months differ only when they cannot overlap', () => {
  assert.deepEqual(verdicts('Notice of 6 weeks.', 'Préavis de 6 mois.', 'fr'), ['DIFFERS 6 weeks > 6 mois']);
  assert.deepEqual(verdicts('Notice of 1 month.', 'Préavis de 30 jours.', 'fr'), ['CANNOT TELL 1 month > 30 jours']);
  assert.deepEqual(verdicts('Notice of 3 months.', 'Préavis de 13 semaines.', 'fr'), ['CANNOT TELL 3 months > 13 semaines']);
});
