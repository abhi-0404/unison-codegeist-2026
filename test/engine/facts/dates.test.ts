import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Lang } from '../../../src/engine/types';
import { ex, facts, type Row } from './helpers';

interface Case {
  lang: Lang;
  region?: string;
  rows: Row[];
}

const CASES: Case[] = [
  {
    lang: 'en',
    rows: [
      ['on 3 April 2026', ['date:2026-04-03=3 April 2026']],
      ['on April 3, 2026', ['date:2026-04-03=April 3, 2026']],
      ['on April 3rd, 2026', ['date:2026-04-03=April 3rd, 2026']],
      ['on the 3rd of April 2026', ['date:2026-04-03=3rd of April 2026']],
      ['on 3 Apr 2026', ['date:2026-04-03=3 Apr 2026']],
      ['on Sept. 3, 2026', ['date:2026-09-03=Sept. 3, 2026']],
      ['on 2026-04-03', ['date:2026-04-03=2026-04-03']],
      ['on 3 April', ['date:--04-03=3 April']],
      ['in April 2026', ['date:2026-04=April 2026']],
      ['on 29 February 2028', ['date:2028-02-29=29 February 2028']],
      ['on 29 February 2027', ['number:29=29', 'number:2027=2027']],
      ['on 31 April 2026', ['number:31=31', 'number:2026=2026']],
      ['you may go in march', []],
      ['The March meeting', []],
      ['in May 2026', ['date:2026-05=May 2026']],
      ['on 13/04/2026', ['date:2026-04-13=13/04/2026']],
      ['on 04/13/2026', ['date:2026-04-13=04/13/2026']],
      ['on 03/04/2026', ['date:2026-03-04?=03/04/2026']],
      ['on 5/5/2026', ['date:2026-05-05=5/5/2026']],
    ],
  },
  {
    lang: 'en',
    region: 'GB',
    rows: [['on 03/04/2026', ['date:2026-04-03=03/04/2026']]],
  },
  {
    lang: 'en',
    region: 'US',
    rows: [['on 03/04/2026', ['date:2026-03-04=03/04/2026']]],
  },
  {
    lang: 'de',
    rows: [
      ['am 3. April 2026', ['date:2026-04-03=3. April 2026']],
      ['am 03.04.2026', ['date:2026-04-03=03.04.2026']],
      ['am 3.4.2026', ['date:2026-04-03=3.4.2026']],
      ['am 3. Apr. 2026', ['date:2026-04-03=3. Apr. 2026']],
      ['am 1. Januar 2026', ['date:2026-01-01=1. Januar 2026']],
      ['im März 2026', ['date:2026-03=März 2026']],
      ['am 2026-04-03', ['date:2026-04-03=2026-04-03']],
      ['am 3. April', ['date:--04-03=3. April']],
      ['am 29. Februar 2027', ['number:29=29', 'number:2027=2027']],
      ['am 12.13.2026', []],
      ['am 3. Mai 2026', ['date:2026-05-03=3. Mai 2026']],
    ],
  },
  {
    lang: 'fr',
    rows: [
      ['le 3 avril 2026', ['date:2026-04-03=3 avril 2026']],
      ['le 1er avril 2026', ['date:2026-04-01=1er avril 2026']],
      ['le 3 avr. 2026', ['date:2026-04-03=3 avr. 2026']],
      ['le 03/04/2026', ['date:2026-04-03=03/04/2026']],
      ['le 3/4/2026', ['date:2026-04-03=3/4/2026']],
      ['le 3 décembre 2026', ['date:2026-12-03=3 décembre 2026']],
      ['le 3 decembre 2026', ['date:2026-12-03=3 decembre 2026']],
      ['en août 2026', ['date:2026-08=août 2026']],
      ['le 3 avril', ['date:--04-03=3 avril']],
      ['le 31 mars 2027', ['date:2027-03-31=31 mars 2027']],
      ['le 31 avril 2026', ['number:31=31', 'number:2026=2026']],
      ['le 2026-04-03', ['date:2026-04-03=2026-04-03']],
    ],
  },
  {
    lang: 'es',
    rows: [
      ['el 3 de abril de 2026', ['date:2026-04-03=3 de abril de 2026']],
      ['el 3 de abril del 2026', ['date:2026-04-03=3 de abril del 2026']],
      ['el 3 abr 2026', ['date:2026-04-03=3 abr 2026']],
      ['el 03/04/2026', ['date:2026-04-03=03/04/2026']],
      ['el 3-4-2026', ['date:2026-04-03=3-4-2026']],
      ['el 1 de enero de 2026', ['date:2026-01-01=1 de enero de 2026']],
      ['en abril de 2026', ['date:2026-04=abril de 2026']],
      ['el 3 de abril', ['date:--04-03=3 de abril']],
      ['el 30 de febrero de 2026', ['number:30=30', 'number:2026=2026']],
      ['el 29 de febrero de 2028', ['date:2028-02-29=29 de febrero de 2028']],
    ],
  },
  {
    lang: 'es',
    region: 'US',
    rows: [['el 03/04/2026', ['date:2026-03-04=03/04/2026']]],
  },
];

for (const c of CASES) {
  test(`dates ${c.lang}${c.region ? '-' + c.region : ''}`, () => {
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

test('an ambiguous date lists both readings', () => {
  const [f] = facts('en', 'on 03/04/2026');
  assert.deepEqual(f?.ambiguous?.candidates.slice().sort(), ['2026-03-04', '2026-04-03']);
});

test('only one valid reading means no ambiguity', () => {
  assert.equal(facts('en', 'on 25/12/2026')[0]?.ambiguous, undefined);
  assert.equal(facts('en', 'on 12/25/2026')[0]?.value, '2026-12-25');
});
