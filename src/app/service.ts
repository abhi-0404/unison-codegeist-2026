/**
 * All logic of the Unison backend. Everything outside the process comes in through Ports,
 * so the tests run it with in-memory fakes.
 *
 * Rules that hold in every function below:
 *  1. A request from a person reads BOTH pages as that person first. If either page is not
 *     readable the answer is NOT_FOUND or a hidden member, never a title, value or count.
 *  2. Nothing is written to a page unless a person previewed it: versions are compared, the fix is
 *     recomputed here, the write is version checked and the saved page is read back.
 *  3. Background code (trigger and worker) uses the app identity and only stores results. Stored
 *     results are filtered by what the viewer can open on every read.
 */
import type { AdfNode, Finding, PageHistory, SuggestedFix, VersionInfo } from '../engine/types';
import type {
  Api,
  CauseView,
  FixPreview,
  FixResult,
  LinkedSet,
  Member,
  PageRef,
  PageView,
  PairSummary,
  PairView,
  Quote,
  Result,
  SpaceOption,
} from './contract';
import { causeView } from './cause-text';
import { realEngine, holdsFix } from './engine';
import type { Engine } from './engine';
import { AppError, NOT_FOUND_TEXT, guard, isNeedsAuth } from './errors';
import { LANG_NAME, adfText, cleanRegion, guessLang, isLang, parsePageRef } from './pageref';
import { PortError } from './ports';
import type { CheckJob, ConfluencePort, Ports, RemotePage } from './ports';
import { SAMPLE_SUFFIX, sampleContent } from './sample';
import { MAX_TRANSLATIONS, SAMPLE_LOCK_STALE_MS, isPageId, keys, memberIds } from './store';
import type { FixLogEntry, Locale, PageLink, SampleLock, SampleRecord, SetRecord } from './store';
import { RESULT_REV, buildStored, findByKey, quoteFor, toPairView } from './views';
import type { NotCheckedCount } from './views';
import type { StoredResult } from './views';

/** Most versions of each page that are listed for the cause. Must be larger than CAUSE_MAX_STATES. */
export const VERSION_LIST_LIMIT = 50;
export const CAUSE_MAX_STATES = 30;
/** The cause lookup stops reading history after this long, so the whole call stays under about 20 s. */
export const CAUSE_BUDGET_MS = 14_000;
const READ_BACK_WAITS = [0, 300, 700, 1500];
const MAX_SETS_IN_OVERVIEW = 100;

export type PageInspection =
  | { linked: false; page: { id: string; title: string } }
  | {
      linked: true;
      page: PageRef;
      views: PairView[];
      /** Per view, the stored form: node type and count, so the true size is kept. */
      notChecked: { source: NotCheckedCount[]; target: NotCheckedCount[] }[];
      hiddenPairs: number;
    };

export type JobOutcome = 'done' | 'skipped' | 'missing' | 'retry';

interface PairCtx {
  rec: SetRecord;
  sourceLoc: Locale;
  targetLoc: Locale;
  source: RemotePage;
  target: RemotePage;
}

type In<K extends keyof Api> = Api[K]['in'];

function notFound(): AppError {
  return new AppError('NOT_FOUND', NOT_FOUND_TEXT);
}

function requireId(value: unknown): string {
  if (!isPageId(value)) throw new AppError('BAD_INPUT', 'That is not a page ID.');
  return value;
}

function requireVersion(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new AppError('BAD_INPUT', 'That is not a page version.');
  }
  return value;
}

function pageRef(page: RemotePage, loc: Locale): PageRef {
  return {
    id: page.id,
    title: page.title,
    lang: loc.lang,
    ...(loc.region ? { region: loc.region } : {}),
    version: page.version.number,
    url: page.url,
  };
}

function isCurrent(stored: StoredResult, source: RemotePage, target: RemotePage): boolean {
  return (
    stored.rev === RESULT_REV &&
    stored.sourceVersion === source.version.number &&
    stored.targetVersion === target.version.number
  );
}

function isNewer(a: StoredResult, b: StoredResult): boolean {
  return (
    a.sourceVersion >= b.sourceVersion &&
    a.targetVersion >= b.targetVersion &&
    (a.sourceVersion > b.sourceVersion || a.targetVersion > b.targetVersion)
  );
}

export function createService(ports: Ports, engine: Engine = realEngine) {
  const { user, app, store } = ports;
  const sleep = ports.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  // ---------- reading ----------

  async function readAs(port: ConfluencePort, ids: string[], withBody: boolean): Promise<Map<string, RemotePage>> {
    const unique = [...new Set(ids)];
    const pages = await port.getPages(unique, withBody);
    const map = new Map<string, RemotePage>();
    for (const page of pages) if (unique.includes(page.id)) map.set(page.id, page);
    return map;
  }

  /** True or false, or undefined when the lookup failed. Only the consent error escapes. For hints on screen, never for a decision. */
  async function editHint(id: string): Promise<boolean | undefined> {
    try {
      return await user.canEdit(id);
    } catch (error) {
      if (isNeedsAuth(error)) throw error;
      return undefined;
    }
  }

  async function loadSet(sourceId: string): Promise<SetRecord | undefined> {
    return store.get<SetRecord>(keys.set(sourceId));
  }

  /** Reads both pages as the person, then checks that the pair is linked. */
  async function readPair(sourceId: string, targetId: string, withBody: boolean): Promise<PairCtx> {
    requireId(sourceId);
    requireId(targetId);
    if (sourceId === targetId) throw new AppError('BAD_INPUT', 'Choose two different pages.');
    const pages = await readAs(user, [sourceId, targetId], withBody);
    const source = pages.get(sourceId);
    const target = pages.get(targetId);
    if (!source || !target) throw notFound();
    const rec = await loadSet(sourceId);
    const t = rec?.translations.find((x) => x.pageId === targetId);
    if (!rec || !t) throw notFound();
    if (withBody && (!source.adf || !target.adf)) throw new PortError('TEMPORARY', 'A page came back without its body.');
    return { rec, sourceLoc: rec.source, targetLoc: { lang: t.lang, ...(t.region ? { region: t.region } : {}) }, source, target };
  }

  function analyse(ctx: PairCtx) {
    try {
      return engine.analyse(ctx.source.adf as AdfNode, ctx.target.adf as AdfNode, ctx.sourceLoc, ctx.targetLoc);
    } catch {
      throw new AppError('TEMPORARY', 'Unison could not read the content of these pages.');
    }
  }

  // ---------- stored results ----------

  async function storeResult(stored: StoredResult): Promise<void> {
    const key = keys.result(stored.sourceId, stored.targetId);
    const existing = await store.get<StoredResult>(key);
    if (existing && isNewer(existing, stored)) return;
    await store.set(key, stored);
  }

  function storedFrom(ctx: PairCtx, analysis: ReturnType<typeof analyse>): StoredResult {
    return buildStored(
      engine,
      analysis,
      ctx.targetLoc,
      {
        sourceId: ctx.source.id,
        targetId: ctx.target.id,
        sourceVersion: ctx.source.version.number,
        targetVersion: ctx.target.version.number,
      },
      ports.now().toISOString(),
    );
  }

  /** Runs the engine on two pages and stores the result. */
  async function checkAndStore(ctx: PairCtx, known?: ReturnType<typeof analyse>): Promise<StoredResult> {
    const stored = storedFrom(ctx, known ?? analyse(ctx));
    await storeResult(stored);
    return stored;
  }

  async function storedOf(ctx: PairCtx): Promise<StoredResult> {
    const existing = await store.get<StoredResult>(keys.result(ctx.source.id, ctx.target.id));
    return existing && isCurrent(existing, ctx.source, ctx.target) ? existing : await checkAndStore(ctx);
  }

  async function pairViewOf(ctx: PairCtx): Promise<PairView> {
    const stored = await storedOf(ctx);
    return toPairView(stored, pageRef(ctx.source, ctx.sourceLoc), pageRef(ctx.target, ctx.targetLoc));
  }

  // ---------- views of a set ----------

  function memberOf(rec: SetRecord, pageId: string, pages: Map<string, RemotePage>): Member {
    const isSource = pageId === rec.sourceId;
    const loc = isSource ? rec.source : rec.translations.find((t) => t.pageId === pageId);
    const role = isSource ? 'source' : 'translation';
    const page = pages.get(pageId);
    if (!page || !loc) return { access: 'hidden', role, lang: loc?.lang ?? rec.source.lang };
    return { access: 'ok', role, page: pageRef(page, loc) };
  }

  /** Stored counts are shown only for pairs where the person can open both pages. */
  async function linkedSetView(rec: SetRecord, pages: Map<string, RemotePage>): Promise<LinkedSet> {
    const source = memberOf(rec, rec.sourceId, pages);
    const sourcePage = pages.get(rec.sourceId);
    const pairs = await Promise.all(
      rec.translations.map(async (t): Promise<PairSummary> => {
        const targetPage = pages.get(t.pageId);
        // The ID of a page the person cannot open is never sent: not even to name a row.
        const summary: PairSummary = {
          ...(sourcePage ? { sourceId: rec.sourceId } : {}),
          ...(targetPage ? { targetId: t.pageId } : {}),
          target: memberOf(rec, t.pageId, pages),
          stale: false,
        };
        if (!sourcePage || !targetPage) return summary;
        const stored = await store.get<StoredResult>(keys.result(rec.sourceId, t.pageId));
        if (!stored) return summary;
        summary.counts = stored.counts;
        summary.checkedAt = stored.checkedAt;
        summary.stale = !isCurrent(stored, sourcePage, targetPage);
        return summary;
      }),
    );
    return { source, pairs, sample: rec.sample };
  }

  // ---------- page view ----------

  async function getPageView(input: In<'getPageView'>): Promise<PageView> {
    const id = requireId(input?.pageId);
    const link = await store.get<PageLink>(keys.page(id));
    const rec = link ? await loadSet(link.sourceId) : undefined;
    if (!rec) {
      const page = (await readAs(user, [id], true)).get(id);
      if (!page) throw notFound();
      const guessed = page.adf ? guessLang(adfText(page.adf)) : undefined;
      const canEdit = await editHint(id);
      return {
        state: 'unlinked',
        page: {
          id,
          title: page.title,
          ...(guessed ? { guessedLang: guessed } : {}),
          ...(canEdit === undefined ? {} : { canEdit }),
        },
      };
    }
    const pages = await readAs(user, memberIds(rec), false);
    if (!pages.has(id)) throw notFound();
    return { state: 'linked', currentPageId: id, set: await linkedSetView(rec, pages) };
  }

  // ---------- linking ----------

  async function releaseClaims(ids: string[]): Promise<void> {
    for (const id of ids) {
      try {
        await store.delete(keys.page(id));
      } catch {
        console.warn('unison: could not release a page claim');
      }
    }
  }

  async function addTranslation(sourceId: string, target: Locale & { pageId: string }): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const current = await loadSet(sourceId);
      if (!current) throw notFound();
      if (current.translations.some((t) => t.pageId === target.pageId)) return;
      if (current.translations.length >= MAX_TRANSLATIONS) {
        throw new AppError('BAD_INPUT', `A page can have at most ${MAX_TRANSLATIONS} translations.`);
      }
      if (current.source.lang === target.lang || current.translations.some((t) => t.lang === target.lang)) {
        throw new AppError('BAD_INPUT', `There is already a ${LANG_NAME[target.lang]} page in this set.`);
      }
      await store.set(keys.set(sourceId), { ...current, translations: [...current.translations, target] });
      // Plain storage has no conditional write, so confirm that a parallel link did not overwrite ours.
      const check = await loadSet(sourceId);
      if (check?.translations.some((t) => t.pageId === target.pageId)) {
        // An unlink of the last translation may have deleted the set and its claim just before our write.
        // Then the write brought back a set without a claim: remove it and fail cleanly.
        if ((await store.get<PageLink>(keys.page(sourceId))) === undefined) {
          await store.delete(keys.set(sourceId));
          throw new AppError('TEMPORARY', 'Another change happened at the same time. Try again.');
        }
        return;
      }
    }
    throw new AppError('TEMPORARY', 'Another change happened at the same time. Try again.');
  }

  async function linkPages(input: In<'linkPages'>): Promise<LinkedSet> {
    const sourceId = parsePageRef(input?.source);
    const targetId = parsePageRef(input?.target);
    if (sourceId === targetId) throw new AppError('BAD_INPUT', 'Choose two different pages.');
    if (!isLang(input.sourceLang) || !isLang(input.targetLang)) {
      throw new AppError('BAD_INPUT', 'Choose English, German, French or Spanish.');
    }
    if (input.sourceLang === input.targetLang) {
      throw new AppError('BAD_INPUT', 'The two pages need different languages.');
    }
    const sourceRegion = cleanRegion(input.sourceRegion);
    const targetRegion = cleanRegion(input.targetRegion);

    const pages = await readAs(user, [sourceId, targetId], true);
    const sourcePage = pages.get(sourceId);
    const targetPage = pages.get(targetId);
    if (!sourcePage || !targetPage) throw notFound();

    // A link changes what both pages show to everyone (the byline and the checks), so the person needs edit
    // rights on BOTH. A failed lookup stops the link: it is never taken as permission.
    const [mayEditSource, mayEditTarget] = await Promise.all([user.canEdit(sourceId), user.canEdit(targetId)]);
    if (!mayEditSource || !mayEditTarget) {
      throw new AppError(
        'NO_WRITE_ACCESS',
        `You can link pages only when you can edit both of them. You cannot edit ${
          !mayEditSource && !mayEditTarget ? 'either page' : !mayEditSource ? 'the original page' : 'the translation page'
        }.`,
      );
    }

    const [sourceLink, targetLink] = await Promise.all([
      store.get<PageLink>(keys.page(sourceId)),
      store.get<PageLink>(keys.page(targetId)),
    ]);
    if (targetLink) throw new AppError('ALREADY_LINKED', 'The translation page is already linked. A page can belong to one set only.');
    if (sourceLink && sourceLink.sourceId !== sourceId) {
      throw new AppError('ALREADY_LINKED', 'The source page is a translation in another set. Choose that set\'s source page instead.');
    }
    const existing = sourceLink ? await loadSet(sourceId) : undefined;
    if (existing && existing.source.lang !== input.sourceLang) {
      throw new AppError('BAD_INPUT', `That page is already the ${LANG_NAME[existing.source.lang]} source of a set.`);
    }

    const target = { pageId: targetId, lang: input.targetLang, ...(targetRegion ? { region: targetRegion } : {}) };
    // The page claim is the atomic guard: only one request can create page:<id>.
    if (!(await store.setIfAbsent(keys.page(targetId), { sourceId } satisfies PageLink))) {
      throw new AppError('ALREADY_LINKED', 'The translation page was just linked somewhere else.');
    }
    let rec: SetRecord;
    try {
      if (existing) {
        await addTranslation(sourceId, target);
        rec = (await loadSet(sourceId)) as SetRecord;
      } else {
        if (!(await store.setIfAbsent(keys.page(sourceId), { sourceId } satisfies PageLink))) {
          throw new AppError('ALREADY_LINKED', 'The source page was just linked somewhere else.');
        }
        rec = {
          sourceId,
          source: { lang: input.sourceLang, ...(sourceRegion ? { region: sourceRegion } : {}) },
          translations: [target],
          sample: false,
          createdAt: ports.now().toISOString(),
          ...(ports.accountId ? { createdBy: ports.accountId } : {}),
        };
        try {
          await store.set(keys.set(sourceId), rec);
        } catch (error) {
          await releaseClaims([sourceId]);
          throw error;
        }
      }
    } catch (error) {
      await releaseClaims([targetId]);
      throw error;
    }

    // First check right away, so the screen has counts. A failure here does not undo the link.
    try {
      await checkAndStore({
        rec,
        sourceLoc: rec.source,
        targetLoc: target,
        source: sourcePage,
        target: targetPage,
      });
    } catch {
      console.warn('unison: first check after link failed');
    }
    // Read every member as the person, so members they can open are not shown as hidden.
    const all = existing ? await readAs(user, memberIds(rec), false) : pages;
    for (const [id, p] of pages) if (!all.has(id)) all.set(id, p);
    return linkedSetView(rec, all);
  }

  async function unlinkPage(input: In<'unlinkPage'>): Promise<null> {
    const ctx = await readPair(input?.sourceId, input?.targetId, false);
    // Removing a link is allowed with edit rights on either page. Linking needs both, but if unlinking did too, a
    // pair where one page became read-only for everyone who can still reach it could never be taken apart.
    const [mayEditSource, mayEditTarget] = await Promise.all([user.canEdit(ctx.source.id), user.canEdit(ctx.target.id)]);
    if (!mayEditSource && !mayEditTarget) {
      throw new AppError('NO_WRITE_ACCESS', 'You can unlink pages only when you can edit at least one of them.');
    }
    const sourceId = ctx.rec.sourceId;
    const targetId = ctx.target.id;
    for (let attempt = 0; attempt < 3; attempt++) {
      const current = await loadSet(sourceId);
      if (!current) break;
      const rest = current.translations.filter((t) => t.pageId !== targetId);
      if (rest.length === 0) {
        await store.transact({
          delete: [keys.set(sourceId), keys.page(sourceId), keys.page(targetId), keys.result(sourceId, targetId)],
        });
        return null;
      }
      await store.set(keys.set(sourceId), { ...current, translations: rest });
      const check = await loadSet(sourceId);
      if (check && !check.translations.some((t) => t.pageId === targetId)) break;
    }
    await store.transact({ delete: [keys.page(targetId), keys.result(sourceId, targetId)] });
    return null;
  }

  // ---------- checking ----------

  async function checkPair(input: In<'checkPair'>): Promise<PairView> {
    const ctx = await readPair(input?.sourceId, input?.targetId, true);
    return pairViewOf(ctx);
  }

  async function inspectPage(pageId: string): Promise<PageInspection> {
    const id = requireId(pageId);
    const link = await store.get<PageLink>(keys.page(id));
    const rec = link ? await loadSet(link.sourceId) : undefined;
    if (!rec) {
      const page = (await readAs(user, [id], false)).get(id);
      if (!page) throw notFound();
      return { linked: false, page: { id, title: page.title } };
    }
    const pages = await readAs(user, memberIds(rec), true);
    const current = pages.get(id);
    if (!current) throw notFound();
    const shown = id === rec.sourceId ? rec.translations : rec.translations.filter((t) => t.pageId === id);
    const source = pages.get(rec.sourceId);
    const views: PairView[] = [];
    const notChecked: { source: NotCheckedCount[]; target: NotCheckedCount[] }[] = [];
    let hiddenPairs = 0;
    for (const t of shown) {
      const target = pages.get(t.pageId);
      if (!source || !target || !source.adf || !target.adf) {
        hiddenPairs++;
        continue;
      }
      const ctx: PairCtx = {
        rec,
        sourceLoc: rec.source,
        targetLoc: { lang: t.lang, ...(t.region ? { region: t.region } : {}) },
        source,
        target,
      };
      const stored = await storedOf(ctx);
      views.push(toPairView(stored, pageRef(ctx.source, ctx.sourceLoc), pageRef(ctx.target, ctx.targetLoc)));
      notChecked.push(stored.notChecked);
    }
    const currentLoc = id === rec.sourceId ? rec.source : (rec.translations.find((t) => t.pageId === id) as Locale);
    return { linked: true, page: pageRef(current, currentLoc), views, notChecked, hiddenPairs };
  }

  // ---------- cause ----------

  function historyOf(
    page: RemotePage,
    loc: Locale,
    versions: { number: number; createdAt: string; authorId?: string }[],
    deadline: number,
  ): PageHistory {
    const list: VersionInfo[] = versions.map((v) => ({ number: v.number, createdAt: v.createdAt }));
    if (!list.some((v) => v.number === page.version.number)) {
      list.push({ number: page.version.number, createdAt: page.version.createdAt });
    }
    return {
      locale: loc,
      versions: list,
      async load(version: number): Promise<AdfNode> {
        if (version === page.version.number && page.adf) return page.adf;
        if (ports.now().getTime() > deadline) throw new Error('reading the history took too long');
        const old = await user.getPage(page.id, version);
        if (!old?.adf) throw new Error('the version could not be read');
        return old.adf;
      },
    };
  }

  async function explainFinding(input: In<'explainFinding'>, budgetMs = CAUSE_BUDGET_MS): Promise<CauseView> {
    const ctx = await readPair(input?.sourceId, input?.targetId, true);
    assertVersions(ctx, input);
    const analysis = analyse(ctx);
    const finding = findByKey(analysis, String(input.key));
    if (!finding) throw pageChanged();
    if (finding.verdict !== 'DIFFERS' && finding.verdict !== 'MISSING' && finding.verdict !== 'EXTRA') {
      return {
        kind: 'unknown',
        summary: 'Unison names a cause only for facts that differ, are missing or are extra. This one needs a person to decide.',
      };
    }
    const deadline = ports.now().getTime() + budgetMs;
    const [sourceVersions, targetVersions] = await Promise.all([
      user.listVersions(ctx.source.id, VERSION_LIST_LIMIT),
      user.listVersions(ctx.target.id, VERSION_LIST_LIMIT),
    ]);
    const cause = await engine.cause(
      finding,
      historyOf(ctx.source, ctx.sourceLoc, sourceVersions, deadline),
      historyOf(ctx.target, ctx.targetLoc, targetVersions, deadline),
      CAUSE_MAX_STATES,
    );
    return causeView(cause, pageRef(ctx.source, ctx.sourceLoc), pageRef(ctx.target, ctx.targetLoc), (side, version) =>
      (side === 'source' ? sourceVersions : targetVersions).find((v) => v.number === version)?.authorId,
    );
  }

  // ---------- fixes ----------

  function pageChanged(): AppError {
    return new AppError('PAGE_CHANGED', 'A page changed since you looked at it. Check it again before you continue.');
  }

  function assertVersions(ctx: PairCtx, input: { sourceVersion: number; targetVersion: number }): void {
    const sv = requireVersion(input.sourceVersion);
    const tv = requireVersion(input.targetVersion);
    if (ctx.source.version.number !== sv || ctx.target.version.number !== tv) throw pageChanged();
  }

  function notSafe(): AppError {
    return new AppError('FIX_NOT_SAFE', 'Unison cannot make a safe change for this fact. Edit the page yourself.');
  }

  /** Content that Confluence marks as unsupported. Writing the page back through the API may drop or change it. */
  function holdsUnsupported(node: AdfNode): boolean {
    if (/^(?:unsupported|confluenceUnsupported)/.test(node.type)) return true;
    return node.content?.some(holdsUnsupported) ?? false;
  }

  /** Recomputes the finding and its fix from pages the person just read. */
  function recompute(ctx: PairCtx, key: unknown) {
    const analysis = analyse(ctx);
    const finding: Finding | undefined = findByKey(analysis, String(key));
    if (!finding) throw pageChanged();
    const fix = engine.fix(finding, analysis.target, ctx.targetLoc);
    if (!fix || !finding.target || holdsUnsupported(ctx.target.adf as AdfNode)) throw notSafe();
    return { analysis, finding, fix, targetRef: finding.target };
  }

  async function previewFix(input: In<'previewFix'>): Promise<FixPreview> {
    const ctx = await readPair(input?.sourceId, input?.targetId, true);
    assertVersions(ctx, input);
    const { analysis, fix, targetRef } = recompute(ctx, input.key);
    const before = quoteFor(analysis.target, targetRef.blockIndex, targetRef.fact);
    const after: Quote = {
      ...before,
      quote: fix.newText,
      context: before.context.slice(0, before.start) + fix.newText + before.context.slice(before.end),
      end: before.start + fix.newText.length,
    };
    const canEdit = await editHint(ctx.target.id);
    return {
      key: String(input.key),
      sourceVersion: ctx.source.version.number,
      targetVersion: ctx.target.version.number,
      oldText: fix.oldText,
      newText: fix.newText,
      before,
      after,
      ...(canEdit === undefined ? {} : { canEdit }),
    };
  }

  async function readOnce(targetId: string): Promise<RemotePage | undefined> {
    try {
      return await user.getPage(targetId);
    } catch (error) {
      if (isNeedsAuth(error)) throw error;
      return undefined;
    }
  }

  async function readBack(targetId: string, newVersion: number, fix: SuggestedFix) {
    let last: RemotePage | undefined;
    for (const wait of READ_BACK_WAITS) {
      if (wait > 0) await sleep(wait);
      try {
        const page = await user.getPage(targetId);
        if (page?.adf) {
          last = page;
          if (page.version.number >= newVersion && holdsFix(page.adf, fix)) return { page, confirmed: true };
        }
      } catch {
        // A failed read-back means "not confirmed", never "confirmed".
      }
    }
    return { page: last, confirmed: false };
  }

  async function applyFix(input: In<'applyFix'>): Promise<FixResult> {
    if (typeof input?.newText !== 'string' || input.newText === '' || input.newText.length > 500) {
      throw new AppError('BAD_INPUT', 'There is no replacement text.');
    }
    const ctx = await readPair(input.sourceId, input.targetId, true);
    assertVersions(ctx, input);
    const { fix, analysis } = recompute(ctx, input.key);
    // The client never decides what is written: the text must be the one the server computed.
    if (fix.newText !== input.newText) throw notSafe();
    let newAdf: AdfNode;
    try {
      newAdf = engine.applyFix(ctx.target.adf as AdfNode, fix);
    } catch {
      throw notSafe();
    }
    const newVersion = ctx.target.version.number + 1;
    let wroteVersion: number;
    let landed: RemotePage | undefined;
    try {
      const written = await user.updatePage({
        id: ctx.target.id,
        title: ctx.target.title,
        adf: newAdf,
        versionNumber: newVersion,
        message: `Unison: ${fix.oldText} changed to ${fix.newText} to match the ${LANG_NAME[ctx.sourceLoc.lang]} page`,
      });
      wroteVersion = written.version.number;
    } catch (error) {
      // A refusal (conflict, no permission) is certain: nothing was written. A timeout or server error is not:
      // the write may have landed. Read the page once to find out instead of claiming "nothing was changed".
      if (isNeedsAuth(error) || !(error instanceof PortError) || error.kind !== 'TEMPORARY') throw error;
      const now = await readOnce(ctx.target.id);
      if (now?.adf && now.version.number >= newVersion && holdsFix(now.adf, fix)) {
        landed = now;
        wroteVersion = now.version.number;
      } else if (now && now.version.number === ctx.target.version.number) {
        throw error;
      } else {
        throw new AppError('MAYBE_SAVED', 'The change may have been saved. Check again before you try once more.');
      }
    }
    const back = landed ? { page: landed, confirmed: true } : await readBack(ctx.target.id, wroteVersion, fix);
    // Not confirmed: show what was last read, never what was hoped for.
    const target = back.page ?? ctx.target;

    const entry: FixLogEntry = {
      sourceId: ctx.source.id,
      targetId: ctx.target.id,
      at: ports.now().toISOString(),
      ...(ports.accountId ? { by: ports.accountId } : {}),
      findingKey: String(input.key),
      sourceVersion: ctx.source.version.number,
      targetVersion: ctx.target.version.number,
      newVersion: wroteVersion,
      oldText: fix.oldText,
      newText: fix.newText,
      confirmed: back.confirmed,
    };
    // The page is already changed. From here on a failure must not be reported as a failed fix.
    try {
      await store.set(keys.fix(ctx.source.id, entry.at), entry);
    } catch {
      console.warn('unison: could not save the fix log entry');
    }

    // The trigger drops our own write (selfGenerated), so update the stored result here.
    const next: PairCtx = { ...ctx, target };
    let pair: PairView;
    try {
      pair = await pairViewOf(next);
    } catch {
      console.warn('unison: could not store the check after a fix');
      try {
        // Storage is the likely cause: show a fresh check that is not stored.
        pair = toPairView(storedFrom(next, analyse(next)), pageRef(next.source, next.sourceLoc), pageRef(next.target, next.targetLoc));
      } catch {
        // Last resort: the check that was made before the write, with the page as it is now.
        pair = toPairView(storedFrom(ctx, analysis), pageRef(next.source, next.sourceLoc), pageRef(next.target, next.targetLoc));
      }
    }
    return { confirmed: back.confirmed, newVersion: wroteVersion, pair };
  }

  // ---------- overview ----------

  async function getOverview(): Promise<{ sets: LinkedSet[]; hasSample: boolean }> {
    const entries = (await store.list<SetRecord>('set:')).slice(0, MAX_SETS_IN_OVERVIEW);
    const ids = entries.flatMap((e) => memberIds(e.value));
    const pages = ids.length > 0 ? await readAs(user, ids, false) : new Map<string, RemotePage>();
    const sets: LinkedSet[] = [];
    for (const { value: rec } of entries) {
      if (!memberIds(rec).some((id) => pages.has(id))) continue;
      sets.push(await linkedSetView(rec, pages));
    }
    const score = (s: LinkedSet): number =>
      s.pairs.reduce((n, p) => n + (p.counts ? (p.counts.differs + p.counts.missing + p.counts.extra) * 1000 + p.counts.cannotTell : 0), 0);
    sets.sort((a, b) => score(b) - score(a));
    return { sets, hasSample: (await store.get<SampleRecord>(keys.sample)) !== undefined };
  }

  async function listSpaces(): Promise<SpaceOption[]> {
    const spaces = await user.listSpaces();
    return [...spaces].sort((a, b) => a.name.localeCompare(b.name));
  }

  // ---------- sample data ----------

  async function deleteSampleStorage(rec: SampleRecord | undefined): Promise<void> {
    const sourceId = rec?.sourceId;
    if (sourceId) {
      const set = await loadSet(sourceId);
      const ids = set ? memberIds(set) : [sourceId];
      const doomed = [keys.set(sourceId), ...ids.map(keys.page), ...(set?.translations ?? []).map((t) => keys.result(sourceId, t.pageId))];
      for (let i = 0; i < doomed.length; i += 25) await store.transact({ delete: doomed.slice(i, i + 25) });
      for (const entry of await store.list<FixLogEntry>(keys.fixPrefix(sourceId))) await store.delete(entry.key);
    }
    // The claim is only removed when it is still the one of this caller.
    const current = await store.get<SampleRecord>(keys.sample);
    if (!current || current.token === rec?.token) await store.delete(keys.sample);
  }

  function busy(): AppError {
    return new AppError('BUSY', 'Sample pages are being changed right now. Wait a moment, then try again.');
  }

  /** An unreadable timestamp counts as stale, so a damaged lock cannot block the screen for ever. */
  function isStaleLock(lock: SampleLock): boolean {
    const age = ports.now().getTime() - Date.parse(lock?.at);
    return !Number.isFinite(age) || age >= SAMPLE_LOCK_STALE_MS;
  }

  /**
   * One sample change at a time. The lock key is written with setIfAbsent, so only one caller can take it.
   * A lock older than SAMPLE_LOCK_STALE_MS was left by a call that died and is taken over.
   */
  async function acquireSampleLock(status: SampleLock['status']): Promise<SampleLock> {
    const lock: SampleLock = { status, at: ports.now().toISOString(), token: globalThis.crypto.randomUUID() };
    if (await store.setIfAbsent(keys.sampleLock, lock)) return lock;
    const held = await store.get<SampleLock>(keys.sampleLock);
    if (held && !isStaleLock(held)) throw busy();
    // Take over with one atomic swap. It answers with the lock it replaced, so of two callers that both saw the
    // same stale lock only the first finds a stale (or no) lock there; the second finds the first one's fresh lock.
    const previous = await store.swap<SampleLock>(keys.sampleLock, lock);
    if (previous === undefined || isStaleLock(previous)) return lock;
    // A live lock was there after all. Put it back and leave it alone.
    await store.set(keys.sampleLock, previous);
    throw busy();
  }

  async function releaseSampleLock(lock: SampleLock): Promise<void> {
    try {
      const held = await store.get<SampleLock>(keys.sampleLock);
      if (held?.token === lock.token) await store.delete(keys.sampleLock);
    } catch {
      // A lock that stays is taken over once it is stale.
      console.warn('unison: could not release the sample lock');
    }
  }

  async function withSampleLock<T>(status: SampleLock['status'], run: () => Promise<T>): Promise<T> {
    const lock = await acquireSampleLock(status);
    try {
      return await run();
    } finally {
      await releaseSampleLock(lock);
    }
  }

  async function cleanupAfterFailure(rec: SampleRecord): Promise<void> {
    for (const created of [...rec.pages].reverse()) {
      try {
        const page = await user.getPage(created.id);
        if (page && page.title.endsWith(SAMPLE_SUFFIX)) await user.deletePage(page.id);
      } catch {
        console.warn('unison: could not remove a sample page after a failure');
      }
    }
    try {
      await deleteSampleStorage(rec);
    } catch {
      console.warn('unison: could not clean sample storage after a failure');
    }
  }

  async function createSample(input: In<'createSample'>): Promise<LinkedSet> {
    const spaceId = requireId(input?.spaceId);
    const content = sampleContent();
    const record: SampleRecord = {
      token: globalThis.crypto.randomUUID(),
      createdAt: ports.now().toISOString(),
      ...(ports.accountId ? { createdBy: ports.accountId } : {}),
      spaceId,
      pages: [],
    };
    // The record is saved after every page, so a crash halfway still leaves a way to clean up.
    const create = async (title: string, adf: AdfNode, parentId?: string): Promise<RemotePage> => {
      let page: RemotePage;
      try {
        page = await user.createPage({ spaceId, title, adf, ...(parentId ? { parentId } : {}) });
      } catch (error) {
        if (error instanceof PortError && error.kind === 'CONFLICT') {
          throw new AppError('BAD_INPUT', 'A page with a sample title already exists in that space. Choose another space.');
        }
        throw error;
      }
      record.pages.push({ id: page.id, title: page.title });
      await store.set(keys.sample, record);
      return page;
    };
    // The record is the claim: only one caller can create it, the others stop here and delete nothing.
    if (!(await store.setIfAbsent(keys.sample, record))) {
      throw new AppError('BAD_INPUT', 'Sample pages already exist. Remove them before you create new ones.');
    }
    try {
      const parent = await create(content.parent.title, content.parent.adf);
      const en = await create(content.english.title, content.english.adf, parent.id);
      const created = new Map<string, RemotePage>();
      const translations: SetRecord['translations'] = [];
      const make = async (index: number): Promise<void> => {
        const t = content.translations[index];
        if (!t) return;
        const page = await create(t.title, t.adf, parent.id);
        created.set(t.lang, page);
        translations.push({ pageId: page.id, lang: t.lang });
      };
      await make(0);
      // The English edit that German never followed. Its version is what the cause points to.
      await user.updatePage({
        id: en.id,
        title: en.title,
        adf: content.englishEdited,
        versionNumber: en.version.number + 1,
        message: 'Appeal period changed',
      });
      await make(1);
      await make(2);
      record.sourceId = en.id;
      await store.set(keys.sample, record);

      const rec: SetRecord = {
        sourceId: en.id,
        source: { lang: 'en' },
        translations,
        sample: true,
        createdAt: ports.now().toISOString(),
        ...(ports.accountId ? { createdBy: ports.accountId } : {}),
      };
      const claims = memberIds(rec).map((id) => ({ key: keys.page(id), value: { sourceId: en.id } satisfies PageLink }));
      await store.transact({ set: [{ key: keys.set(en.id), value: rec }, ...claims] });

      const pages = await readAs(user, memberIds(rec), true);
      const source = pages.get(en.id);
      if (!source) throw new PortError('TEMPORARY', 'The sample page cannot be read.');
      for (const t of translations) {
        const target = pages.get(t.pageId);
        if (target) await checkAndStore({ rec, sourceLoc: rec.source, targetLoc: t, source, target });
      }
      return await linkedSetView(rec, pages);
    } catch (error) {
      await cleanupAfterFailure(record);
      throw error;
    }
  }

  async function removeSample(): Promise<{ removed: number; left?: number }> {
    const rec = await store.get<SampleRecord>(keys.sample);
    if (!rec) return { removed: 0 };
    let removed = 0;
    // Recorded pages not deleted yet. Shrinks after each delete, so a failure partway keeps an honest record.
    let pending = [...rec.pages];
    const left: { id: string; title: string }[] = [];
    for (const created of [...rec.pages].reverse()) {
      const page = await user.getPage(created.id);
      // Gone or hidden from this person: cannot tell which, so the record stays until the person decides.
      if (!page) {
        left.push(created);
        continue;
      }
      // Renamed or moved: not ours to delete any more.
      if (page.spaceId !== rec.spaceId || !page.title.endsWith(SAMPLE_SUFFIX)) continue;
      await user.deletePage(page.id);
      removed++;
      pending = pending.filter((p) => p.id !== created.id);
      await store.set(keys.sample, { ...rec, pages: pending });
    }
    if (left.length > 0) {
      // Keep the record, with only the pages that were not handled, so the person can retry or forget them.
      await store.set(keys.sample, { ...rec, pages: left.reverse() });
      return { removed, left: left.length };
    }
    await deleteSampleStorage(rec);
    return { removed };
  }

  /** Clears the app's own sample storage and deletes no page. For pages that are gone or cannot be opened. */
  async function forgetSample(): Promise<{ forgotten: number }> {
    const rec = await store.get<SampleRecord>(keys.sample);
    if (!rec) return { forgotten: 0 };
    await deleteSampleStorage(rec);
    return { forgotten: rec.pages.length };
  }

  // ---------- background work ----------

  /** Trigger side: cheap lookup, then queue IDs. */
  async function onPageUpdated(event: {
    content?: { id?: unknown; type?: unknown; status?: unknown; version?: { number?: unknown } };
    selfGenerated?: unknown;
  }): Promise<number> {
    // The manifest filter ignoreSelf works only for Jira events, so our own writes are dropped here.
    // applyFix already stored the new result after its read-back.
    if (event?.selfGenerated === true) return 0;
    const content = event?.content;
    const id = content?.id === undefined ? undefined : String(content.id);
    if (!id || !isPageId(id)) return 0;
    if (content?.type !== undefined && content.type !== 'page') return 0;
    if (content?.status !== undefined && content.status !== 'current') return 0;
    const link = await store.get<PageLink>(keys.page(id));
    if (!link) return 0;
    const rec = await loadSet(link.sourceId);
    if (!rec) return 0;
    const version = typeof content?.version?.number === 'number' ? content.version.number : undefined;
    const targets = id === rec.sourceId ? rec.translations.map((t) => t.pageId) : rec.translations.filter((t) => t.pageId === id).map((t) => t.pageId);
    if (targets.length === 0) return 0;
    const jobs: CheckJob[] = targets.map((targetId) => ({
      sourceId: rec.sourceId,
      targetId,
      pageId: id,
      ...(version !== undefined ? { version } : {}),
    }));
    await ports.queue.push(jobs);
    return jobs.length;
  }

  /** Worker side. Idempotent: a repeated or stale job finds the stored result current and stops. */
  async function runCheckJob(job: CheckJob): Promise<JobOutcome> {
    if (!isPageId(job?.sourceId) || !isPageId(job?.targetId)) return 'skipped';
    const rec = await loadSet(job.sourceId);
    const t = rec?.translations.find((x) => x.pageId === job.targetId);
    if (!rec || !t) return 'skipped';
    const pages = await readAs(app, [job.sourceId, job.targetId], true);
    const source = pages.get(job.sourceId);
    const target = pages.get(job.targetId);
    if (!source || !target) {
      console.warn(`unison: page missing for job ${job.sourceId} ${job.targetId}`);
      return 'missing';
    }
    const hinted = job.pageId ? pages.get(job.pageId) : undefined;
    if (hinted && job.version !== undefined && hinted.version.number < job.version) return 'retry';
    const existing = await store.get<StoredResult>(keys.result(job.sourceId, job.targetId));
    if (existing && isCurrent(existing, source, target)) return 'skipped';
    if (!source.adf || !target.adf) return 'retry';
    await checkAndStore({ rec, sourceLoc: rec.source, targetLoc: { lang: t.lang, ...(t.region ? { region: t.region } : {}) }, source, target });
    return 'done';
  }

  // ---------- byline ----------

  /**
   * Text for the page byline. Never throws. Stored counts describe two pages, so they are shown only for
   * pairs where the viewer can open both. asUser inside dynamicProperties is not documented: when the
   * reads fail for any reason, including a missing consent, the title is the neutral "Unison".
   */
  async function bylineText(pageId: string): Promise<{ title: string; tooltip: string }> {
    const tooltip = 'Unison checks facts, not meaning.';
    const neutral = { title: 'Unison', tooltip };
    try {
      const id = String(pageId);
      const link = isPageId(id) ? await store.get<PageLink>(keys.page(id)) : undefined;
      const rec = link ? await loadSet(link.sourceId) : undefined;
      if (!rec) return { title: 'Link a translation', tooltip };
      let pages: Map<string, RemotePage>;
      try {
        pages = await readAs(user, memberIds(rec), false);
      } catch {
        return neutral;
      }
      const own = id === rec.sourceId ? rec.translations : rec.translations.filter((t) => t.pageId === id);
      const readable = pages.has(rec.sourceId) && pages.has(id) ? own.filter((t) => pages.has(t.pageId)) : [];
      if (readable.length === 0) return neutral;
      const results = (
        await Promise.all(readable.map((t) => store.get<StoredResult>(keys.result(rec.sourceId, t.pageId))))
      ).filter((r): r is StoredResult => r !== undefined);
      // A page changed after the check and the new check is not done yet (or its event was lost): never show the
      // old answer as current.
      const source = pages.get(rec.sourceId) as RemotePage;
      if (results.some((r) => !isCurrent(r, source, pages.get(r.targetId) as RemotePage))) return { title: 'Out of date', tooltip };
      return { title: bylineTitle(readable.length, results, id === rec.sourceId ? undefined : LANG_NAME[rec.source.lang]), tooltip };
    } catch {
      console.warn('unison: byline failed');
      return neutral;
    }
  }

  return {
    getPageView: (input: In<'getPageView'>) => guard('getPageView', () => getPageView(input)),
    linkPages: (input: In<'linkPages'>) => guard('linkPages', () => linkPages(input)),
    unlinkPage: (input: In<'unlinkPage'>) => guard('unlinkPage', () => unlinkPage(input)),
    checkPair: (input: In<'checkPair'>) => guard('checkPair', () => checkPair(input)),
    explainFinding: (input: In<'explainFinding'>, budgetMs?: number) =>
      guard('explainFinding', () => explainFinding(input, budgetMs)),
    previewFix: (input: In<'previewFix'>) => guard('previewFix', () => previewFix(input)),
    applyFix: (input: In<'applyFix'>) => guard('applyFix', () => applyFix(input)),
    getOverview: () => guard('getOverview', () => getOverview()),
    listSpaces: () => guard('listSpaces', () => listSpaces()),
    createSample: (input: In<'createSample'>) => guard('createSample', () => withSampleLock('creating', () => createSample(input))),
    removeSample: () => guard('removeSample', () => withSampleLock('removing', () => removeSample())),
    forgetSample: () => guard('forgetSample', () => withSampleLock('forgetting', () => forgetSample())),
    inspectPage: (pageId: string): Promise<Result<PageInspection>> => guard('inspectPage', () => inspectPage(pageId)),
    onPageUpdated,
    runCheckJob,
    bylineText,
  };
}

export type Service = ReturnType<typeof createService>;

/** Short text for the byline. Counts only, never a value from a page. */
export function bylineTitle(expected: number, results: StoredResult[], sourceName?: string): string {
  if (results.length === 0) return 'Not checked yet';
  const differ = results.reduce((n, r) => n + r.counts.differs + r.counts.missing + r.counts.extra, 0);
  const review = results.reduce((n, r) => n + r.counts.cannotTell, 0);
  if (differ > 0) return differ === 1 ? '1 fact differs' : `${differ} facts differ`;
  if (review > 0) return review === 1 ? '1 fact to review' : `${review} facts to review`;
  if (results.length < expected) return 'Not checked yet';
  if (results.reduce((n, r) => n + r.counts.agrees, 0) === 0) return 'No facts to compare';
  if (sourceName) return `Agrees with ${sourceName}`;
  return `Agrees with ${results.length} ${results.length === 1 ? 'language' : 'languages'}`;
}
