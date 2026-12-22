import type { Cause } from '../engine/types';
import type { CauseView, PageRef } from './contract';
import { LANG_NAME } from './pageref';

function sentence(text: string): string {
  const t = text.trim();
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

/** Turns an engine cause into the plain text the screens show. Page values appear only here. */
export function causeView(
  cause: Cause,
  source: PageRef,
  target: PageRef,
  editorOf: (side: 'source' | 'target', version: number) => string | undefined,
): CauseView {
  if (cause.kind === 'always') {
    return {
      kind: 'always',
      summary:
        'The two pages already disagreed on this fact in the first versions that exist for both, so no later edit caused it.',
    };
  }
  if (cause.kind === 'unknown') {
    const note = cause.capped ? ' Only the most recent edits were read.' : '';
    return {
      kind: 'unknown',
      summary: `Unison could not name the edit behind this. ${sentence(cause.reason)}${note}`,
    };
  }
  const edited = cause.side === 'source' ? source : target;
  const other = cause.side === 'source' ? target : source;
  const name = LANG_NAME[edited.lang];
  const otherName = LANG_NAME[other.lang];
  const v = cause.version;
  let summary: string;
  if (cause.before !== undefined && cause.after !== undefined) {
    summary = `${name} changed from ${cause.before} to ${cause.after} in version ${v}. The ${otherName} page was not updated.`;
  } else if (cause.after !== undefined) {
    // The edit introduced the value. Nothing is known about how the pages looked before.
    summary = `Version ${v} of the ${name} page added ${cause.after}. The ${otherName} page does not match it.`;
  } else if (cause.before !== undefined) {
    summary = `Version ${v} of the ${name} page removed ${cause.before}. The ${otherName} page was not updated.`;
  } else {
    summary = `Version ${v} of the ${name} page started the difference. The ${otherName} page was not updated.`;
  }
  const editorId = editorOf(cause.side, v);
  return {
    kind: 'found',
    summary,
    editedPage: edited,
    version: v,
    editedAt: cause.createdAt,
    ...(editorId ? { editorId } : {}),
    ...(cause.before !== undefined ? { before: cause.before } : {}),
    ...(cause.after !== undefined ? { after: cause.after } : {}),
  };
}
