import { test } from 'node:test';
import assert from 'node:assert/strict';
import { align } from '../../src/engine/align';
import { compare } from '../../src/engine/compare';
import { findCause } from '../../src/engine/cause';
import type { CheckFn, CheckOutput, PrepareFn, PreparedPage } from '../../src/engine/cause';
import { flatten } from '../../src/engine/flatten';
import type { AdfNode, Cause, Finding, PageHistory, PageLocale } from '../../src/engine/types';
import { doc, h, miniFacts, p, row, table } from './helpers';

const check = (sa: AdfNode, ta: AdfNode): CheckOutput => {
  const source = flatten(sa);
  const target = flatten(ta);
  const sourceFacts = miniFacts(source);
  const targetFacts = miniFacts(target);
  const pairs = align(source, target, sourceFacts, targetFacts);
  return { source, target, sourceFacts, targetFacts, findings: compare(pairs, source, target, sourceFacts, targetFacts) };
};

const day = (n: number): string => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString();

const page = (body: string, footer = 'Footer note.'): AdfNode => doc(h(1, 'Policy'), p(body), p(footer));

interface Spec {
  time: number;
  adf: AdfNode;
}

interface Hist extends PageHistory {
  loads: number[];
}

function history(locale: PageLocale, specs: Spec[], failOn?: number): Hist {
  const versions = specs.map((s, i) => ({ number: i + 1, createdAt: day(s.time) }));
  const loads: number[] = [];
  return {
    locale,
    versions: versions.slice().reverse(),
    loads,
    load: async (n: number) => {
      loads.push(n);
      if (n === failOn) throw new Error('boom');
      return specs[n - 1]!.adf;
    },
  };
}

const en = (specs: Spec[], failOn?: number): Hist => history({ lang: 'en' }, specs, failOn);
const de = (specs: Spec[], failOn?: number): Hist => history({ lang: 'de' }, specs, failOn);

const S = (time: number, days: number | string, footer?: string): Spec => ({
  time,
  adf: page(`Refunds within ${days} days.`, footer),
});
const T = (time: number, days: number | string, footer?: string): Spec => ({
  time,
  adf: page(`Rueckerstattung innerhalb ${days} Tage.`, footer),
});

async function current(s: Hist, t: Hist, verdict: Finding['verdict']): Promise<Finding> {
  const latest = (h2: Hist): number => Math.max(...h2.versions.map((v) => v.number));
  const r = check(await s.load(latest(s)), await t.load(latest(t)));
  s.loads.length = 0;
  t.loads.length = 0;
  const f = r.findings.find((x) => x.verdict === verdict);
  assert.ok(f, `no ${verdict} finding at the current state`);
  return f;
}

async function cause(s: Hist, t: Hist, verdict: Finding['verdict'], maxStates?: number, chk: CheckFn = check): Promise<Cause> {
  const finding = await current(s, t, verdict);
  return await findCause({ source: s, target: t, finding, check: chk, ...(maxStates !== undefined ? { maxStates } : {}) });
}

test('source 14 -> 20 -> 30 with target 14: the cause is the 14 -> 20 edit', async () => {
  const s = en([S(1, 14), S(3, 20), S(5, 30)]);
  const t = de([T(2, 14)]);
  const c = await cause(s, t, 'DIFFERS');
  assert.deepEqual(c, { kind: 'found', side: 'source', version: 2, createdAt: day(3), before: '14 days', after: '20 days' });
});

test('differ, then agree, then differ: the latest onset', async () => {
  const s = en([S(1, 14), S(3, 20), S(5, 14), S(7, 30)]);
  const t = de([T(2, 14)]);
  const c = await cause(s, t, 'DIFFERS');
  assert.deepEqual(c, { kind: 'found', side: 'source', version: 4, createdAt: day(7), before: '14 days', after: '30 days' });
});

test('a later edit on the translation can be the cause', async () => {
  const s = en([S(1, 14)]);
  const t = de([T(2, 14), T(4, 30)]);
  const c = await cause(s, t, 'DIFFERS');
  assert.deepEqual(c, { kind: 'found', side: 'target', version: 2, createdAt: day(4), before: '14 Tage', after: '30 Tage' });
});

test('unrelated edits elsewhere on the pages do not hide the cause', async () => {
  const s = en([S(1, 14, 'Footer a.'), S(3, 14, 'Footer b.'), S(5, 20, 'Footer b.'), S(7, 20, 'Footer c.')]);
  const t = de([T(2, 14, 'Fusszeile a.'), T(6, 14, 'Fusszeile b.')]);
  const c = await cause(s, t, 'DIFFERS');
  assert.equal(c.kind, 'found');
  if (c.kind === 'found') {
    assert.equal(c.side, 'source');
    assert.equal(c.version, 3);
    assert.equal(c.before, '14 days');
    assert.equal(c.after, '20 days');
  }
});

test('disagreement from the first shared state is "always"', async () => {
  const s = en([S(1, 30)]);
  const t = de([T(2, 14)]);
  assert.deepEqual(await cause(s, t, 'DIFFERS'), { kind: 'always' });
  const s2 = en([S(1, 30), S(5, 31)]);
  assert.deepEqual(await cause(s2, de([T(2, 14)]), 'DIFFERS'), { kind: 'always' });
});

test('MISSING: the translation edit that removed the fact', async () => {
  const s = en([S(1, 30)]);
  const t = de([T(2, 30), { time: 4, adf: page('Rueckerstattung bald moeglich.') }]);
  const c = await cause(s, t, 'MISSING');
  assert.deepEqual(c, { kind: 'found', side: 'target', version: 2, createdAt: day(4), before: '30 Tage' });
});

test('EXTRA: the translation edit that added the fact has no "before"', async () => {
  const s = en([{ time: 1, adf: page('Refunds possible soon.') }]);
  const t = de([{ time: 2, adf: page('Rueckerstattung bald moeglich.') }, T(5, 30)]);
  const c = await cause(s, t, 'EXTRA');
  assert.deepEqual(c, { kind: 'found', side: 'target', version: 2, createdAt: day(5), after: '30 Tage' });
});

test('EXTRA removed on the source side: the source edit that dropped the fact', async () => {
  const s = en([S(1, 30), { time: 4, adf: page('Refunds possible soon.') }]);
  const t = de([T(2, 30)]);
  const c = await cause(s, t, 'EXTRA');
  assert.deepEqual(c, { kind: 'found', side: 'source', version: 2, createdAt: day(4), before: '30 days' });
});

test('versions are loaded at most once and only when needed', async () => {
  const s = en([S(0, 14), S(1, 14), S(3, 20), S(4, 21), S(5, 22)]);
  const t = de([T(2, 14)]);
  const c = await cause(s, t, 'DIFFERS');
  assert.equal(c.kind, 'found');
  const all = [...s.loads.map((n) => `s${n}`), ...t.loads.map((n) => `t${n}`)];
  assert.equal(new Set(all).size, all.length, `duplicate loads: ${all}`);
  // Source version 1 lies before the shared start and the walk stops at the 14 -> 20 edit.
  assert.ok(!s.loads.includes(1));
  assert.deepEqual([...s.loads].sort(), [2, 3, 4, 5]);
});

test('the state cap gives unknown with capped set, a larger cap finds the cause', async () => {
  const s = en([S(1, 14), S(3, 15), S(4, 16), S(5, 17), S(6, 18)]);
  const t = de([T(2, 14)]);
  const capped = await cause(s, t, 'DIFFERS', 3);
  assert.equal(capped.kind, 'unknown');
  if (capped.kind === 'unknown') {
    assert.equal(capped.capped, true);
    assert.match(capped.reason, /limit/);
  }
  const ok = await cause(s, t, 'DIFFERS', 6);
  assert.equal(ok.kind, 'found');
  const exact = await cause(en([S(1, 14), S(3, 15)]), de([T(2, 14)]), 'DIFFERS', 2);
  assert.equal(exact.kind, 'found');
  const always = await cause(en([S(1, 30)]), de([T(2, 14)]), 'DIFFERS', 1);
  assert.deepEqual(always, { kind: 'always' });
});

test('the default cap is 50 states', async () => {
  const specs: Spec[] = [S(1, 14)];
  for (let i = 0; i < 59; i++) specs.push(S(3 + i, 15 + i));
  const c = await cause(en(specs), de([T(2, 14)]), 'DIFFERS');
  assert.equal(c.kind, 'unknown');
  if (c.kind === 'unknown') assert.equal(c.capped, true);
});

test('a state that is CANNOT TELL gives unknown, not a guess', async () => {
  const s = en([S(1, 14), S(3, 20), S(5, 30)]);
  const t = de([T(2, 14)]);
  const finding = await current(s, t, 'DIFFERS');
  const chk = (sa: AdfNode, ta: AdfNode): CheckOutput => {
    const r = check(sa, ta);
    if (JSON.stringify(sa).includes('within 20 days')) {
      r.findings = r.findings.map((f) => ({ ...f, verdict: 'CANNOT TELL' as const, reason: 'weak' }));
    }
    return r;
  };
  const c = await findCause({ source: s, target: t, finding, check: chk });
  assert.equal(c.kind, 'unknown');
  if (c.kind === 'unknown') {
    assert.equal(c.capped, false);
    assert.match(c.reason, /CANNOT TELL/);
  }
});

test('a version that fails to load gives unknown instead of throwing', async () => {
  const s = en([S(1, 14), S(3, 20), S(5, 30)], 2);
  const t = de([T(2, 14)]);
  const finding = await current(en([S(1, 14), S(3, 20), S(5, 30)]), t, 'DIFFERS');
  const c = await findCause({ source: s, target: t, finding, check });
  assert.equal(c.kind, 'unknown');
  if (c.kind === 'unknown') assert.match(c.reason, /could not be loaded/);
});

test('a check that throws gives unknown', async () => {
  const s = en([S(1, 14), S(3, 30)]);
  const t = de([T(2, 14)]);
  const finding = await current(s, t, 'DIFFERS');
  const c = await findCause({
    source: s,
    target: t,
    finding,
    check: () => {
      throw new Error('extractor failed');
    },
  });
  assert.equal(c.kind, 'unknown');
});

test('losing track of the fact gives unknown', async () => {
  // Version 1 reads very differently and the fact sits in another block: it cannot be followed.
  const s = en([
    { time: 1, adf: doc(h(1, 'Policy'), p('Other 9 EUR.'), p('Completely new wording of the refund rule, within 14 days.')) },
    { time: 3, adf: doc(h(1, 'Policy'), p('Refunds within 30 days.'), p('Other 9 EUR.')) },
  ]);
  const t = de([{ time: 2, adf: doc(h(1, 'Policy'), p('Rueckerstattung innerhalb 14 Tage.'), p('Anderes 9 EUR.')) }]);
  const c = await cause(s, t, 'DIFFERS');
  assert.equal(c.kind, 'unknown');
  if (c.kind === 'unknown') assert.equal(c.capped, false);
});

test('finding that is not a disagreement or does not match the page gives unknown', async () => {
  const s = en([S(1, 14), S(3, 30)]);
  const t = de([T(2, 14)]);
  const agrees: Finding = { verdict: 'AGREES', type: 'number' };
  assert.equal((await findCause({ source: s, target: t, finding: agrees, check })).kind, 'unknown');
  const ct: Finding = { verdict: 'CANNOT TELL', type: 'number', reason: 'x' };
  assert.equal((await findCause({ source: s, target: t, finding: ct, check })).kind, 'unknown');
  const real = await current(s, t, 'DIFFERS');
  const stale: Finding = { ...real, source: { ...real.source!, fact: { ...real.source!.fact, value: '99' } } };
  const c = await findCause({ source: s, target: t, finding: stale, check });
  assert.equal(c.kind, 'unknown');
});

test('empty histories give unknown', async () => {
  const s = en([S(1, 14)]);
  const t: PageHistory = { locale: { lang: 'de' }, versions: [], load: async () => doc() };
  const c = await findCause({ source: s, target: t, finding: { verdict: 'DIFFERS', type: 'number' }, check });
  assert.equal(c.kind, 'unknown');
});

test('versions given in any order and with identical timestamps still resolve', async () => {
  const s = en([S(1, 14), S(3, 20)]);
  const t = de([T(2, 14)]);
  s.versions.sort((a, b) => a.number - b.number);
  const c = await cause(s, t, 'DIFFERS');
  assert.equal(c.kind, 'found');
  const s2 = en([S(1, 14), S(3, 20)]);
  const t2 = de([T(1, 14)]);
  const c2 = await cause(s2, t2, 'DIFFERS');
  assert.equal(c2.kind, 'found');
});

// ---------- review fixes ----------

const E = (x: AdfNode): AdfNode => doc(h(1, 'Policy'), x, h(1, 'Contact'), p('Please write.'));
const D = (x: AdfNode): AdfNode => doc(h(1, 'Policy'), x, h(1, 'Kontakt'), p('Bitte schreiben.'));
const rowOf = (a: string, b: string): AdfNode => table(row([a, b]));

async function causeOfLatest(s: Hist, t: Hist, pick: (f: Finding) => boolean): Promise<Cause> {
  const latest = (h2: Hist): number => Math.max(...h2.versions.map((v) => v.number));
  const r = check(await s.load(latest(s)), await t.load(latest(t)));
  const finding = r.findings.find(pick);
  assert.ok(finding, 'finding to trace');
  return await findCause({ source: s, target: t, finding, check });
}

test('item 4: an edit that rewrote the block (paragraph to table row) is not named as "added"', async () => {
  const s = en([
    { time: 1, adf: E(p('Refunds within 14 days.')) },
    { time: 3, adf: E(p('Refunds within 20 days.')) },
    { time: 5, adf: E(rowOf('Refunds', '30 days')) },
  ]);
  const t = de([
    { time: 2, adf: D(p('Erstattung innerhalb 14 Tage.')) },
    { time: 4, adf: D(rowOf('Erstattung', '14 Tage')) },
  ]);
  const c = await causeOfLatest(s, t, (f) => f.verdict === 'DIFFERS');
  assert.equal(c.kind, 'unknown');
});

test('item 4: a fact moved to a neighbouring block is not named as "added"', async () => {
  const s = en([
    { time: 1, adf: doc(h(1, 'P'), p('Refunds are paid within 14 days.'), p('The invoice must be enclosed with the parcel.')) },
    { time: 3, adf: doc(h(1, 'P'), p('Refunds are paid within 20 days.'), p('The invoice must be enclosed with the parcel.')) },
    { time: 5, adf: doc(h(1, 'P'), p('Refunds are paid on time.'), p('The invoice must be enclosed and refunds take 30 days.')) },
  ]);
  const t = de([{ time: 2, adf: doc(h(1, 'P'), p('Erstattungen innerhalb 14 Tage.'), p('Die Rechnung muss dem Paket beiliegen.')) }]);
  const c = await causeOfLatest(s, t, (f) => f.verdict === 'DIFFERS' || f.verdict === 'MISSING');
  assert.equal(c.kind, 'unknown');
});

test('item 4: a really added fact of the type is still named as the cause', async () => {
  const s = en([{ time: 1, adf: page('Refunds possible soon.') }, { time: 4, adf: page('Refunds within 30 days.') }]);
  const t = de([{ time: 2, adf: page('Rueckerstattung innerhalb 14 Tage.') }]);
  const c = await causeOfLatest(s, t, (f) => f.verdict === 'DIFFERS');
  assert.deepEqual(c, { kind: 'found', side: 'source', version: 2, createdAt: day(4), after: '30 days' });
});

test('item 10: a finding that no longer holds in the current state gives unknown', async () => {
  const s = en([{ time: 1, adf: E(p('Refunds within 14 days.')) }, { time: 3, adf: E(p('Refunds within 20 days.')) }]);
  const t1 = { time: 2, adf: D(p('Erstattung innerhalb 14 Tage.')) };
  const t2 = { time: 6, adf: D(p('Erstattung innerhalb 20 Tage.')) };
  const stale = check(E(p('Refunds within 20 days.')), D(p('Erstattung bald.'))).findings[0]!;
  assert.equal(stale.verdict, 'MISSING');
  const c = await findCause({ source: s, target: de([t1, t2]), finding: stale, check });
  assert.deepEqual(c, { kind: 'unknown', reason: 'The pages changed. Run the check again.', capped: false });
  // The same finding against the state it came from is still traced.
  const live = await findCause({ source: s, target: de([t1, { time: 6, adf: D(p('Erstattung bald.')) }]), finding: stale, check });
  assert.ok(!(live.kind === 'unknown' && live.reason === 'The pages changed. Run the check again.'));
});

test('item 11: a history that does not start at version 1 never gives "always"', async () => {
  const trunc = (lang: 'en' | 'de', first: number, body: AdfNode): PageHistory => ({
    locale: { lang },
    versions: [{ number: first, createdAt: day(first === 1 ? 1 : 9) }],
    load: async () => body,
  });
  const sAdf = page('Refunds within 30 days.');
  const tAdf = page('Rueckerstattung innerhalb 14 Tage.');
  const finding = check(sAdf, tAdf).findings.find((f) => f.verdict === 'DIFFERS')!;
  const full = { ...trunc('en', 1, sAdf) };
  const cut = trunc('en', 7, sAdf);
  const tFull = { ...trunc('de', 1, tAdf), versions: [{ number: 1, createdAt: day(2) }] };
  const tCut = { ...trunc('de', 4, tAdf), versions: [{ number: 4, createdAt: day(2) }] };
  assert.deepEqual(await findCause({ source: full, target: tFull, finding, check }), { kind: 'always' });
  for (const [a, b] of [[cut, tFull], [full, tCut]] as const) {
    const c = await findCause({ source: a, target: b, finding, check });
    assert.equal(c.kind, 'unknown');
    if (c.kind === 'unknown') assert.match(c.reason, /version/i);
  }
});

const prepare = (_side: 'source' | 'target', adf: AdfNode): PreparedPage => {
  const flat = flatten(adf);
  return { flat, facts: miniFacts(flat) };
};

test('item 9: with prepare, every version is flattened once and the result equals the check path', async () => {
  const s = en([S(1, 14), S(3, 20), S(5, 14), S(7, 30)]);
  const t = de([T(2, 14)]);
  const finding = await current(s, t, 'DIFFERS');
  const calls: string[] = [];
  const counted: PrepareFn = (side, adf) => {
    calls.push(side);
    return prepare(side, adf);
  };
  const viaCheck = await findCause({ source: s, target: t, finding, check });
  const viaPrepare = await findCause({ source: s, target: t, finding, prepare: counted });
  assert.deepEqual(viaPrepare, viaCheck);
  assert.equal(calls.length, s.loads.length / 2 + t.loads.length / 2, 'one prepare per loaded version');
});

test('item 9: a deterministic work cap gives unknown with capped set', async () => {
  const s = en([S(1, 14), S(3, 15), S(5, 16), S(7, 17)]);
  const t = de([T(2, 14)]);
  const finding = await current(s, t, 'DIFFERS');
  const c = await findCause({ source: s, target: t, finding, prepare, maxWork: 10 });
  assert.equal(c.kind, 'unknown');
  if (c.kind === 'unknown') {
    assert.equal(c.capped, true);
    assert.match(c.reason, /limit/);
  }
  const ok = await findCause({ source: s, target: t, finding, prepare });
  assert.equal(ok.kind, 'found');
});

test('item 9: 300 table rows and 50 versions are traced fast', async (tc) => {
  const day2 = (n: number): string => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString();
  const mk = (n: number, unit: string, label: string, first: number, v: number): AdfNode =>
    doc(
      h(1, 'T'),
      table(...Array.from({ length: n }, (_, i) => row([`${label} ${i}`, `${i === 0 ? first : i % 37} ${unit}`, `${i} EUR`]))),
      p(`v ${v}`),
    );
  for (const n of [300]) {
    const src: PageHistory = {
      locale: { lang: 'en' },
      versions: Array.from({ length: 50 }, (_, i) => ({ number: i + 1, createdAt: day2(i + 2) })),
      load: async (i: number) => mk(n, 'days', 'Item', i === 1 ? 99 : 500 + i, i),
    };
    const tgt: PageHistory = {
      locale: { lang: 'de' },
      versions: [{ number: 1, createdAt: day2(1) }],
      load: async () => mk(n, 'Tage', 'Artikel', 99, 0),
    };
    const cur = prepare('source', await src.load(50));
    const other = prepare('target', await tgt.load(1));
    const pairs = align(cur.flat, other.flat, cur.facts, other.facts);
    const finding = compare(pairs, cur.flat, other.flat, cur.facts, other.facts).find((f) => f.verdict === 'DIFFERS')!;
    // CPU time, not wall-clock time: a busy machine must not fail this test.
    const start = process.cpuUsage();
    const c = await findCause({ source: src, target: tgt, finding, prepare, maxStates: 60 });
    const used = process.cpuUsage(start);
    const ms = (used.user + used.system) / 1000;
    tc.diagnostic(`cause with ${n} rows and 50 versions: ${ms.toFixed(0)} ms CPU`);
    assert.deepEqual(c, { kind: 'found', side: 'source', version: 2, createdAt: day2(3), before: '99 days', after: '502 days' });
    assert.ok(ms < 10_000, `took ${ms} ms CPU`);
  }
});
