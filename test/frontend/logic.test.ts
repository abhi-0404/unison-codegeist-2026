import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANGS, languageLabel, languageName, regionName } from '../../src/frontend/logic/languages';
import { PROBLEM_VERDICTS, VERDICTS, VERDICT_STYLE, countFor, problemTotal, totalFacts, verdictMeaning } from '../../src/frontend/logic/verdicts';
import { countsLine, pairHeadline, plural } from '../../src/frontend/logic/headline';
import { agreeingFindings, cutNotice, filterProblems, problemFindings, quoteAria, sectionLabel, sortFindings, splitQuote } from '../../src/frontend/logic/findings';
import { ALL_ERROR_CODES, errorCopy, retryLabel } from '../../src/frontend/logic/errors';
import { checkedText, formatDate, formatDateTime } from '../../src/frontend/logic/dates';
import { FIX_DRAFT_WARNING, fixIntro } from '../../src/frontend/logic/states';
import { counts, finding, quote } from './fixtures';

test('language names are full names, and an unknown code is not hidden', () => {
  assert.equal(languageName('de'), 'German');
  assert.deepEqual(LANGS.map(languageName), ['English', 'German', 'French', 'Spanish']);
  assert.equal(languageName('xx'), 'XX');
  assert.equal(regionName('en', 'us'), 'United States');
  assert.equal(languageLabel('en', 'GB'), 'English (United Kingdom)');
  assert.equal(languageLabel('fr'), 'French');
});

test('every verdict has a style and the exact verdict words are used', () => {
  assert.deepEqual([...VERDICTS], ['DIFFERS', 'MISSING', 'EXTRA', 'CANNOT TELL', 'AGREES']);
  assert.deepEqual([...PROBLEM_VERDICTS], ['DIFFERS', 'MISSING', 'EXTRA', 'CANNOT TELL']);
  const lozenges = new Set(VERDICTS.map((v) => VERDICT_STYLE[v].lozenge));
  assert.equal(lozenges.size, VERDICTS.length, 'each verdict has its own colour');
});

test('counts helpers add up', () => {
  const c = counts({ agrees: 4, differs: 2, missing: 1, extra: 1, cannotTell: 3 });
  assert.equal(countFor(c, 'DIFFERS'), 2);
  assert.equal(countFor(c, 'CANNOT TELL'), 3);
  assert.equal(problemTotal(c), 7);
  assert.equal(totalFacts(c), 11);
});

test('verdict meaning names the languages and never calls a page correct', () => {
  assert.match(verdictMeaning('MISSING', 'English', 'German'), /English page has this fact and the German page does not/);
  assert.match(verdictMeaning('EXTRA', 'English', 'German'), /Only the German page/);
  for (const v of VERDICTS) assert.doesNotMatch(verdictMeaning(v, 'English', 'German'), /correct/i);
});

test('headline leads with the worst finding', () => {
  assert.equal(pairHeadline(counts({ differs: 2, agrees: 5 }), 'English', 'German').title, '2 facts differ between English and German');
  assert.equal(pairHeadline(counts({ differs: 1 }), 'English', 'German').title, '1 fact differs between English and German');
  assert.deepEqual(pairHeadline(counts({ differs: 2, missing: 1, extra: 1, cannotTell: 2, agrees: 12 }), 'English', 'German'), {
    title: '2 facts differ between English and German',
    detail: '1 missing from German, 1 only in German, 2 cannot tell, 12 agree',
  });
  assert.equal(pairHeadline(counts({ missing: 1 }), 'English', 'German').title, '1 fact is missing from German');
  assert.equal(pairHeadline(counts({ missing: 3 }), 'English', 'German').title, '3 facts are missing from German');
  assert.equal(pairHeadline(counts({ extra: 2 }), 'English', 'German').title, '2 facts appear only in German');
  assert.equal(pairHeadline(counts({ cannotTell: 1 }), 'English', 'German').title, 'Unison cannot tell whether 1 fact matches');
  assert.equal(pairHeadline(counts({ cannotTell: 4, agrees: 1 }), 'English', 'German').detail, '1 agrees');
});

test('headline for a pair with nothing wrong never claims the page is correct', () => {
  const all = pairHeadline(counts({ agrees: 6 }), 'English', 'German');
  assert.equal(all.title, 'All 6 facts agree between English and German');
  assert.equal(all.detail, 'Unison checks facts, not meaning.');
  assert.equal(pairHeadline(counts({ agrees: 1 }), 'English', 'German').title, '1 fact agrees between English and German');
  const none = pairHeadline(counts(), 'English', 'German');
  assert.match(none.title, /^No facts to compare/);
  assert.doesNotMatch(`${all.title} ${all.detail} ${none.title} ${none.detail}`, /correct/i);
});

test('plural and counts line', () => {
  assert.equal(plural(1, 'fact', 'facts'), 'fact');
  assert.equal(plural(0, 'fact', 'facts'), 'facts');
  assert.equal(countsLine(counts({ differs: 2, missing: 1, agrees: 12 })), '2 differ, 1 missing, 12 agree');
  assert.equal(countsLine(counts({ differs: 1, missing: 1, agrees: 1 })), '1 differs, 1 missing, 1 agrees');
  assert.equal(countsLine(counts()), 'No facts found');
});

test('findings sort worst first and keep document order inside a verdict', () => {
  const list = [
    finding('AGREES', 'a1'),
    finding('CANNOT TELL', 'c1'),
    finding('DIFFERS', 'd1'),
    finding('EXTRA', 'e1'),
    finding('DIFFERS', 'd2'),
    finding('MISSING', 'm1'),
  ];
  assert.deepEqual(sortFindings(list).map((f) => f.key), ['d1', 'd2', 'm1', 'e1', 'c1', 'a1']);
  assert.deepEqual(problemFindings(list).map((f) => f.key), ['d1', 'd2', 'm1', 'e1', 'c1']);
  assert.deepEqual(agreeingFindings(list).map((f) => f.key), ['a1']);
  assert.deepEqual(list.map((f) => f.key), ['a1', 'c1', 'd1', 'e1', 'd2', 'm1'], 'input is not changed');
});

test('filtering keeps only the chosen verdict', () => {
  const problems = problemFindings([finding('DIFFERS', 'd1'), finding('MISSING', 'm1'), finding('DIFFERS', 'd2')]);
  assert.equal(filterProblems(problems, 'ALL').length, 3);
  assert.deepEqual(filterProblems(problems, 'DIFFERS').map((f) => f.key), ['d1', 'd2']);
  assert.deepEqual(filterProblems(problems, 'EXTRA'), []);
});

test('section label joins headings and has a fallback', () => {
  assert.equal(sectionLabel(finding('DIFFERS', 'x', { source: quote('a 1', '1', ['Appeals', 'Deadline']) })), 'Appeals \u203a Deadline');
  assert.equal(sectionLabel(finding('EXTRA', 'x', { target: quote('a 1', '1', ['Fristen']) })), 'Fristen');
  assert.equal(sectionLabel(finding('DIFFERS', 'x', { source: quote('a 1', '1', []) })), 'Top of the page');
  assert.equal(sectionLabel(finding('DIFFERS', 'x')), 'Top of the page');
});

test('splitQuote isolates the fact and survives bad offsets', () => {
  assert.deepEqual(splitQuote(quote('You have 30 days to appeal.', '30 days')), { before: 'You have ', fact: '30 days', after: ' to appeal.' });
  const bad = { quote: '14 Tage', context: 'Sie haben 14 Tage Zeit.', start: 0, end: 3, section: [] };
  assert.deepEqual(splitQuote(bad), { before: 'Sie haben ', fact: '14 Tage', after: ' Zeit.' });
  const lost = { quote: 'x', context: 'No match here', start: 5, end: 6, section: [] };
  assert.deepEqual(splitQuote(lost), { before: '', fact: '', after: 'No match here' });
});

test('splitQuote shortens long context on both sides', () => {
  const long = `${'word '.repeat(60)}30 days${' word'.repeat(60)}`;
  const parts = splitQuote(quote(long, '30 days'), 40);
  assert.equal(parts.fact, '30 days');
  assert.ok(parts.before.startsWith('\u2026') && parts.before.length <= 41);
  assert.ok(parts.after.endsWith('\u2026') && parts.after.length <= 41);
});

test('quote text for screen readers marks the fact', () => {
  assert.equal(quoteAria(quote('You have 30 days.', '30 days'), 'English'), 'English: You have [30 days].');
  assert.equal(quoteAria(undefined, 'German'), 'German: no matching fact');
});

test('every error code has copy with a next step and no blame', () => {
  assert.equal(ALL_ERROR_CODES.length, 9);
  for (const code of ALL_ERROR_CODES) {
    const copy = errorCopy(code);
    assert.ok(copy.title.length > 0 && copy.body.length > 0, code);
    assert.doesNotMatch(`${copy.title} ${copy.body}`, /[!]|\u2014|\u2013/, code);
  }
  assert.equal(errorCopy('PAGE_CHANGED').next, 'recheck');
  assert.equal(retryLabel('recheck'), 'Check again');
  assert.equal(retryLabel('retry'), 'Try again');
  assert.equal(retryLabel('none'), null);
  assert.match(errorCopy('NOT_FOUND').body, /permission/);
});

test('dates use the given locale and zone', () => {
  const iso = '2026-12-20T10:30:00Z';
  assert.match(formatDateTime(iso, 'en-GB', 'UTC'), /20 Dec 2026/);
  assert.match(formatDateTime(iso, 'en-US', 'UTC'), /Dec 20, 2026/);
  assert.match(formatDateTime(iso, 'de-DE', 'UTC'), /20\.12\.2026/);
  assert.match(formatDateTime(iso, 'en_GB', 'UTC'), /20 Dec 2026/, 'underscore locale is accepted');
  assert.match(formatDate(iso, 'en-GB', 'Asia/Kolkata'), /20 Dec 2026/);
  assert.match(formatDateTime(iso, 'en-GB', 'Asia/Kolkata'), /16:00/);
  assert.equal(formatDateTime('not a date', 'en-GB', 'UTC'), '');
  assert.doesNotThrow(() => formatDateTime(iso, 'zz-invalid-locale-x', 'Not/AZone'));
});

test('checked text is relative for a day, then a date', () => {
  const now = new Date('2026-12-20T12:00:00Z');
  assert.equal(checkedText(undefined, now), 'Not checked yet');
  assert.equal(checkedText('2026-12-20T11:59:40Z', now, 'en'), 'Checked just now');
  assert.equal(checkedText('2026-12-20T11:55:00Z', now, 'en'), 'Checked 5 minutes ago');
  assert.equal(checkedText('2026-12-20T09:00:00Z', now, 'en'), 'Checked 3 hours ago');
  assert.match(checkedText('2026-12-10T09:00:00Z', now, 'en-GB', 'UTC'), /^Checked 10 Dec 2026/);
  assert.equal(checkedText('garbage', now), 'Not checked yet');
});

import { removalNotice } from '../../src/frontend/logic/sample';
import { readFileSync } from 'node:fs';

test('the removal notice shows how many pages were left, and why', () => {
  assert.deepEqual(removalNotice(5, undefined), { title: 'Sample pages removed', body: 'Pages you linked yourself were not touched.', partial: false });
  const partial = removalNotice(4, 1);
  assert.equal(partial.title, 'Removed 4 sample pages');
  assert.match(partial.body, /1 could not be removed: you may not have access, or they were already deleted\./);
  assert.equal(partial.partial, true);
  assert.equal(removalNotice(1, 2).title, 'Removed 1 sample page');
});

test('Home shows the removal notice and offers forgetting only for a partial removal, behind a confirm', () => {
  const home = readFileSync(new URL('../../src/frontend/screens/Home.tsx', import.meta.url), 'utf8');
  assert.match(home, /removalNotice\(result\.data\.removed, result\.data\.left\)/);
  assert.match(home, /notice\.partial\s*\?\s*\[/, 'the forget action only appears when pages were left');
  assert.match(home, /call\('forgetSample'/);
  assert.match(home, /open=\{confirmingForget\}[\s\S]*?onConfirm=\{forget\}/, 'forgetting runs only from the confirm button');
  assert.match(home, /onClick=\{\(\) => setConfirmingForget\(true\)\}/, 'the action opens the confirm, it does not forget directly');
});

test('a cut list of results is said in one plain line, a full list says nothing', () => {
  const view = { findings: [finding('DIFFERS', 'a'), finding('CANNOT TELL', 'b'), finding('AGREES', 'c')], counts: counts({ differs: 250, cannotTell: 10, agrees: 1 }) };
  assert.equal(cutNotice({ ...view, truncated: true }), 'Only 2 of 260 facts to review are listed here. Fix these, then check again to see the rest.');
  assert.equal(cutNotice(view), undefined);
});

test('the fix preview warns about unpublished edits and does not promise more than the app controls', () => {
  assert.equal(FIX_DRAFT_WARNING, 'Unpublished edits on this page may be lost. Publish them first. The page history keeps the old version.');
  assert.doesNotMatch(fixIntro('German', false), /Nothing else on the page changes/);
  assert.match(fixIntro('German', false), /German page.*not made until you select Apply/);
  assert.match(fixIntro('German', true), /would replace one fact on the German page/);
  const modal = readFileSync(new URL('../../src/frontend/ui/FixModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /\{FIX_DRAFT_WARNING\}/);
  assert.match(modal, /fixIntro\(target, readOnly\)/);
});
