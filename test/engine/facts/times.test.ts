import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Lang } from '../../../src/engine/types';
import { ex, type Row } from './helpers';

const CASES: Record<Lang, Row[]> = {
  en: [
    ['at 14:30', ['time:14:30=14:30']],
    ['at 2:30 pm', ['time:14:30=2:30 pm']],
    ['at 2:30 p.m.', ['time:14:30=2:30 p.m.']],
    ['at 9 am', ['time:09:00=9 am']],
    ['at 9:00 AM', ['time:09:00=9:00 AM']],
    ['at 12 pm', ['time:12:00=12 pm']],
    ['at 12:15 am', ['time:00:15=12:15 am']],
    ['at 9:05', ['time:09:05=9:05']],
    ['from 9 am to 5 pm', ['time:09:00=9 am', 'time:17:00=5 pm']],
    ['from 9:00-17:30', ['time:09:00=9:00', 'time:17:30=17:30']],
    ['at 25:61', ['number:25=25', 'number:61=61']],
    ['at 24:00', ['time:24:00=24:00']],
    ['the ratio 3:1 and 1:2', ['number:3=3', 'number:1=1', 'number:1=1', 'number:2=2']],
  ],
  de: [
    ['um 14:30 Uhr', ['time:14:30=14:30 Uhr']],
    ['um 14.30 Uhr', ['time:14:30=14.30 Uhr']],
    ['um 9 Uhr', ['time:09:00=9 Uhr']],
    ['um 9:00 Uhr', ['time:09:00=9:00 Uhr']],
    ['um 09.00 Uhr', ['time:09:00=09.00 Uhr']],
    ['von 9 bis 17.30 Uhr', ['time:09:00=9', 'time:17:30=17.30 Uhr']],
    ['um 14:30', ['time:14:30=14:30']],
    ['bis 17.30 Uhr geöffnet', ['time:17:30=17.30 Uhr']],
    ['um 25 Uhr', ['number:25=25']],
    ['Version 14.30 ist da', ['code:v14.30=Version 14.30']],
    ['um 2:30 pm', ['time:14:30=2:30 pm']],
  ],
  fr: [
    ['à 14:30', ['time:14:30=14:30']],
    ['à 14 h 30', ['time:14:30=14 h 30']],
    ['à 14h30', ['time:14:30=14h30']],
    ['à 9 h', ['time:09:00=9 h']],
    ['à 9h', ['time:09:00=9h']],
    ['à 9 heures', ['time:09:00=9 heures']],
    ['à 9 heures 30', ['time:09:30=9 heures 30']],
    ['de 9 à 17 h 30', ['time:09:00=9', 'time:17:30=17 h 30']],
    ['de 9 h à 17 h 30', ['time:09:00=9 h', 'time:17:30=17 h 30']],
    ['à 2:30 pm', ['time:14:30=2:30 pm']],
    ['pendant 2 h', ['duration:120/minute=2 h']],
  ],
  es: [
    ['a las 14:30', ['time:14:30=14:30']],
    ['a las 14:30 h', ['time:14:30=14:30 h']],
    ['a las 14.30 h', ['time:14:30=14.30 h']],
    ['a las 14:30 horas', ['time:14:30=14:30 horas']],
    ['a las 9 h', ['time:09:00=9 h']],
    ['a las 9 horas', ['time:09:00=9 horas']],
    ['a las 9:00 am', ['time:09:00=9:00 am']],
    ['a las 5 pm', ['time:17:00=5 pm']],
    ['de 9 a 17 h', ['time:09:00=9', 'time:17:00=17 h']],
    ['de 9:00 a 17:30 h', ['time:09:00=9:00', 'time:17:30=17:30 h']],
    ['durante 2 horas', ['duration:120/minute=2 horas']],
  ],
};

for (const lang of ['en', 'de', 'fr', 'es'] as const) {
  test(`times ${lang}`, () => {
    const bad: string[] = [];
    for (const [text, expected] of CASES[lang]) {
      const got = ex(lang, text);
      if (JSON.stringify(got) !== JSON.stringify(expected)) {
        bad.push(`${JSON.stringify(text)}\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(got)}`);
      }
    }
    assert.deepEqual(bad, []);
  });
}
