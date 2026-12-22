import type { AdfNode } from '../../src/engine/types';

/**
 * Builds an ADF document from a small text format, for test pages only.
 * '# ' heading, '- ' bullet, '| a | b |' table row, '[text](url)' link, anything else is a paragraph.
 */
export function page(markup: string): AdfNode {
  const content: AdfNode[] = [];
  for (const raw of markup.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const last = content.at(-1);
    const heading = /^(#{1,6}) (.*)$/.exec(line);
    if (heading) {
      content.push({ type: 'heading', attrs: { level: heading[1]!.length }, content: inline(heading[2]!) });
    } else if (line.startsWith('- ')) {
      const item: AdfNode = { type: 'listItem', content: [paragraph(line.slice(2))] };
      if (last?.type === 'bulletList') last.content!.push(item);
      else content.push({ type: 'bulletList', content: [item] });
    } else if (line.startsWith('|')) {
      const cells = line.slice(1, -1).split('|').map((c) => c.trim());
      const row: AdfNode = {
        type: 'tableRow',
        content: cells.map((c) => ({ type: 'tableCell', content: [paragraph(c)] })),
      };
      if (last?.type === 'table') last.content!.push(row);
      else content.push({ type: 'table', content: [row] });
    } else {
      content.push(paragraph(line));
    }
  }
  return { type: 'doc', version: 1, content };
}

function paragraph(text: string): AdfNode {
  return { type: 'paragraph', content: inline(text) };
}

function inline(text: string): AdfNode[] {
  const nodes: AdfNode[] = [];
  let from = 0;
  for (const m of text.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)) {
    if (m.index > from) nodes.push({ type: 'text', text: text.slice(from, m.index) });
    nodes.push({ type: 'text', text: m[1]!, marks: [{ type: 'link', attrs: { href: m[2]! } }] });
    from = m.index + m[0].length;
  }
  if (from < text.length) nodes.push({ type: 'text', text: text.slice(from) });
  return nodes;
}
