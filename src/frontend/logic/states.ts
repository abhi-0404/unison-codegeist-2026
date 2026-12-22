/**
 * What each screen shows when there is nothing to list, when the person may read but not edit, and while a slow
 * call runs. Pure functions and plain words, so every state is tested without rendering.
 */
import type { CauseView, FixPreview, LinkedSet, PageView, SpaceOption } from '../../app/contract';
import { searchSets, sortSets } from './overview';

// ---------- Home: the overview ----------

export type OverviewState =
  /** Nothing is linked, or everything linked is a page the person cannot open. */
  | { kind: 'empty' }
  /** Sets exist but none matches the search. */
  | { kind: 'no-match' }
  | { kind: 'list'; sets: LinkedSet[] };

export function overviewState(sets: readonly LinkedSet[], query: string): OverviewState {
  if (sets.length === 0) return { kind: 'empty' };
  const shown = sortSets(searchSets(sets, query));
  return shown.length === 0 ? { kind: 'no-match' } : { kind: 'list', sets: shown };
}

export const OVERVIEW_EMPTY = {
  header: 'No linked pages yet',
  description:
    'Open a page, select Unison under its title, and link its translation. Or start with sample pages to see how a result looks. Pages you cannot open are never listed.',
};

export const OVERVIEW_NO_MATCH = {
  header: 'No linked pages match your search',
  description: 'Try part of a page title, or a language such as German.',
};

// ---------- Byline: the dialog on one page ----------

export type BylineState =
  /** The page is not linked and the person may edit it, so the link form is shown. */
  | { kind: 'link-form' }
  /** The page is not linked and the person can only read it: linking would be refused. */
  | { kind: 'read-only' }
  /** Linked, but no translation is linked yet. */
  | { kind: 'no-translations' }
  /** Linked, and the original is a page the person cannot open. */
  | { kind: 'original-hidden' }
  | { kind: 'languages' };

/** `canEdit` undefined means unknown: the form is shown and the server decides. */
export function bylineState(view: PageView): BylineState {
  if (view.state === 'unlinked') return view.page.canEdit === false ? { kind: 'read-only' } : { kind: 'link-form' };
  if (view.set.pairs.length === 0) return view.set.source.access === 'hidden' ? { kind: 'original-hidden' } : { kind: 'no-translations' };
  return { kind: 'languages' };
}

export const READ_ONLY_LINK = {
  title: 'You can read this page but not edit it',
  body: 'Linking a translation changes what this page shows to everyone, so it needs edit permission. Ask someone who can edit the page, or ask for permission.',
};

// ---------- Fix modal ----------

/** False only when the server said the person cannot edit the translation page. */
export function canApply(preview: FixPreview): boolean {
  return preview.canEdit !== false;
}

export function readOnlyFix(language: string): { title: string; body: string } {
  return {
    title: `You cannot edit the ${language} page`,
    body: `You can see the suggested change, but only someone who can edit the ${language} page can apply it. Nothing was changed.`,
  };
}

/** The fix writes the published text, so a draft that somebody has not published yet may be overwritten. */
export const FIX_DRAFT_WARNING = 'Unpublished edits on this page may be lost. Publish them first. The page history keeps the old version.';

/** The first line of the fix preview. A person who cannot edit sees what would change, without a promise to do it. */
export function fixIntro(language: string, readOnly: boolean): string {
  return readOnly
    ? `Unison would replace one fact on the ${language} page.`
    : `Unison will replace one fact on the ${language} page and keep the rest of the published text. The change is not made until you select Apply.`;
}

// ---------- Cause panel ----------

export const CAUSE_LOADING = 'Looking through the page history';
const CAUSE_FALLBACK = 'Unison could not find which edit caused this.';

/** The sentence at the top of the cause panel. Never blank. */
export function causeSummary(cause: CauseView): string {
  const text = cause.summary.trim();
  return text === '' ? CAUSE_FALLBACK : text;
}

// ---------- Sample panel ----------

export type SpacesState = { kind: 'none' } | { kind: 'choose'; options: { label: string; value: string }[] };

export function spacesState(spaces: readonly SpaceOption[]): SpacesState {
  if (spaces.length === 0) return { kind: 'none' };
  return { kind: 'choose', options: spaces.map((s) => ({ label: `${s.name} (${s.key})`, value: s.id })) };
}

export const SAMPLE_NO_SPACES = 'You have no spaces where Unison can create pages. Ask for permission to add pages to a space.';
export const SAMPLE_CREATING = 'Creating the sample pages and checking them. This can take up to half a minute.';
