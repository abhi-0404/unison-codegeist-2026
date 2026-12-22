import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Lang } from '../../../src/engine/types';
import { ex, facts, type Row } from './helpers';

interface Case {
  lang: Lang;
  region?: string;
  rows: Row[];
}

const NNBSP = '\u202f';
const NBSP = '\u00a0';

const CASES: Case[] = [
  {
    lang: 'en',
    rows: [
      ['We have 1,000 files', ['number:1000=1,000']],
      ['We have 1,000.50 points', ['number:1000.5=1,000.50']],
      ['We have 12,345,678 rows', ['number:12345678=12,345,678']],
      ['We have 1000 files', ['number:1000=1000']],
      ['Set 0.5 as the limit', ['number:0.5=0.5']],
      ['Set it to 3.14 now', ['number:3.14=3.14']],
      ['It is -5 degrees', ['number:-5=-5']],
      ['Between 10 and 20 items', ['number:10=10', 'number:20=20']],
      ['10-20 items', ['number:10=10', 'number:20=20']],
      ['10 to 20 items', ['number:10=10', 'number:20=20']],
      ['Pick five and twenty-one', ['number:5=five', 'number:21=twenty-one']],
      ['Pick twenty one items', ['number:21=twenty one']],
      ['Exactly ninety-nine cases', ['number:99=ninety-nine']],
      ['It is on the 3rd floor', ['number:3=3rd']],
      ['This is a test with one reviewer', []],
      ['An owner takes a decision', []],
      ['Only one of them agreed', []],
      ['one two three', ['number:2=two', 'number:3=three']],
      ['1.000 files', ['number:1?=1.000']],
      ['5 million users', ['number:5000000=5 million']],
    ],
  },
  {
    lang: 'de',
    rows: [
      ['Es gibt 1.000 Dateien', ['number:1000=1.000']],
      ['Es gibt 1.000,50 Punkte', ['number:1000.5=1.000,50']],
      ['Es gibt 1.250.000 Zeilen', ['number:1250000=1.250.000']],
      ['Es gibt 1000 Dateien', ['number:1000=1000']],
      ['Es gibt 2,5 Punkte', ['number:2.5=2,5']],
      ['Version 0,5 ist da', ['number:0.5=0,5']],
      ['Es sind -5 Grad', ['number:-5=-5']],
      ['Es gibt 1,000 Dateien', ['number:1?=1,000']],
      ['Zwischen 10 und 20 Stück', ['number:10=10', 'number:20=20']],
      ['10-20 Stück', ['number:10=10', 'number:20=20']],
      ['10 bis 20 Stück', ['number:10=10', 'number:20=20']],
      ['Wir sehen fünf und einundzwanzig Fälle', ['number:5=fünf', 'number:21=einundzwanzig']],
      ['Genau neunundneunzig Fälle', ['number:99=neunundneunzig']],
      ['Es sind sechs oder sieben', ['number:6=sechs', 'number:7=sieben']],
      ['Im 3. Stock', ['number:3=3']],
      ['Er sitzt außer Acht und Eine Frage', []],
      ['Ein Mitarbeiter und eine Mitarbeiterin sowie einer von ihnen', []],
      ['Nimm dich in Acht', []],
      [`12${NNBSP}500 Stück`, [`number:12500=12${NNBSP}500`]],
      ['5 Mio. Nutzer', ['number:5000000=5 Mio.']],
    ],
  },
  {
    lang: 'de',
    region: 'CH',
    rows: [
      ['Es gibt 1\u2019000 Dateien', ['number:1000=1\u2019000']],
      ["Es gibt 1'250.50 Punkte", ['number:1250.5=1\'250.50']],
      ['Es gibt 2.5 Punkte', ['number:2.5=2.5']],
    ],
  },
  {
    lang: 'fr',
    rows: [
      ['Il y a 1 000 fichiers', ['number:1000=1 000']],
      [`Il y a 1${NBSP}000 fichiers`, [`number:1000=1${NBSP}000`]],
      [`Il y a 1${NNBSP}000 fichiers`, [`number:1000=1${NNBSP}000`]],
      [`Il y a 1${NNBSP}250${NNBSP}000,50 points`, [`number:1250000.5=1${NNBSP}250${NNBSP}000,50`]],
      ['Il y a 1000 fichiers', ['number:1000=1000']],
      ['Il y a 2,5 points', ['number:2.5=2,5']],
      ['Il y a 1,000 fichiers', ['number:1?=1,000']],
      ['Il y a 1.000 fichiers', ['number:1?=1.000']],
      ['Il fait -5 degrés', ['number:-5=-5']],
      ['De 10 à 20 pièces', ['number:10=10', 'number:20=20']],
      ['10-20 pièces', ['number:10=10', 'number:20=20']],
      ['Il y a quatre-vingt-dix-neuf cas', ['number:99=quatre-vingt-dix-neuf']],
      ['Il y a vingt et un cas et trente et un cas', ['number:21=vingt et un', 'number:31=trente et un']],
      ['Il y a soixante-quinze et quatre-vingts cas', ['number:75=soixante-quinze', 'number:80=quatre-vingts']],
      ['Il y a cent cas', ['number:100=cent']],
      ['Un responsable et une personne, un des cas', []],
      ['Un bâtiment neuf et le neuf', []],
      ['Cela fait six, sept, huit', ['number:6=six', 'number:7=sept', 'number:8=huit']],
      ['Le 3e étage', ['number:3=3e']],
      ['Le 1er étage', ['number:1=1er']],
      ['5 millions d\u2019utilisateurs', ['number:5000000=5 millions']],
    ],
  },
  {
    lang: 'es',
    rows: [
      ['Hay 1.000 archivos', ['number:1000=1.000']],
      [`Hay 1${NBSP}000 archivos`, [`number:1000=1${NBSP}000`]],
      ['Hay 1 000 archivos', ['number:1000=1 000']],
      ['Hay 1000 archivos', ['number:1000=1000']],
      ['Hay 12000 archivos', ['number:12000=12000']],
      ['Hay 1.000,50 puntos', ['number:1000.5=1.000,50']],
      ['Hay 2,5 puntos', ['number:2.5=2,5']],
      ['Hay 1,000 archivos', ['number:1?=1,000']],
      ['Hace -5 grados', ['number:-5=-5']],
      ['De 10 a 20 piezas', ['number:10=10', 'number:20=20']],
      ['10-20 piezas', ['number:10=10', 'number:20=20']],
      ['Hay treinta y cinco casos', ['number:35=treinta y cinco']],
      ['Hay veintiún casos y veintiuna salas', ['number:21=veintiún', 'number:21=veintiuna']],
      ['Hay noventa y nueve casos', ['number:99=noventa y nueve']],
      ['Hay cien casos', ['number:100=cien']],
      ['Un responsable, una persona, uno de ellos', []],
      ['Una vez aprobado, se envía', []],
      ['Hay once casos', ['number:11=once']],
      ['5 millones de usuarios', ['number:5000000=5 millones']],
    ],
  },
  {
    lang: 'es',
    region: 'MX',
    rows: [
      ['Hay 1,000 archivos', ['number:1000=1,000']],
      ['Hay 1,000.50 puntos', ['number:1000.5=1,000.50']],
      ['Hay 2.5 puntos', ['number:2.5=2.5']],
    ],
  },
  {
    lang: 'en',
    region: 'US',
    rows: [['We have 1,000 files', ['number:1000=1,000']]],
  },
];

for (const c of CASES) {
  test(`numbers ${c.lang}${c.region ? '-' + c.region : ''}`, () => {
    const bad: string[] = [];
    for (const [text, expected] of c.rows) {
      const got = ex(c.lang, text, c.region);
      if (JSON.stringify(got) !== JSON.stringify(expected)) {
        bad.push(`${JSON.stringify(text)}\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(got)}`);
      }
    }
    assert.deepEqual(bad, []);
  });
}

test('an ambiguous number lists both readings', () => {
  const [f] = facts('en', 'We have 1.000 files');
  assert.deepEqual(f?.ambiguous?.candidates.slice().sort(), ['1', '1000']);
  const [g] = facts('de', 'Es gibt 1,000 Dateien');
  assert.deepEqual(g?.ambiguous?.candidates.slice().sort(), ['1', '1000']);
});
