import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { checkPair } from '../src/engine/check';
import { page } from '../test/dev/markup';
import { PAIRS } from './index';
import { digitBaselineFlags, scorePair } from './score';
import type { Finding } from '../src/engine/types';

for (const line of readFileSync(new URL('FROZEN.txt', import.meta.url), 'utf8').split('\n')) {
  const m = /^([0-9a-f]{64})\s+bench\/(\S+)/.exec(line);
  if (!m) continue;
  const hash = createHash('sha256').update(readFileSync(new URL(m[2]!, import.meta.url))).digest('hex');
  if (hash !== m[1]) throw new Error(`${m[2]} changed after it was frozen`);
}

const show = (f: Finding) => `${f.verdict} ${f.type}: ${f.source?.fact.quote ?? '-'} > ${f.target?.fact.quote ?? '-'}`;
const detail = process.argv.includes('--detail');
let labels = 0, exact = 0, wrong = 0, missed = 0, alarms = 0, needless = 0, agrees = 0;
let errorPages = 0, cleanPages = 0;
const flagged = { unison: { error: 0, clean: 0 }, digits: { error: 0, clean: 0 } };

for (const pair of PAIRS) {
  const { result } = checkPair(page(pair.source), page(pair.target), { lang: 'en' }, { lang: pair.lang });
  const s = scorePair(pair, result.findings);
  labels += pair.expected.length;
  exact += s.exact.length;
  wrong += s.wrongVerdict.length;
  missed += s.missed.length;
  alarms += s.falseAlarms.length;
  needless += s.needlessCannotTell.length;
  agrees += result.counts.AGREES;
  const kind = pair.expected.length > 0 ? 'error' : 'clean';
  if (kind === 'error') errorPages++;
  else cleanPages++;
  if (result.findings.some((f) => f.verdict !== 'AGREES')) flagged.unison[kind]++;
  if (digitBaselineFlags(pair.source, pair.target)) flagged.digits[kind]++;
  if (detail) {
    for (const l of s.missed) console.log(`${pair.id} MISSED ${l.verdict} ${l.type}: ${l.source ?? '-'} > ${l.target ?? '-'}`);
    for (const w of s.wrongVerdict) console.log(`${pair.id} WANTED ${w.label.verdict}, GOT ${w.got}: ${w.label.source ?? '-'} > ${w.label.target ?? '-'}`);
    for (const f of s.falseAlarms) console.log(`${pair.id} FALSE ALARM ${show(f)}`);
    for (const f of s.needlessCannotTell) console.log(`${pair.id} NEEDLESS ${show(f)} (${f.reason ?? ''})`);
  }
}

console.log(`Pairs: ${PAIRS.length} (${errorPages} with a labelled problem, ${cleanPages} without)`);
console.log(`Labelled problems: ${labels}`);
console.log(`  right verdict: ${exact}`);
console.log(`  flagged, other verdict: ${wrong}`);
console.log(`  missed: ${missed}`);
console.log(`False alarms: ${alarms}`);
console.log(`Needless CANNOT TELL: ${needless}`);
console.log(`AGREES: ${agrees}`);
for (const [name, f] of Object.entries(flagged)) {
  console.log(`${name}: flags ${f.error}/${errorPages} pages with a problem, ${f.clean}/${cleanPages} without`);
}
