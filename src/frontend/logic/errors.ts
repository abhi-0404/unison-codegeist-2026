import type { ErrorCode } from '../../app/contract';

export type NextStep = 'retry' | 'recheck' | 'edit' | 'none';

export type NoticeTone = 'error' | 'warning' | 'information';

export interface ErrorCopy {
  title: string;
  tone: NoticeTone;
  body: string;
  /** What the person should do next. The screen turns this into a button. */
  next: NextStep;
  /** True when the resolver message adds something the person can use. */
  showMessage: boolean;
}

const COPY: Record<ErrorCode, ErrorCopy> = {
  NOT_FOUND: {
    title: 'Page not found, or you cannot open it',
    tone: 'warning',
    body: 'Unison cannot tell a missing page from one you have no permission to view. Check the link or ID, or ask the page owner for access.',
    next: 'edit',
    showMessage: false,
  },
  BAD_INPUT: {
    title: 'Check what you entered',
    tone: 'warning',
    body: 'Unison could not use the details you gave. Fix them and try again.',
    next: 'edit',
    showMessage: true,
  },
  ALREADY_LINKED: {
    title: 'These pages are already linked',
    tone: 'information',
    body: 'Open the Unison panel on either page to see the comparison. To change the link, remove the existing one first.',
    next: 'none',
    showMessage: false,
  },
  PAGE_CHANGED: {
    title: 'A page changed after this check',
    tone: 'warning',
    body: 'Someone saved a newer version of one of the pages. Nothing was changed. Check again so you work from what the pages say now.',
    next: 'recheck',
    showMessage: false,
  },
  NO_WRITE_ACCESS: {
    title: 'You cannot edit this page',
    tone: 'warning',
    body: 'Nothing was changed. Ask someone who can edit the page to make the change, or ask for edit permission.',
    next: 'none',
    showMessage: true,
  },
  FIX_NOT_SAFE: {
    title: 'Unison cannot change this one safely',
    tone: 'warning',
    body: 'The replacement could alter more than the one fact. Nothing was changed. Edit the page by hand, then check again.',
    next: 'none',
    showMessage: true,
  },
  MAYBE_SAVED: {
    title: 'The change may have been saved',
    tone: 'warning',
    body: 'Unison could not confirm the write. Open the page and look, or check again, before you try once more.',
    next: 'recheck',
    showMessage: false,
  },
  BUSY: {
    title: 'Another change is still running',
    tone: 'information',
    body: 'Unison is still creating or removing sample pages. Nothing was changed. Wait a moment, then try again.',
    next: 'retry',
    showMessage: false,
  },
  TEMPORARY: {
    title: 'Unison could not finish that',
    tone: 'error',
    body: 'This is usually brief. Nothing was changed. Try again in a moment.',
    next: 'retry',
    showMessage: false,
  },
};

export function errorCopy(code: ErrorCode): ErrorCopy {
  return COPY[code];
}

export function retryLabel(next: NextStep): string | null {
  switch (next) {
    case 'retry':
      return 'Try again';
    case 'recheck':
      return 'Check again';
    default:
      return null;
  }
}

export const ALL_ERROR_CODES: readonly ErrorCode[] = Object.keys(COPY) as ErrorCode[];
