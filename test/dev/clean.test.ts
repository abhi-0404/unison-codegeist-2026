import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPair } from '../../src/engine/check';
import type { Finding } from '../../src/engine/types';
import { DEV_PAIRS } from './clean';
import { page } from './markup';

function problems(findings: Finding[]): string[] {
  return findings
    .filter((f) => f.verdict !== 'AGREES')
    .map((f) => `${f.verdict} ${f.source?.fact.quote ?? '-'} > ${f.target?.fact.quote ?? '-'}`);
}

test('the dev set is big enough and ids are unique', () => {
  assert.ok(DEV_PAIRS.length >= 30);
  assert.equal(new Set(DEV_PAIRS.map((p) => p.id)).size, DEV_PAIRS.length);
  assert.ok(DEV_PAIRS.filter((p) => p.expect.length === 0).length >= 25, 'most pairs are clean');
});

for (const p of DEV_PAIRS) {
  test(`dev pair ${p.id}`, p.todo === undefined ? {} : { todo: p.todo }, () => {
    const { result } = checkPair(
      page(p.en),
      page(p.tgt),
      { lang: 'en', ...(p.sourceRegion ? { region: p.sourceRegion } : {}) },
      { lang: p.lang, ...(p.region ? { region: p.region } : {}) },
    );
    assert.deepEqual(problems(result.findings), p.expect);
    assert.ok(result.counts.AGREES >= p.agrees, `expected at least ${p.agrees} AGREES, got ${result.counts.AGREES}`);
  });
}
