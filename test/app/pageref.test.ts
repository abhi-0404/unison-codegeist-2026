import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AppError } from '../../src/app/errors';
import { adfText, cleanRegion, guessLang, parsePageRef } from '../../src/app/pageref';
import { MAX_CONTEXT, MAX_NOT_CHECKED_SHOWN, MAX_NOT_CHECKED_TYPES, describeNotChecked, expandNotChecked, fitFindings, quoteFor } from '../../src/app/views';
import type { FindingView } from '../../src/app/contract';
import { flatten } from '../../src/engine/flatten';
import { extractFacts } from '../../src/engine/facts';
import { page } from './fakes';

function rejects(input: unknown, pattern?: RegExp): void {
  assert.throws(
    () => parsePageRef(input),
    (error: unknown) => error instanceof AppError && error.code === 'BAD_INPUT' && (!pattern || pattern.test(error.message)),
  );
}

describe('parsePageRef', () => {
  it('takes a plain ID', () => assert.equal(parsePageRef(' 12345 '), '12345'));
  it('takes a full page address', () => {
    assert.equal(parsePageRef('https://acme.atlassian.net/wiki/spaces/DOC/pages/98765/Leave+policy'), '98765');
    assert.equal(parsePageRef('https://acme.atlassian.net/wiki/spaces/DOC/pages/98765'), '98765');
    assert.equal(parsePageRef('acme.atlassian.net/wiki/spaces/DOC/pages/98765/Title?focusedCommentId=5'), '98765');
  });
  it('takes the editor address and the pageId query form', () => {
    assert.equal(parsePageRef('https://acme.atlassian.net/wiki/spaces/DOC/pages/edit-v2/4321'), '4321');
    assert.equal(parsePageRef('https://acme.atlassian.net/wiki/pages/viewpage.action?pageId=777'), '777');
  });
  it('rejects short links with advice', () => {
    rejects('https://acme.atlassian.net/wiki/x/AbCdEf', /short link/);
    rejects('https://acme.atlassian.net/x/AbCdEf', /short link/);
  });
  it('rejects empty, odd and ID-less input', () => {
    rejects('');
    rejects(undefined);
    rejects(42);
    rejects('not a link at all');
    rejects('https://acme.atlassian.net/wiki/spaces/DOC/overview', /No page ID/);
    rejects('1'.repeat(3000));
  });
});

describe('cleanRegion', () => {
  it('normalises and rejects', () => {
    assert.equal(cleanRegion(undefined), undefined);
    assert.equal(cleanRegion('us'), 'US');
    assert.throws(() => cleanRegion('USA'), AppError);
  });
});

describe('guessLang', () => {
  const sample = {
    en: 'The office is open for you and the team on the days that are listed in this policy for all of us.',
    de: 'Das Büro ist für Sie und das Team an den Tagen geöffnet, die in der Richtlinie mit einer Frist von der Leitung stehen.',
    fr: 'Le bureau est ouvert pour vous et les équipes dans le calendrier des jours que la politique décrit pour une année.',
    es: 'El horario de la oficina es para los empleados y las empleadas que trabajan en la sede, con un plazo de una semana.',
  } as const;
  for (const [lang, text] of Object.entries(sample)) {
    it(`recognises ${lang}`, () => assert.equal(guessLang(text), lang));
  }
  it('stays undefined when unsure', () => {
    assert.equal(guessLang('HR-204 25 120 45'), undefined);
    assert.equal(guessLang('Plan Q3 roadmap budget alpha beta gamma delta epsilon zeta eta theta iota kappa'), undefined);
  });
  it('reads text from a document', () => {
    assert.match(adfText(page('# Title\nHello there')), /Hello there/);
  });
});

describe('quoteFor', () => {
  function firstFact(markup: string) {
    const doc = flatten(page(markup));
    for (const block of doc.blocks) {
      const fact = extractFacts(block, { lang: 'en' })[0];
      if (fact) return { doc, blockIndex: block.index, fact };
    }
    throw new Error('no fact');
  }

  it('gives the sentence with correct offsets', () => {
    const { doc, blockIndex, fact } = firstFact('# Appeals\nWrite to us. You have 30 days to appeal. Then we reply.');
    const q = quoteFor(doc, blockIndex, fact);
    assert.equal(q.context, 'You have 30 days to appeal.');
    assert.equal(q.context.slice(q.start, q.end), q.quote);
    assert.deepEqual(q.section, ['Appeals']);
  });

  it('gives the whole row for a table', () => {
    const { doc, blockIndex, fact } = firstFact('| Hotel per night | €120 |');
    const q = quoteFor(doc, blockIndex, fact);
    assert.equal(q.context, 'Hotel per night | €120');
    assert.equal(q.context.slice(q.start, q.end), q.quote);
  });

  it('does not cut a date that contains a full stop', () => {
    const doc = flatten(page('Start. Valid from 1. Januar 2026 onwards. End.'));
    const block = doc.blocks[0]!;
    const fact = extractFacts(block, { lang: 'de' }).find((f) => f.type === 'date');
    assert.ok(fact);
    const q = quoteFor(doc, 0, fact);
    assert.equal(q.context.slice(q.start, q.end), q.quote);
    assert.ok(q.context.includes(q.quote));
  });

  it('caps long sentences at 240 characters and keeps the quote inside', () => {
    const filler = 'word '.repeat(120);
    const { doc, blockIndex, fact } = firstFact(`${filler}you have 30 days ${filler}`);
    const q = quoteFor(doc, blockIndex, fact);
    assert.ok(q.context.length <= MAX_CONTEXT);
    assert.equal(q.context.slice(q.start, q.end), q.quote);
  });
});

describe('describeNotChecked', () => {
  const node = (nodeType: string) => ({ nodeType, path: [], section: [] });

  it('keeps one entry per node type with its count', () => {
    const list = [node('extension'), node('bodiedExtension'), node('mediaSingle'), node('extension')];
    assert.deepEqual(describeNotChecked(list), [
      { type: 'extension', count: 2 },
      { type: 'bodiedExtension', count: 1 },
      { type: 'mediaSingle', count: 1 },
    ]);
    assert.deepEqual(expandNotChecked(describeNotChecked(list)), ['extension', 'extension', 'bodiedExtension', 'mediaSingle']);
  });

  it('stays small for a huge list and for many distinct types', () => {
    const huge = describeNotChecked(Array.from({ length: 200_000 }, () => node('mention')));
    assert.deepEqual(huge, [{ type: 'mention', count: 200_000 }]);
    assert.equal(expandNotChecked(huge).length, MAX_NOT_CHECKED_SHOWN);
    const many = describeNotChecked(Array.from({ length: 500 }, (_, i) => node(`type${i}${'x'.repeat(500)}`)));
    assert.equal(many.length, MAX_NOT_CHECKED_TYPES + 1);
    assert.deepEqual(many.at(-1), { type: 'more types', count: 500 - MAX_NOT_CHECKED_TYPES });
    assert.ok(JSON.stringify(many).length < 5000);
  });
});

describe('fitFindings', () => {
  const view = (verdict: FindingView['verdict'], i: number): FindingView => ({
    key: `k${i}`,
    verdict,
    type: 'number',
    fixable: false,
    source: { quote: 'x', context: 'y'.repeat(240), start: 0, end: 1, section: ['h'.repeat(100)] },
  });

  it('keeps at most 200 and drops the least severe first', () => {
    const views = [...Array.from({ length: 150 }, (_, i) => view('CANNOT TELL', i)), ...Array.from({ length: 150 }, (_, i) => view('DIFFERS', 1000 + i))];
    const { kept, truncated } = fitFindings(views);
    assert.equal(kept.length, 200);
    assert.equal(truncated, true);
    assert.equal(kept.filter((v) => v.verdict === 'DIFFERS').length, 150);
  });

  it('reports no truncation for a small list', () => {
    assert.equal(fitFindings([view('DIFFERS', 1)]).truncated, false);
  });
});
