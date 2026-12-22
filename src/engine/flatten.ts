/**
 * Flatten an atlas_doc_format document into ordered blocks.
 *
 * Rules:
 * - Blocks are headings, paragraphs, list items, table rows and code blocks.
 * - Containers (panel, expand, layouts, blockquote, lists, tables) are descended.
 * - A list item's own paragraphs form its block. Nested lists give their own blocks.
 * - A table row is one block, cells joined with ' | '.
 * - Text, dates and cards are covered by spans so a fix can find the node again.
 *   Mentions, emoji and status are visible text but not covered by a span.
 * - Extensions, media and unknown nodes go to notChecked. A bodiedExtension is
 *   reported and its inner content is still read.
 * - Never throws. Malformed input yields fewer blocks, not an error.
 */
import type { AdfNode, Block, BlockKind, FlatDoc, NodePath, NotChecked, TextSpan } from './types';

/** Deeper nesting than this is reported as not checked instead of read. */
export const MAX_DEPTH = 80;

interface Heading {
  index: number;
  level: number;
}

interface Ctx {
  blocks: Block[];
  notChecked: NotChecked[];
  stack: Heading[];
}

interface Builder {
  text: string;
  spans: TextSpan[];
}

const INLINE_TYPES = new Set([
  'text',
  'hardBreak',
  'date',
  'inlineCard',
  'mention',
  'emoji',
  'status',
  'mediaInline',
  'inlineExtension',
  'placeholder',
]);

const ITEM_TYPES = new Set(['listItem', 'taskItem', 'decisionItem', 'blockTaskItem']);

const CONTAINER_TYPES = new Set([
  'doc',
  'blockquote',
  'panel',
  'expand',
  'nestedExpand',
  'layoutSection',
  'layoutColumn',
  'bulletList',
  'orderedList',
  'taskList',
  'decisionList',
  'table',
  'tableCell',
  'tableHeader',
]);

const NOT_READ_TYPES = new Set([
  'extension',
  'media',
  'mediaGroup',
  'mediaSingle',
  'mediaInline',
  'inlineExtension',
]);

function isNode(x: unknown): x is AdfNode {
  return typeof x === 'object' && x !== null && typeof (x as { type?: unknown }).type === 'string';
}

function childList(node: AdfNode): unknown[] {
  return Array.isArray(node.content) ? node.content : [];
}

function attr(node: AdfNode, key: string): unknown {
  const a = node.attrs;
  if (a !== null && typeof a === 'object') return (a as Record<string, unknown>)[key];
  return undefined;
}

function newBuilder(): Builder {
  return { text: '', spans: [] };
}

function addPlain(b: Builder, s: string): void {
  b.text += s;
}

function addSpan(b: Builder, s: string, path: NodePath, kind: TextSpan['kind'], href?: string): void {
  if (s === '') return;
  const start = b.text.length;
  b.text += s;
  const span: TextSpan = { start, end: b.text.length, path, kind };
  if (href !== undefined) span.href = href;
  b.spans.push(span);
}

function currentSection(ctx: Ctx): number[] {
  return ctx.stack.map((h) => h.index);
}

function report(ctx: Ctx, nodeType: string, path: NodePath): void {
  ctx.notChecked.push({ nodeType, path, section: currentSection(ctx) });
}

function dateText(ts: unknown): string | undefined {
  const n =
    typeof ts === 'number' ? ts : typeof ts === 'string' && ts.trim() !== '' ? Number(ts) : Number.NaN;
  if (!Number.isFinite(n)) return undefined;
  const d = new Date(n);
  if (Number.isNaN(d.getTime())) return undefined;
  const y = d.getUTCFullYear();
  if (y < 1 || y > 9999) return undefined;
  return d.toISOString().slice(0, 10);
}

function linkHref(node: AdfNode): string | undefined {
  if (!Array.isArray(node.marks)) return undefined;
  for (const m of node.marks) {
    if (m && typeof m === 'object' && m.type === 'link') {
      const href = m.attrs?.href;
      if (typeof href === 'string' && href !== '') return href;
    }
  }
  return undefined;
}

function readInline(ctx: Ctx, node: AdfNode, path: NodePath, b: Builder): void {
  switch (node.type) {
    case 'text': {
      if (typeof node.text === 'string') addSpan(b, node.text, path, 'text', linkHref(node));
      return;
    }
    case 'hardBreak':
      addPlain(b, '\n');
      return;
    case 'date': {
      const shown = dateText(attr(node, 'timestamp'));
      if (shown === undefined) report(ctx, 'date', path);
      else addSpan(b, shown, path, 'date');
      return;
    }
    case 'inlineCard': {
      const url = attr(node, 'url');
      if (typeof url === 'string' && url !== '') addSpan(b, url, path, 'card', url);
      else report(ctx, 'inlineCard', path);
      return;
    }
    case 'mention': {
      const t = attr(node, 'text');
      if (typeof t === 'string') addPlain(b, t);
      return;
    }
    case 'emoji': {
      const t = attr(node, 'text') ?? attr(node, 'shortName');
      if (typeof t === 'string') addPlain(b, t);
      return;
    }
    case 'status': {
      const t = attr(node, 'text');
      if (typeof t === 'string') addPlain(b, t);
      return;
    }
    default:
      report(ctx, node.type, path);
  }
}

function readInlineChildren(ctx: Ctx, node: AdfNode, path: NodePath, b: Builder, depth: number): void {
  if (depth > MAX_DEPTH) {
    report(ctx, node.type, path);
    return;
  }
  const kids = childList(node);
  for (let i = 0; i < kids.length; i++) {
    const c = kids[i];
    if (isNode(c)) readInline(ctx, c, [...path, i], b);
  }
}

function separate(b: Builder, sep: string): void {
  if (b.text !== '' && !/\s$/.test(b.text)) addPlain(b, sep);
}

function pushBlock(
  ctx: Ctx,
  kind: BlockKind,
  b: Builder,
  path: NodePath,
  level?: number,
): void {
  const meaningful = kind === 'tableRow' ? b.text.replace(/[|\s]/g, '') : b.text.trim();
  if (meaningful === '') return;
  const index = ctx.blocks.length;
  if (kind === 'heading') {
    const lv = level ?? 1;
    while (ctx.stack.length > 0 && (ctx.stack[ctx.stack.length - 1] as Heading).level >= lv) ctx.stack.pop();
    const section = currentSection(ctx);
    ctx.blocks.push({ index, kind, level: lv, text: b.text, section, path, spans: b.spans });
    ctx.stack.push({ index, level: lv });
    return;
  }
  ctx.blocks.push({ index, kind, text: b.text, section: currentSection(ctx), path, spans: b.spans });
}

function headingLevel(node: AdfNode): number {
  const n = Number(attr(node, 'level'));
  if (Number.isInteger(n) && n >= 1 && n <= 6) return n;
  return 1;
}

/** Walk the children of a container. Stray inline nodes are grouped into one paragraph. */
function walkChildren(ctx: Ctx, node: AdfNode, path: NodePath, depth: number): void {
  const kids = childList(node);
  let stray: Builder | undefined;
  let strayPath: NodePath = path;
  const flush = (): void => {
    if (stray) pushBlock(ctx, 'paragraph', stray, strayPath);
    stray = undefined;
  };
  for (let i = 0; i < kids.length; i++) {
    const c = kids[i];
    if (!isNode(c)) continue;
    const p = [...path, i];
    if (INLINE_TYPES.has(c.type) && !NOT_READ_TYPES.has(c.type)) {
      if (!stray) {
        stray = newBuilder();
        strayPath = p;
      }
      readInline(ctx, c, p, stray);
      continue;
    }
    flush();
    walkBlock(ctx, c, p, depth + 1);
  }
  flush();
}

/** Block made of own paragraphs and inline nodes. Everything else is returned for a normal walk. */
function readItem(
  ctx: Ctx,
  node: AdfNode,
  path: NodePath,
  depth: number,
): { b: Builder; others: { node: AdfNode; path: NodePath }[] } {
  const b = newBuilder();
  const others: { node: AdfNode; path: NodePath }[] = [];
  const kids = childList(node);
  for (let i = 0; i < kids.length; i++) {
    const c = kids[i];
    if (!isNode(c)) continue;
    const p = [...path, i];
    if (c.type === 'paragraph') {
      separate(b, '\n');
      readInlineChildren(ctx, c, p, b, depth + 1);
    } else if (INLINE_TYPES.has(c.type) && !NOT_READ_TYPES.has(c.type)) {
      readInline(ctx, c, p, b);
    } else {
      others.push({ node: c, path: p });
    }
  }
  return { b, others };
}

function walkItem(ctx: Ctx, node: AdfNode, path: NodePath, depth: number): void {
  const { b, others } = readItem(ctx, node, path, depth);
  pushBlock(ctx, 'listItem', b, path);
  for (const o of others) walkBlock(ctx, o.node, o.path, depth + 1);
}

function walkRow(ctx: Ctx, node: AdfNode, path: NodePath, depth: number): void {
  const b = newBuilder();
  const deferred: { node: AdfNode; path: NodePath }[] = [];
  const kids = childList(node);
  let cellNo = 0;
  for (let i = 0; i < kids.length; i++) {
    const cell = kids[i];
    if (!isNode(cell)) continue;
    const cp = [...path, i];
    if (cell.type !== 'tableCell' && cell.type !== 'tableHeader') {
      deferred.push({ node: cell, path: cp });
      continue;
    }
    if (cellNo > 0) addPlain(b, ' | ');
    cellNo++;
    const cellStart = b.text.length;
    const inner = childList(cell);
    for (let j = 0; j < inner.length; j++) {
      const c = inner[j];
      if (!isNode(c)) continue;
      const p = [...cp, j];
      if (c.type === 'paragraph' || c.type === 'heading') {
        if (b.text.length > cellStart) separate(b, '\n');
        readInlineChildren(ctx, c, p, b, depth + 2);
      } else if (c.type === 'codeBlock') {
        if (b.text.length > cellStart) separate(b, '\n');
        readInlineChildren(ctx, c, p, b, depth + 2);
      } else if (INLINE_TYPES.has(c.type) && !NOT_READ_TYPES.has(c.type)) {
        readInline(ctx, c, p, b);
      } else {
        deferred.push({ node: c, path: p });
      }
    }
  }
  pushBlock(ctx, 'tableRow', b, path);
  for (const d of deferred) walkBlock(ctx, d.node, d.path, depth + 1);
}

function walkBlock(ctx: Ctx, node: AdfNode, path: NodePath, depth: number): void {
  if (depth > MAX_DEPTH) {
    report(ctx, node.type, path);
    return;
  }
  const type = node.type;
  if (type === 'paragraph' || type === 'caption') {
    const b = newBuilder();
    readInlineChildren(ctx, node, path, b, depth);
    pushBlock(ctx, 'paragraph', b, path);
    return;
  }
  if (type === 'heading') {
    const b = newBuilder();
    readInlineChildren(ctx, node, path, b, depth);
    pushBlock(ctx, 'heading', b, path, headingLevel(node));
    return;
  }
  if (type === 'codeBlock') {
    const b = newBuilder();
    readInlineChildren(ctx, node, path, b, depth);
    pushBlock(ctx, 'code', b, path);
    return;
  }
  if (ITEM_TYPES.has(type)) {
    walkItem(ctx, node, path, depth);
    return;
  }
  if (type === 'tableRow') {
    walkRow(ctx, node, path, depth);
    return;
  }
  if (type === 'blockCard' || type === 'embedCard') {
    const url = attr(node, 'url');
    if (typeof url === 'string' && url !== '') {
      const b = newBuilder();
      addSpan(b, url, path, 'card', url);
      pushBlock(ctx, 'paragraph', b, path);
    } else {
      report(ctx, type, path);
    }
    return;
  }
  if (type === 'bodiedExtension') {
    report(ctx, type, path);
    walkChildren(ctx, node, path, depth);
    return;
  }
  if (type === 'rule') return;
  if (type === 'mediaSingle') {
    report(ctx, type, path);
    const kids = childList(node);
    for (let i = 0; i < kids.length; i++) {
      const c = kids[i];
      if (isNode(c) && c.type === 'caption') walkBlock(ctx, c, [...path, i], depth + 1);
    }
    return;
  }
  if (type === 'expand' || type === 'nestedExpand') {
    // The title is read by people, but it is an attribute: a paragraph with no span, so no fix.
    const title = attr(node, 'title');
    if (typeof title === 'string' && title.trim() !== '') {
      const b = newBuilder();
      addPlain(b, title);
      pushBlock(ctx, 'paragraph', b, path);
    }
    walkChildren(ctx, node, path, depth);
    return;
  }
  if (CONTAINER_TYPES.has(type)) {
    walkChildren(ctx, node, path, depth);
    return;
  }
  if (INLINE_TYPES.has(type) && !NOT_READ_TYPES.has(type)) {
    const b = newBuilder();
    readInline(ctx, node, path, b);
    pushBlock(ctx, 'paragraph', b, path);
    return;
  }
  // NOT_READ_TYPES and anything unknown.
  report(ctx, type, path);
}

export function flatten(adf: AdfNode): FlatDoc {
  const ctx: Ctx = { blocks: [], notChecked: [], stack: [] };
  try {
    if (isNode(adf)) {
      if (adf.type === 'doc') walkChildren(ctx, adf, [], 0);
      else walkBlock(ctx, adf, [], 0);
    }
  } catch {
    // Malformed input must never throw. Keep what was read so far.
  }
  return { blocks: ctx.blocks, notChecked: ctx.notChecked };
}
