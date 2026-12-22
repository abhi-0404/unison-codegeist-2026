import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { FixPreview, PageView, SpaceOption } from '../../src/app/contract';
import { pairIds, pairKey } from '../../src/frontend/logic/overview';
import {
  CAUSE_LOADING,
  OVERVIEW_EMPTY,
  OVERVIEW_NO_MATCH,
  READ_ONLY_LINK,
  bylineState,
  canApply,
  causeSummary,
  overviewState,
  readOnlyFix,
  spacesState,
} from '../../src/frontend/logic/states';
import { OPEN_GERMAN_LABEL, createdNotice } from '../../src/frontend/logic/sample';
import { errorCopy } from '../../src/frontend/logic/errors';
import { counts, hiddenMember, okMember, pair, quote, set } from './fixtures';

const de = okMember('t1', 'de', 'Handbuch');

test('overview: empty, no match and list are separate states', () => {
  assert.deepEqual(overviewState([], ''), { kind: 'empty' });
  const sets = [set('Handbook', [pair(de, { counts: counts({ differs: 1 }) })])];
  assert.deepEqual(overviewState(sets, 'zzz'), { kind: 'no-match' });
  const list = overviewState(sets, 'hand');
  assert.equal(list.kind === 'list' && list.sets.length, 1);
  assert.match(OVERVIEW_EMPTY.description, /cannot open are never listed/);
  assert.ok(OVERVIEW_NO_MATCH.header.length > 0);
});

test('a pair with a hidden page has no IDs and gets a stable key', () => {
  const hidden = { ...pair(hiddenMember('de')), targetId: undefined, sourceId: 's1' };
  assert.equal(pairIds(hidden), null);
  assert.equal(pairIds({ ...pair(de) }) !== null, true);
  assert.deepEqual(pairIds(pair(de)), { sourceId: 's1', targetId: 't1' });
  assert.equal(pairIds({ ...pair(de), sourceId: undefined }), null, 'a hidden source cannot be opened');
  assert.equal(pairKey(hidden, 2), 'hidden-de-2');
  assert.equal(pairKey(pair(de), 0), 't1');
});

test('byline: read-only unlinked page, link form, no translations and hidden original', () => {
  const unlinked = (canEdit?: boolean): PageView => ({ state: 'unlinked', page: { id: '9', title: 'T', ...(canEdit === undefined ? {} : { canEdit }) } });
  assert.equal(bylineState(unlinked(false)).kind, 'read-only');
  assert.equal(bylineState(unlinked(true)).kind, 'link-form');
  assert.equal(bylineState(unlinked()).kind, 'link-form', 'unknown shows the form, the server decides');
  assert.equal(bylineState({ state: 'linked', currentPageId: 's1', set: set('A', []) }).kind, 'no-translations');
  const hiddenSource = { ...set('A', []), source: hiddenMember('en', 'source') };
  assert.equal(bylineState({ state: 'linked', currentPageId: 't1', set: hiddenSource }).kind, 'original-hidden');
  assert.equal(bylineState({ state: 'linked', currentPageId: 's1', set: set('A', [pair(de)]) }).kind, 'languages');
  assert.match(READ_ONLY_LINK.body, /edit permission/);
});

const preview = (canEdit?: boolean): FixPreview => ({
  key: 'k',
  sourceVersion: 1,
  targetVersion: 1,
  oldText: 'a',
  newText: 'b',
  before: quote('a', 'a'),
  after: quote('b', 'b'),
  ...(canEdit === undefined ? {} : { canEdit }),
});

test('fix modal: Apply is offered unless the person cannot edit the page', () => {
  assert.equal(canApply(preview(true)), true);
  assert.equal(canApply(preview()), true);
  assert.equal(canApply(preview(false)), false);
  assert.match(readOnlyFix('German').title, /cannot edit the German page/);
  assert.match(readOnlyFix('German').body, /Nothing was changed/);
});

test('cause panel never shows a blank sentence', () => {
  assert.equal(causeSummary({ kind: 'found', summary: '  ' }), 'Unison could not find which edit caused this.');
  assert.equal(causeSummary({ kind: 'always', summary: 'Always differed.' }), 'Always differed.');
  assert.ok(CAUSE_LOADING.length > 0);
});

test('sample panel: no spaces, or the list of spaces', () => {
  assert.deepEqual(spacesState([]), { kind: 'none' });
  const spaces: SpaceOption[] = [{ id: '10', key: 'ALP', name: 'Alpha' }];
  assert.deepEqual(spacesState(spaces), { kind: 'choose', options: [{ label: 'Alpha (ALP)', value: '10' }] });
});

test('the busy and no-write codes have copy, and the bridge accepts every code', () => {
  assert.equal(errorCopy('BUSY').next, 'retry');
  assert.equal(errorCopy('NO_WRITE_ACCESS').showMessage, true, 'the link and unlink message says which page');
  const api = readFileSync(new URL('../../src/frontend/api.ts', import.meta.url), 'utf8');
  assert.match(api, /CODES: readonly string\[\] = ALL_ERROR_CODES/);
});

test('screens use the state helpers instead of their own checks', () => {
  const read = (f: string) => readFileSync(new URL(`../../src/frontend/${f}`, import.meta.url), 'utf8');
  assert.match(read('screens/Home.tsx'), /overviewState\(/);
  assert.match(read('screens/Byline.tsx'), /bylineState\(/);
  assert.match(read('ui/FixModal.tsx'), /canApply\(/);
  assert.match(read('ui/CausePanel.tsx'), /causeSummary\(/);
  assert.match(read('ui/SamplePanel.tsx'), /spacesState\(/);
});

test('the sample success notice offers the German result, and only when it can be opened', () => {
  const fr = okMember('t2', 'fr', 'Manuel');
  const created = set('Handbook', [pair(fr), pair(de)]);
  const notice = createdNotice(created);
  assert.equal(notice.title, 'Sample pages created');
  assert.deepEqual(notice.openGerman, { sourceId: 's1', targetId: 't1' });
  assert.equal(OPEN_GERMAN_LABEL, 'Open the German result');
  assert.equal(createdNotice(set('Handbook', [pair(fr)])).openGerman, null, 'no German page: no button');
  assert.equal(createdNotice(set('Handbook', [pair(hiddenMember('de'))])).openGerman, null, 'a hidden German page is never offered');
});

test('Home shows the German action in the sample notice and opens that pair', () => {
  const home = readFileSync(new URL('../../src/frontend/screens/Home.tsx', import.meta.url), 'utf8');
  assert.match(home, /createdNotice\(created\)/);
  assert.match(home, /\{OPEN_GERMAN_LABEL\}/);
  assert.match(home, /setOpen\(notice\.openGerman \?\? null\)/);
});

test('MAYBE_SAVED asks for a check and does not say nothing changed', () => {
  const copy = errorCopy('MAYBE_SAVED');
  assert.equal(copy.next, 'recheck');
  assert.doesNotMatch(copy.body, /Nothing was changed/);
});
