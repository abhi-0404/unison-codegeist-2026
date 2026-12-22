import assert from 'node:assert/strict';
import { test } from 'node:test';
import { causeOf, checkPair, fixFor } from '../../src/engine/check';
import { applyFix } from '../../src/engine/fix';
import type { Finding, Lang, PageHistory } from '../../src/engine/types';
import { DE, EN, ES, FR } from './handbook';
import { page } from './markup';

const PAGES: Record<Lang, string> = { en: EN, de: DE, fr: FR, es: ES };

function swap(text: string, from: string, to: string): string {
  assert.equal(text.split(from).length, 2, `"${from}" must occur once`);
  return text.replace(from, to);
}

function run(source: string, target: string, lang: Lang) {
  return checkPair(page(source), page(target), { lang: 'en' }, { lang });
}

/** Findings that are not AGREES, as 'VERDICT source > target'. */
function problems(findings: Finding[]): string[] {
  return findings
    .filter((f) => f.verdict !== 'AGREES')
    .map((f) => `${f.verdict} ${f.source?.fact.quote ?? '-'} > ${f.target?.fact.quote ?? '-'}`);
}

for (const lang of ['de', 'fr', 'es'] as const) {
  test(`clean handbook, en and ${lang}`, () => {
    const { result } = run(EN, PAGES[lang], lang);
    assert.deepEqual(problems(result.findings), []);
    // HR-204, 2 dates, 5 day counts, 1 week count, 2 prices, 1 percentage, 2 times, 1 email, 1 link.
    assert.equal(result.counts.AGREES, 16);
  });
}

const PLANTED: { name: string; lang: Lang; from: string; to: string; expected: string[] }[] = [
  { name: 'appeal deadline', lang: 'de', from: '30 Tage', to: '14 Tage', expected: ['DIFFERS 30 days > 14 Tage'] },
  { name: 'number word', lang: 'de', from: 'fünf Tage', to: 'acht Tage', expected: ['DIFFERS five days > acht Tage'] },
  { name: 'expiry date', lang: 'fr', from: '31 mars 2027', to: '31 mai 2027', expected: ['DIFFERS 31 March 2027 > 31 mai 2027'] },
  { name: 'table price', lang: 'es', from: '1.250,50 €', to: '1.350,50 €', expected: ['DIFFERS €1,250.50 > 1.350,50 €'] },
  { name: 'percentage', lang: 'fr', from: '2,5 %', to: '25 %', expected: ['DIFFERS 2.5% > 25 %'] },
  { name: 'closing time', lang: 'de', from: '17:30 Uhr', to: '16:30 Uhr', expected: ['DIFFERS 5:30 pm > 16:30 Uhr'] },
  { name: 'code', lang: 'es', from: 'HR-204', to: 'HR-240', expected: ['DIFFERS HR-204 > HR-240'] },
  { name: 'dropped limit', lang: 'fr', from: 'de plus de 10 jours ', to: 'longues ', expected: ['MISSING 10 days > -'] },
  { name: 'weeks as days', lang: 'de', from: 'zwei Wochen', to: '14 Tage', expected: [] },
  { name: 'month against days', lang: 'de', from: '30 Tage', to: 'einen Monat', expected: ['CANNOT TELL 30 days > einen Monat'] },
  { name: 'working days against days', lang: 'es', from: '3 días laborables', to: '3 días', expected: ['CANNOT TELL 3 working days > 3 días'] },
  { name: 'source number format kept', lang: 'de', from: '1.250,50 €', to: '1,250 €', expected: ['CANNOT TELL €1,250.50 > 1,250 €'] },
];

for (const c of PLANTED) {
  test(`${c.lang}: ${c.name}`, () => {
    const { result } = run(EN, swap(PAGES[c.lang], c.from, c.to), c.lang);
    assert.deepEqual(problems(result.findings), c.expected);
  });
}

test('a fix makes the pair agree, in the number format of the translation', () => {
  const cases: [Lang, string, string][] = [
    ['de', '30 Tage', '14 Tage'],
    ['es', '1.250,50 €', '1.350,50 €'],
    ['fr', '31 mars 2027', '31 mai 2027'],
  ];
  for (const [lang, good, bad] of cases) {
    const wrong = page(swap(PAGES[lang], good, bad));
    const pair = checkPair(page(EN), wrong, { lang: 'en' }, { lang });
    const finding = pair.result.findings.find((f) => f.verdict === 'DIFFERS');
    assert.ok(finding);
    const fix = fixFor(finding, pair.target, { lang });
    assert.ok(fix, `no fix for ${bad}`);
    assert.deepEqual(applyFix(wrong, fix), page(PAGES[lang]));
  }
});

test('the cause names the English edit that was not carried over', async () => {
  const old = swap(swap(EN, '30 days', '14 days'), '25 days', '24 days');
  const history = (lang: Lang, versions: [string, string][]): PageHistory => ({
    locale: { lang },
    versions: versions.map(([createdAt], i) => ({ number: i + 1, createdAt })),
    load: async (n) => page(versions[n - 1]![1]),
  });
  const german = swap(DE, '30 Tage', '14 Tage');
  const source = history('en', [
    ['2026-01-01T09:00:00Z', old],
    ['2026-03-01T09:00:00Z', swap(old, '24 days', '25 days')],
    ['2026-05-01T09:00:00Z', EN],
  ]);
  const target = history('de', [
    ['2026-01-02T09:00:00Z', swap(german, '25 Tage', '24 Tage')],
    ['2026-03-02T09:00:00Z', german],
  ]);
  const finding = run(EN, german, 'de').result.findings.find((f) => f.verdict === 'DIFFERS');
  assert.ok(finding);
  assert.deepEqual(await causeOf(finding, source, target), {
    kind: 'found',
    side: 'source',
    version: 3,
    createdAt: '2026-05-01T09:00:00Z',
    before: '14 days',
    after: '30 days',
  });
});
