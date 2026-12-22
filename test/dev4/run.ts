import { checkPair } from '../../src/engine/check';
import { scorePair } from '../../bench/score';
import type { Finding } from '../../src/engine/types';
import { page } from '../dev/markup';
import { PAIRS } from './pairs';

/*
 * Runs the engine on the dev4 pairs with the bench scorer. Not the frozen benchmark.
 *   node --import ./test/register.mjs test/dev4/run.ts            scores
 *   node --import ./test/register.mjs test/dev4/run.ts --detail   plus one line per problem
 *   node --import ./test/register.mjs test/dev4/run.ts --report    markdown tables for REPORT.md
 */

const show = (f: Finding) => `${f.verdict} ${f.type}: ${f.source?.fact.quote ?? '-'} > ${f.target?.fact.quote ?? '-'}`;
const detail = process.argv.includes('--detail');
const report = process.argv.includes('--report');

interface Tally { labels: number; exact: number; wrong: number; missed: number; alarms: number; needless: number }
const blank = (): Tally => ({ labels: 0, exact: 0, wrong: 0, missed: 0, alarms: 0, needless: 0 });
const total = blank();
const byVerdict = new Map<string, Tally>();
const byType = new Map<string, Tally>();
const byLang = new Map<string, { pairs: number; clean: number; flagged: number; alarms: number; needless: number }>();
const get = <K>(m: Map<K, Tally>, k: K) => {
  let t = m.get(k);
  if (!t) m.set(k, (t = blank()));
  return t;
};
const alarmRows: string[] = [];
const needlessRows: string[] = [];
const missedRows: string[] = [];
const wrongRows: string[] = [];
const flaggedClean: string[] = [];
const underAgree: string[] = [];
let agrees = 0;
let cleanPairs = 0;
let cleanFlagged = 0;
let pairsWithAlarm = 0;

for (const pair of PAIRS) {
  const { result } = checkPair(page(pair.source), page(pair.target), { lang: 'en' }, { lang: pair.lang });
  const s = scorePair(pair, result.findings);
  agrees += result.counts.AGREES;
  const lang = byLang.get(pair.lang) ?? { pairs: 0, clean: 0, flagged: 0, alarms: 0, needless: 0 };
  byLang.set(pair.lang, lang);
  lang.pairs++;

  for (const l of pair.expected) {
    for (const t of [total, get(byVerdict, l.verdict), get(byType, l.type)]) t.labels++;
  }
  for (const l of s.exact) for (const t of [total, get(byVerdict, l.verdict), get(byType, l.type)]) t.exact++;
  for (const w of s.wrongVerdict) {
    for (const t of [total, get(byVerdict, w.label.verdict), get(byType, w.label.type)]) t.wrong++;
    wrongRows.push(`| ${pair.id} | ${w.label.type} | ${w.label.verdict} | ${w.got} | ${w.label.source ?? '-'} | ${w.label.target ?? '-'} |`);
  }
  for (const l of s.missed) {
    for (const t of [total, get(byVerdict, l.verdict), get(byType, l.type)]) t.missed++;
    missedRows.push(`| ${pair.id} | ${l.type} | ${l.verdict} | ${l.source ?? '-'} | ${l.target ?? '-'} |`);
  }
  for (const f of s.falseAlarms) {
    for (const t of [total, get(byVerdict, f.verdict), get(byType, f.type)]) t.alarms++;
    alarmRows.push(`| ${pair.id} | ${f.type} | ${f.verdict} | ${f.source?.fact.quote ?? '-'} | ${f.target?.fact.quote ?? '-'} | ${f.reason ?? ''} |`);
  }
  for (const f of s.needlessCannotTell) {
    for (const t of [total, get(byType, f.type)]) t.needless++;
    needlessRows.push(`| ${pair.id} | ${f.type} | ${f.source?.fact.quote ?? '-'} | ${f.target?.fact.quote ?? '-'} | ${f.reason ?? ''} |`);
  }
  lang.alarms += s.falseAlarms.length;
  lang.needless += s.needlessCannotTell.length;
  if (s.falseAlarms.length > 0) pairsWithAlarm++;

  const flagged = result.findings.some((f) => f.verdict !== 'AGREES');
  if (pair.expected.length === 0) {
    cleanPairs++;
    lang.clean++;
    if (flagged) {
      cleanFlagged++;
      lang.flagged++;
      flaggedClean.push(pair.id);
    }
  }
  if (pair.expectedAgrees !== undefined && result.counts.AGREES < pair.expectedAgrees) {
    underAgree.push(`${pair.id}: ${result.counts.AGREES} AGREES, hand count ${pair.expectedAgrees}`);
  }
  if (detail) {
    for (const l of s.missed) console.log(`${pair.id} MISSED ${l.verdict} ${l.type}: ${l.source ?? '-'} > ${l.target ?? '-'}`);
    for (const w of s.wrongVerdict) console.log(`${pair.id} WANTED ${w.label.verdict}, GOT ${w.got}: ${w.label.source ?? '-'} > ${w.label.target ?? '-'}`);
    for (const f of s.falseAlarms) console.log(`${pair.id} FALSE ALARM ${show(f)}`);
    for (const f of s.needlessCannotTell) console.log(`${pair.id} NEEDLESS ${show(f)} (${f.reason ?? ''})`);
  }
}

const row = (name: string, t: Tally) =>
  `| ${name} | ${t.labels} | ${t.exact} | ${t.wrong} | ${t.missed} | ${t.alarms} | ${t.needless} |`;
const head = '| | labelled | correct | other verdict | missed | false alarms | needless CANNOT TELL |\n|---|---|---|---|---|---|---|';
const sorted = <K extends string>(m: Map<K, Tally>) => [...m.entries()].sort(([a], [b]) => a.localeCompare(b));

if (report) {
  console.log(`Pairs: ${PAIRS.length}. Clean (no label): ${cleanPairs}, flagged: ${cleanFlagged}. Pairs with a false alarm: ${pairsWithAlarm}.\n`);
  console.log('### By labelled verdict\n');
  console.log(head);
  for (const [k, t] of sorted(byVerdict)) console.log(row(k, t));
  console.log(row('all', total));
  console.log('\n### By fact type\n');
  console.log(head);
  for (const [k, t] of sorted(byType)) console.log(row(k, t));
  console.log('\n### By language\n');
  console.log('| language | pairs | unlabelled pairs | unlabelled flagged | false alarms | needless CANNOT TELL |\n|---|---|---|---|---|---|');
  for (const [k, v] of [...byLang.entries()].sort()) console.log(`| ${k} | ${v.pairs} | ${v.clean} | ${v.flagged} | ${v.alarms} | ${v.needless} |`);
  console.log(`\nUnlabelled pairs flagged: ${flaggedClean.join(', ') || 'none'}`);
  console.log('\n### False alarms\n');
  console.log('| pair | type | verdict | source quote | target quote | engine reason |\n|---|---|---|---|---|---|');
  for (const r of alarmRows) console.log(r);
  console.log('\n### Needless CANNOT TELL\n');
  console.log('| pair | type | source quote | target quote | engine reason |\n|---|---|---|---|---|');
  for (const r of needlessRows) console.log(r);
  console.log('\n### Labelled but missed\n');
  console.log('| pair | type | verdict | source | target |\n|---|---|---|---|---|');
  for (const r of missedRows) console.log(r);
  console.log('\n### Flagged with another verdict than labelled\n');
  console.log('| pair | type | labelled | got | source | target |\n|---|---|---|---|---|---|');
  for (const r of wrongRows) console.log(r);
  console.log('\n### AGREES below the hand count (possible under-extraction)\n');
  for (const r of underAgree) console.log(`- ${r}`);
} else {
  console.log(`Pairs: ${PAIRS.length} (${PAIRS.length - cleanPairs} with a labelled problem, ${cleanPairs} without)`);
  console.log(`Labelled problems: ${total.labels}`);
  console.log(`  right verdict: ${total.exact}`);
  console.log(`  flagged, other verdict: ${total.wrong}`);
  console.log(`  missed: ${total.missed}`);
  console.log(`False alarms: ${total.alarms} (in ${pairsWithAlarm} pairs)`);
  console.log(`Needless CANNOT TELL: ${total.needless}`);
  console.log(`AGREES: ${agrees}`);
  console.log(`Unlabelled pairs flagged: ${cleanFlagged}/${cleanPairs}`);
  console.log(`AGREES below hand count: ${underAgree.length} pairs`);
}
