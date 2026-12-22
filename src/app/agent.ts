/**
 * What the three Rovo actions return. All of them only read. Every answer is built after both
 * pages were read as the person who asked (inspectPage and explainFinding do that).
 * Output is compact JSON: exact quotes, verdicts, titles and links, plus the standing note.
 */
import type { Counts, FindingView, PageRef, PairView } from './contract';
import { NEEDS_ACCESS, isNeedsAuth } from './errors';
import { LANG_NAME, parsePageRef } from './pageref';
import type { PageInspection, Service } from './service';

export const NOTE = 'Unison checks facts, not meaning.';
/** Rovo gives up on slow actions, so the history walk gets less time than in the app. */
export const AGENT_CAUSE_BUDGET_MS = 8_000;
const MAX_LISTED = 30;

export interface ActionPayload {
  pageId?: unknown;
  number?: unknown;
  quote?: unknown;
  context?: { confluence?: { contentId?: unknown } };
}

type Json = Record<string, unknown>;

function failure(message: string): Json {
  return { error: message, note: NOTE };
}

/**
 * The service lets the Forge consent error escape. For Rovo and MCP there is no prompt to show, so the
 * answer tells the person what to do. The app identity is never used instead.
 */
export async function orNeedsAccess(run: () => Promise<Json>): Promise<Json> {
  try {
    return await run();
  } catch (error) {
    if (isNeedsAuth(error)) return failure(NEEDS_ACCESS);
    throw error;
  }
}

/** The page to look at: the input if it parses, else the page the person has open. Inputs are not trusted. */
function pageIdOf(payload: ActionPayload): string | undefined {
  for (const candidate of [payload?.pageId, payload?.context?.confluence?.contentId]) {
    if (candidate === undefined || candidate === null || candidate === '') continue;
    try {
      return parsePageRef(String(candidate));
    } catch {
      // Try the next candidate.
    }
  }
  return undefined;
}

function pageJson(ref: PageRef): Json {
  return { id: ref.id, title: ref.title, language: LANG_NAME[ref.lang], version: ref.version, url: ref.url };
}

function statusOf(c: Counts): string {
  if (c.differs + c.missing + c.extra > 0) return 'DIFFERENCES FOUND';
  if (c.cannotTell > 0) return 'NEEDS A PERSON TO DECIDE';
  return 'NO DIFFERENCES FOUND';
}

function findingJson(number: number, view: PairView, f: FindingView): Json {
  return {
    number,
    translationPageId: view.target.id,
    verdict: f.verdict,
    type: f.type,
    ...(f.source ? { sourceQuote: f.source.quote, sourceContext: f.source.context } : {}),
    ...(f.target ? { translationQuote: f.target.quote, translationContext: f.target.context } : {}),
    ...(f.reason ? { reason: f.reason } : {}),
    ...(f.source?.section.length ? { section: f.source.section.join(' > ') } : {}),
    fixAvailableInApp: f.fixable,
  };
}

/** Every problem finding of the pairs, numbered from 1 in a stable order. */
function numbered(views: PairView[]): { number: number; view: PairView; finding: FindingView }[] {
  const out: { number: number; view: PairView; finding: FindingView }[] = [];
  for (const view of views) for (const finding of view.findings) out.push({ number: out.length + 1, view, finding });
  return out;
}

type Inspected = { ok: false; out: Json } | { ok: true; data: Extract<PageInspection, { linked: true }> };

async function inspect(service: Service, payload: ActionPayload): Promise<Inspected> {
  const id = pageIdOf(payload);
  if (!id) return { ok: false, out: failure('No page given. Open a Confluence page, or give a page ID.') };
  const res = await service.inspectPage(id);
  if (!res.ok) return { ok: false, out: failure(res.message) };
  if (!res.data.linked) {
    return {
      ok: false,
      out: {
        linked: false,
        page: res.data.page,
        message: 'This page is not linked to a translation in Unison. A person can link pages in the Unison app.',
        note: NOTE,
      },
    };
  }
  return { ok: true, data: res.data };
}

export async function checkTranslation(service: Service, payload: ActionPayload): Promise<Json> {
  const r = await inspect(service, payload);
  if (!r.ok) return r.out;
  const { page, views, notChecked, hiddenPairs } = r.data;
  return {
    linked: true,
    page: pageJson(page),
    pairs: views.map((v, i) => ({
      source: pageJson(v.source),
      translation: pageJson(v.target),
      status: statusOf(v.counts),
      counts: v.counts,
      checkedAt: v.checkedAt,
      // Node type and count, the stored form. The response stays small however many nodes the page has.
      notChecked: notChecked[i] ?? { source: [], target: [] },
    })),
    ...(hiddenPairs > 0 ? { pairsYouCannotOpen: hiddenPairs } : {}),
    note: NOTE,
  };
}

export async function listMismatches(service: Service, payload: ActionPayload): Promise<Json> {
  const r = await inspect(service, payload);
  if (!r.ok) return r.out;
  const all = numbered(r.data.views);
  const shown = all.slice(0, MAX_LISTED);
  // The counts are complete, the stored list is not: a very long result is cut.
  const total = r.data.views.reduce((n, v) => n + v.counts.differs + v.counts.missing + v.counts.extra + v.counts.cannotTell, 0);
  return {
    linked: true,
    page: pageJson(r.data.page),
    total,
    mismatches: shown.map((x) => findingJson(x.number, x.view, x.finding)),
    ...(total > shown.length ? { notShown: total - shown.length } : {}),
    ...(r.data.hiddenPairs > 0 ? { pairsYouCannotOpen: r.data.hiddenPairs } : {}),
    howToFix: 'Fixes are applied by a person in the Unison app. Agents do not change pages.',
    note: NOTE,
  };
}

export async function explainMismatch(service: Service, payload: ActionPayload): Promise<Json> {
  const number = typeof payload?.number === 'number' ? payload.number : Number(payload?.number);
  if (!Number.isInteger(number) || number < 1) {
    return failure('Give the number of a mismatch from list-mismatches.');
  }
  const r = await inspect(service, payload);
  if (!r.ok) return r.out;
  const item = numbered(r.data.views).find((x) => x.number === number);
  if (!item) return failure('There is no mismatch with that number. Run list-mismatches again.');
  const { view, finding } = item;
  if (typeof payload.quote === 'string' && payload.quote !== '') {
    const quotes = [finding.source?.quote, finding.target?.quote];
    if (!quotes.includes(payload.quote)) {
      return failure('The pages have changed since the list was made. Run list-mismatches again.');
    }
  }
  const cause = await service.explainFinding(
    {
      sourceId: view.source.id,
      targetId: view.target.id,
      key: finding.key,
      sourceVersion: view.source.version,
      targetVersion: view.target.version,
    },
    AGENT_CAUSE_BUDGET_MS,
  );
  if (!cause.ok) return failure(cause.message);
  return {
    ...findingJson(number, view, finding),
    cause: {
      kind: cause.data.kind,
      summary: cause.data.summary,
      ...(cause.data.version !== undefined ? { version: cause.data.version } : {}),
      ...(cause.data.editedAt ? { editedAt: cause.data.editedAt } : {}),
      ...(cause.data.editedPage ? { editedPage: cause.data.editedPage.title, editedPageUrl: cause.data.editedPage.url } : {}),
      ...(cause.data.before !== undefined ? { before: cause.data.before } : {}),
      ...(cause.data.after !== undefined ? { after: cause.data.after } : {}),
    },
    source: pageJson(view.source),
    translation: pageJson(view.target),
    note: NOTE,
  };
}
