import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overviewSentence, overviewTotals, pairForTranslation, pairRank, pairStatus, searchSets, setRank, sortPairs, sortSets } from '../../src/frontend/logic/overview';
import { buildLinkRequest, hasErrors, pageIdIn, validateLinkForm, type LinkForm } from '../../src/frontend/logic/link';
import { CLOSED, canClose, fixReducer, type FixState } from '../../src/frontend/logic/fix';
import { describeNotChecked, hasNotChecked, listText } from '../../src/frontend/logic/notchecked';
import type { FixPreview, FixResult } from '../../src/app/contract';
import { counts, hiddenMember, okMember, pageRef, pair, quote, set } from './fixtures';

const de = okMember('t1', 'de', 'Handbuch');
const fr = okMember('t2', 'fr', 'Manuel');

test('pair status covers hidden, unchecked, agreeing and problems', () => {
  assert.deepEqual(pairStatus(pair(hiddenMember('de'))), { kind: 'no-access' });
  assert.deepEqual(pairStatus(pair(de)), { kind: 'unchecked' });
  assert.equal(pairStatus(pair(de, { counts: counts({ agrees: 3 }) })).kind, 'agrees');
  const s = pairStatus(pair(de, { counts: counts({ cannotTell: 1, missing: 2 }) }));
  assert.equal(s.kind === 'problems' && s.lead, 'MISSING');
});

test('pairs are ranked worst first, hidden last', () => {
  const differs = pair(de, { counts: counts({ differs: 2 }) });
  const cannot = pair(fr, { counts: counts({ cannotTell: 1 }) });
  const unchecked = pair(okMember('t3', 'es'));
  const agrees = pair(okMember('t4', 'en'), { counts: counts({ agrees: 2 }) });
  const stale = pair(okMember('t5', 'es'), { counts: counts({ agrees: 2 }), stale: true });
  const hidden = pair(hiddenMember('de'));
  assert.deepEqual([differs, cannot, unchecked, stale, agrees, hidden].map(pairRank), [0, 1, 2, 2, 3, 4]);
  const sorted = sortPairs([hidden, agrees, unchecked, cannot, differs]);
  assert.deepEqual(sorted.map((p) => p.targetId), ['t1', 't2', 't3', 't4', 'hidden']);
});

test('sets are sorted worst first, then by number of hard problems, then title', () => {
  const calm = set('Zebra policy', [pair(de, { counts: counts({ agrees: 4 }) })]);
  const bad = set('Handbook', [pair(de, { counts: counts({ differs: 1 }) })]);
  const worse = set('Pricing', [pair(de, { counts: counts({ differs: 3, extra: 1 }) })]);
  const alpha = set('Alpha policy', [pair(de, { counts: counts({ agrees: 1 }) })]);
  const empty = set('Unchecked', []);
  assert.equal(setRank(empty), 2);
  assert.deepEqual(sortSets([calm, bad, empty, alpha, worse]).map((s) => (s.source.access === 'ok' ? s.source.page.title : '')), [
    'Pricing',
    'Handbook',
    'Unchecked',
    'Alpha policy',
    'Zebra policy',
  ]);
});

test('search matches titles and language names, ignoring case', () => {
  const a = set('Employee handbook', [pair(de)]);
  const b = set('Pricing', [pair(fr)]);
  assert.equal(searchSets([a, b], '').length, 2);
  assert.deepEqual(searchSets([a, b], 'HAND'), [a]);
  assert.deepEqual(searchSets([a, b], 'handbuch'), [a]);
  assert.deepEqual(searchSets([a, b], 'french'), [b]);
  assert.deepEqual(searchSets([a, b], 'nothing'), []);
  assert.deepEqual(searchSets([a, b], '  german '), [a]);
});

test('hidden members are searchable by language only and never leak a title', () => {
  const s = set('Open page', [pair(hiddenMember('es'))]);
  assert.equal(searchSets([s], 'spanish').length, 1);
  assert.equal(searchSets([s], 'page 1').length, 0);
});

test('overview totals and sentence', () => {
  const bad = set('A', [pair(de, { counts: counts({ differs: 1 }) })]);
  const ok = set('B', [pair(de, { counts: counts({ agrees: 1 }), stale: true })]);
  const totals = overviewTotals([bad, ok]);
  assert.deepEqual(totals, { sets: 2, needAttention: 1, stale: 1 });
  assert.equal(overviewSentence(totals), '2 linked pages. 1 has facts to review.');
  assert.equal(overviewSentence({ sets: 3, needAttention: 2, stale: 0 }), '3 linked pages. 2 have facts to review.');
  assert.equal(overviewSentence({ sets: 1, needAttention: 0, stale: 0 }), '1 linked page. None have facts that differ.');
  assert.equal(overviewSentence({ sets: 0, needAttention: 0, stale: 0 }), 'No pages are linked yet.');
});

test('a translation finds its own pair directly', () => {
  const s = set('Handbook', [pair(de), pair(fr)]);
  assert.equal(pairForTranslation(s, 't2')?.targetId, 't2');
  assert.equal(pairForTranslation(s, 's1'), null);
});

const form: LinkForm = { role: 'source', thisLang: 'en', thisRegion: '', otherRef: '12345', otherLang: 'de', otherRegion: '' };

test('link form accepts IDs and page URLs', () => {
  assert.equal(pageIdIn('12345'), '12345');
  assert.equal(pageIdIn(' https://acme.atlassian.net/wiki/spaces/HR/pages/987654/Handbook '), '987654');
  assert.equal(pageIdIn('https://acme.atlassian.net/wiki/spaces/HR/pages/987654'), '987654');
  assert.equal(pageIdIn('https://acme.atlassian.net/wiki/x/AbCd'), null);
  assert.deepEqual(validateLinkForm(form, '999'), {});
  assert.deepEqual(validateLinkForm({ ...form, otherRef: 'https://acme.atlassian.net/wiki/spaces/HR/pages/55/Title' }, '999'), {});
});

test('link form reports each problem next to its field', () => {
  assert.match(validateLinkForm({ ...form, otherRef: '  ' }, '999').otherRef ?? '', /Enter the link or ID/);
  assert.match(validateLinkForm({ ...form, otherRef: '999' }, '999').otherRef ?? '', /this page/);
  assert.match(validateLinkForm({ ...form, otherRef: 'a b' }, '999').otherRef ?? '', /no spaces/);
  assert.match(validateLinkForm({ ...form, thisLang: '' }, '999').thisLang ?? '', /language of this page/);
  assert.match(validateLinkForm({ ...form, otherLang: '' }, '999').otherLang ?? '', /other page/);
  assert.match(validateLinkForm({ ...form, otherLang: 'en' }, '999').otherLang ?? '', /two different languages/);
  assert.equal(hasErrors({}), false);
  assert.equal(hasErrors({ otherRef: 'x' }), true);
});

test('link request puts the source first whichever page the user is on', () => {
  assert.deepEqual(buildLinkRequest(form, '999'), { source: '999', sourceLang: 'en', target: '12345', targetLang: 'de' });
  const asTranslation = buildLinkRequest({ ...form, role: 'translation', thisLang: 'de', otherLang: 'en', thisRegion: 'CH', otherRegion: 'GB' }, '999');
  assert.deepEqual(asTranslation, { source: '12345', sourceLang: 'en', sourceRegion: 'GB', target: '999', targetLang: 'de', targetRegion: 'CH' });
});

const preview: FixPreview = {
  key: 'k',
  sourceVersion: 4,
  targetVersion: 2,
  oldText: '14 Tage',
  newText: '30 Tage',
  before: quote('Sie haben 14 Tage.', '14 Tage'),
  after: quote('Sie haben 30 Tage.', '30 Tage'),
};
const result: FixResult = {
  confirmed: true,
  newVersion: 3,
  pair: {
    source: pageRef('s1', 'en'),
    target: pageRef('t1', 'de'),
    findings: [],
    counts: counts({ agrees: 1 }),
    notChecked: { source: [], target: [] },
    checkedAt: '2026-12-20T10:00:00Z',
  },
};

test('the fix flow moves forward one step at a time', () => {
  let s: FixState = CLOSED;
  s = fixReducer(s, { type: 'open' });
  assert.equal(s.step, 'loading');
  s = fixReducer(s, { type: 'previewed', preview });
  assert.equal(s.step, 'preview');
  s = fixReducer(s, { type: 'apply' });
  assert.equal(s.step, 'applying');
  s = fixReducer(s, { type: 'applied', result });
  assert.equal(s.step, 'done');
  s = fixReducer(s, { type: 'close' });
  assert.equal(s.step, 'closed');
});

test('a second click on Apply does nothing and the modal cannot close mid-write', () => {
  const applying = fixReducer(fixReducer(fixReducer(CLOSED, { type: 'open' }), { type: 'previewed', preview }), { type: 'apply' });
  assert.equal(fixReducer(applying, { type: 'apply' }), applying);
  assert.equal(fixReducer(applying, { type: 'open' }), applying);
  assert.equal(fixReducer(applying, { type: 'close' }), applying);
  assert.equal(canClose(applying), false);
  assert.equal(canClose(CLOSED), true);
});

test('failures keep the preview only when one was shown', () => {
  const loading = fixReducer(CLOSED, { type: 'open' });
  const early = fixReducer(loading, { type: 'failed', code: 'FIX_NOT_SAFE', message: 'no' });
  assert.deepEqual(early, { step: 'failed', code: 'FIX_NOT_SAFE', message: 'no' });
  const applying = fixReducer(fixReducer(loading, { type: 'previewed', preview }), { type: 'apply' });
  const late = fixReducer(applying, { type: 'failed', code: 'PAGE_CHANGED', message: 'newer' });
  assert.equal(late.step === 'failed' && late.preview, preview);
  assert.equal(fixReducer(CLOSED, { type: 'apply' }), CLOSED);
  assert.equal(fixReducer(CLOSED, { type: 'applied', result }), CLOSED);
  assert.equal(fixReducer(late, { type: 'close' }), CLOSED);
});

test('not-checked content is grouped, named in plain words and never hidden', () => {
  assert.deepEqual(describeNotChecked(['extension', 'bodiedExtension', 'media']), ['2 macros', '1 image or file']);
  assert.deepEqual(describeNotChecked(['mediaSingle', 'mediaGroup', 'media']), ['3 images or files']);
  assert.deepEqual(describeNotChecked(['somethingNew']), ['1 somethingNew element']);
  assert.deepEqual(describeNotChecked([]), []);
  assert.equal(hasNotChecked({ source: [], target: ['media'] }), true);
  assert.equal(hasNotChecked({ source: [], target: [] }), false);
  assert.equal(listText([]), '');
  assert.equal(listText(['2 macros']), '2 macros');
  assert.equal(listText(['2 macros', '1 image or file']), '2 macros and 1 image or file');
  assert.equal(listText(['a', 'b', 'c']), 'a, b and c');
});
