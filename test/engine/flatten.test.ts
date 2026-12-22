import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flatten } from '../../src/engine/flatten';
import type { AdfNode } from '../../src/engine/types';
import { code, doc, h, li, ol, p, row, t, table, ul } from './helpers';

const texts = (d: AdfNode): string[] => flatten(d).blocks.map((b) => b.text);

test('orders headings, paragraphs, list items, table rows and code', () => {
  const f = flatten(
    doc(
      h(1, 'Policy'),
      p('Refunds within 30 days.'),
      ul('First item', 'Second item'),
      table(row(['Plan', 'Price'], true), row(['Basic', '5 EUR'])),
      code('SELECT 1;'),
    ),
  );
  assert.deepEqual(
    f.blocks.map((b) => [b.index, b.kind, b.text]),
    [
      [0, 'heading', 'Policy'],
      [1, 'paragraph', 'Refunds within 30 days.'],
      [2, 'listItem', 'First item'],
      [3, 'listItem', 'Second item'],
      [4, 'tableRow', 'Plan | Price'],
      [5, 'tableRow', 'Basic | 5 EUR'],
      [6, 'code', 'SELECT 1;'],
    ],
  );
  assert.equal(f.blocks[0]!.level, 1);
  assert.deepEqual(f.blocks[2]!.path, [2, 0]);
  assert.deepEqual(f.notChecked, []);
});

test('section holds the headings above, outermost first', () => {
  const f = flatten(
    doc(p('intro'), h(1, 'A'), p('a1'), h(2, 'A.1'), p('a11'), h(2, 'A.2'), p('a21'), h(1, 'B'), p('b1')),
  );
  const sec = (text: string): number[] => f.blocks.find((b) => b.text === text)!.section;
  assert.deepEqual(sec('intro'), []);
  assert.deepEqual(sec('a1'), [1]);
  assert.deepEqual(sec('A.1'), [1]);
  assert.deepEqual(sec('a11'), [1, 3]);
  assert.deepEqual(sec('a21'), [1, 5]);
  assert.deepEqual(sec('B'), []);
  assert.deepEqual(sec('b1'), [7]);
});

test('nested lists: the item owns its paragraphs, nested items are their own blocks, nothing twice', () => {
  const d = doc(
    ul(li(p('Parent one'), p('still parent one'), ol('Child A', li(p('Child B'), ul('Grandchild')))), 'Parent two'),
  );
  assert.deepEqual(texts(d), [
    'Parent one\nstill parent one',
    'Child A',
    'Child B',
    'Grandchild',
    'Parent two',
  ]);
});

test('table cells are joined with a pipe and keep column positions', () => {
  const f = flatten(doc(table(row(['A', '', 'C']))));
  assert.equal(f.blocks[0]!.text, 'A |  | C');
  assert.equal(flatten(doc(table(row(['', ''])))).blocks.length, 0);
});

test('nested table content inside a cell is a block of its own, once', () => {
  const nested: AdfNode = {
    type: 'tableRow',
    content: [
      {
        type: 'tableCell',
        content: [p('Outer'), { type: 'bulletList', content: [li('inner bullet')] }],
      },
    ],
  };
  assert.deepEqual(texts(doc(table(nested))), ['Outer', 'inner bullet']);
});

test('descends into panels, expands, layouts, blockquotes and task lists', () => {
  const d = doc(
    { type: 'panel', attrs: { panelType: 'info' }, content: [p('in panel')] },
    { type: 'expand', attrs: { title: 'x' }, content: [p('in expand'), { type: 'nestedExpand', content: [p('in nested')] }] },
    {
      type: 'layoutSection',
      content: [
        { type: 'layoutColumn', content: [p('col one')] },
        { type: 'layoutColumn', content: [p('col two')] },
      ],
    },
    { type: 'blockquote', content: [p('quoted')] },
    { type: 'taskList', content: [{ type: 'taskItem', attrs: { state: 'TODO' }, content: [t('do it in 5 days')] }] },
    { type: 'decisionList', content: [{ type: 'decisionItem', content: [t('we decided')] }] },
  );
  assert.deepEqual(texts(d), [
    'in panel',
    'x',
    'in expand',
    'in nested',
    'col one',
    'col two',
    'quoted',
    'do it in 5 days',
    'we decided',
  ]);
});

test('text split by formatting joins into one text and keeps separate spans', () => {
  const d = doc(p('Pay within ', t('3', [{ type: 'strong' }]), t('0 days', [{ type: 'strong' }]), ' please'));
  const b = flatten(d).blocks[0]!;
  assert.equal(b.text, 'Pay within 30 days please');
  assert.deepEqual(
    b.spans.map((s) => [s.start, s.end, s.path, s.kind]),
    [
      [0, 11, [0, 0], 'text'],
      [11, 12, [0, 1], 'text'],
      [12, 18, [0, 2], 'text'],
      [18, 25, [0, 3], 'text'],
    ],
  );
});

test('link marks give href, struck text is included', () => {
  const d = doc(
    p(
      t('See ', undefined),
      t('the guide', [{ type: 'link', attrs: { href: 'https://example.com/en/guide' } }]),
      ' and ',
      t('old 10 days', [{ type: 'strike' }]),
    ),
  );
  const b = flatten(d).blocks[0]!;
  assert.equal(b.text, 'See the guide and old 10 days');
  assert.equal(b.spans[1]!.href, 'https://example.com/en/guide');
  assert.equal(b.spans[0]!.href, undefined);
  assert.ok(b.text.includes('old 10 days'));
});

test('date nodes show UTC YYYY-MM-DD, cards show their url', () => {
  const ts = String(Date.UTC(2026, 2, 14, 23, 59));
  const d = doc(
    p('Due ', { type: 'date', attrs: { timestamp: ts } }, ' see ', {
      type: 'inlineCard',
      attrs: { url: 'https://example.com/a' },
    }),
    { type: 'blockCard', attrs: { url: 'https://example.com/b' } },
    { type: 'embedCard', attrs: { url: 'https://example.com/c' } },
  );
  const f = flatten(d);
  const b = f.blocks[0]!;
  assert.equal(b.text, 'Due 2026-03-14 see https://example.com/a');
  assert.deepEqual(b.spans[1], { start: 4, end: 14, path: [0, 1], kind: 'date' });
  assert.deepEqual(b.spans[3], { start: 19, end: 40, path: [0, 3], kind: 'card', href: 'https://example.com/a' });
  assert.equal(f.blocks[1]!.kind, 'paragraph');
  assert.equal(f.blocks[1]!.text, 'https://example.com/b');
  assert.deepEqual(f.blocks[1]!.spans, [
    { start: 0, end: 21, path: [1], kind: 'card', href: 'https://example.com/b' },
  ]);
  assert.equal(f.blocks[2]!.text, 'https://example.com/c');
});

test('blockCard without a url is not checked', () => {
  const f = flatten(doc({ type: 'blockCard', attrs: { data: {} } }));
  assert.equal(f.blocks.length, 0);
  assert.equal(f.notChecked[0]!.nodeType, 'blockCard');
});

test('mentions, emoji and status are visible text without spans', () => {
  const d = doc(
    p(
      'Ask ',
      { type: 'mention', attrs: { id: 'u1', text: '@Jane' } },
      ' ',
      { type: 'emoji', attrs: { shortName: ':smile:', text: '😄' } },
      ' ',
      { type: 'status', attrs: { text: 'DONE', color: 'green' } },
    ),
  );
  const b = flatten(d).blocks[0]!;
  assert.equal(b.text, 'Ask @Jane 😄 DONE');
  const covered = b.spans.map((s) => b.text.slice(s.start, s.end));
  assert.deepEqual(covered, ['Ask ', ' ', ' ']);
});

test('extensions, media and unknown nodes are not checked, bodiedExtension content is still read', () => {
  const d = doc(
    h(1, 'H'),
    { type: 'extension', attrs: { extensionKey: 'toc' } },
    { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: '1' } }] },
    { type: 'bodiedExtension', attrs: { extensionKey: 'x' }, content: [p('inside the macro')] },
    { type: 'somethingNew', content: [p('hidden')] },
    p('after'),
  );
  const f = flatten(d);
  assert.deepEqual(
    f.blocks.map((b) => b.text),
    ['H', 'inside the macro', 'after'],
  );
  assert.deepEqual(
    f.notChecked.map((n) => [n.nodeType, n.path, n.section]),
    [
      ['extension', [1], [0]],
      ['mediaSingle', [2], [0]],
      ['bodiedExtension', [3], [0]],
      ['somethingNew', [4], [0]],
    ],
  );
});

test('inline media inside a paragraph is reported, the text around it is kept', () => {
  const f = flatten(doc(p('a ', { type: 'mediaInline', attrs: {} }, ' b')));
  assert.equal(f.blocks[0]!.text, 'a  b');
  assert.equal(f.notChecked[0]!.nodeType, 'mediaInline');
});

test('empty blocks are dropped', () => {
  const f = flatten(doc(p(), p('  '), h(2, ''), ul(), p('real')));
  assert.deepEqual(
    f.blocks.map((b) => b.text),
    ['real'],
  );
  assert.deepEqual(f.blocks[0]!.path, [4]);
  assert.equal(f.blocks[0]!.index, 0);
});

test('hard breaks become newlines', () => {
  const d = doc(p('line one', { type: 'hardBreak' }, 'line two'));
  assert.equal(flatten(d).blocks[0]!.text, 'line one\nline two');
});

test('malformed input never throws', () => {
  const bad: unknown[] = [
    null,
    undefined,
    42,
    'text',
    [],
    {},
    { type: 5 },
    { type: 'doc' },
    { type: 'doc', content: 'nope' },
    { type: 'doc', content: [null, 1, 'x', {}, { type: 'paragraph', content: [null, { type: 'text' }, { type: 'text', text: 5 }] }] },
    { type: 'doc', content: [{ type: 'heading', attrs: { level: 'x' }, content: [t('Odd level')] }] },
    { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'date', attrs: { timestamp: 'abc' } }] }] },
    { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'date', attrs: { timestamp: '99999999999999999' } }] }] },
    { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'inlineCard' }] }] },
    { type: 'doc', content: [{ type: 'table', content: [{ type: 'tableRow', content: [null, { type: 'tableCell' }] }] }] },
    { type: 'doc', content: [{ type: 'text', text: 'stray' }] },
  ];
  for (const x of bad) {
    assert.doesNotThrow(() => flatten(x as AdfNode));
    const f = flatten(x as AdfNode);
    assert.ok(Array.isArray(f.blocks) && Array.isArray(f.notChecked));
  }
  const stray = flatten(bad[bad.length - 1] as AdfNode);
  assert.equal(stray.blocks[0]!.text, 'stray');
  assert.equal(flatten(bad[10] as AdfNode).blocks[0]!.level, 1);
});

test('very deep nesting and cycles do not throw or overflow', () => {
  let node: AdfNode = p('deep');
  for (let i = 0; i < 5000; i++) node = { type: 'blockquote', content: [node] };
  assert.doesNotThrow(() => flatten(doc(node)));
  const cyc: AdfNode = { type: 'blockquote', content: [] };
  cyc.content!.push(cyc);
  assert.doesNotThrow(() => flatten(doc(cyc)));
});

// ---------- review fixes ----------

test('item 6: the title of an expand or nested expand becomes a paragraph block without spans', () => {
  const d = doc(
    h(1, 'A'),
    { type: 'expand', attrs: { title: 'Refunds take 30 days' }, content: [p('Body one'), { type: 'nestedExpand', attrs: { title: 'Fee 5 EUR' }, content: [p('Body two')] }] },
  );
  const f = flatten(d);
  assert.deepEqual(
    f.blocks.map((b) => [b.kind, b.text]),
    [
      ['heading', 'A'],
      ['paragraph', 'Refunds take 30 days'],
      ['paragraph', 'Body one'],
      ['paragraph', 'Fee 5 EUR'],
      ['paragraph', 'Body two'],
    ],
  );
  assert.deepEqual(f.blocks[1]!.spans, [], 'no text span, so no fix can be offered');
  assert.deepEqual(f.blocks[3]!.spans, []);
  assert.deepEqual(f.blocks[1]!.path, [1]);
  assert.deepEqual(f.blocks[1]!.section, [0]);
  // Empty or missing titles add nothing.
  assert.deepEqual(texts(doc({ type: 'expand', attrs: { title: '  ' }, content: [p('x')] })), ['x']);
  assert.deepEqual(texts(doc({ type: 'expand', content: [p('x')] })), ['x']);
});

test('item 8: separate paragraphs of a list item or a table cell are joined with a newline, not a space', () => {
  const item = { type: 'listItem', content: [p('10'), p('200')] };
  assert.deepEqual(texts(doc({ type: 'bulletList', content: [item] })), ['10\n200']);
  const cell = { type: 'tableRow', content: [{ type: 'tableCell', content: [p('10'), p('200')] }, { type: 'tableCell', content: [p('x')] }] };
  assert.deepEqual(texts(doc(table(cell))), ['10\n200 | x']);
  // A paragraph that already ends in whitespace or a break gets no extra separator.
  assert.deepEqual(texts(doc({ type: 'bulletList', content: [{ type: 'listItem', content: [p('a '), p('b')] }] })), ['a b']);
});
