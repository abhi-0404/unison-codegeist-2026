/** Builders for frontend tests. Test data only: nothing here ships in the app. */
import type { Counts, FindingView, LinkedSet, Member, PageRef, PairSummary, Quote } from '../../src/app/contract';
import type { Lang, Verdict } from '../../src/engine/types';

export function counts(over: Partial<Counts> = {}): Counts {
  return { agrees: 0, differs: 0, missing: 0, extra: 0, cannotTell: 0, ...over };
}

export function quote(context: string, fact: string, section: string[] = []): Quote {
  const start = context.indexOf(fact);
  return { quote: fact, context, start, end: start + fact.length, section };
}

export function finding(verdict: Verdict, key: string, over: Partial<FindingView> = {}): FindingView {
  return { key, verdict, type: 'duration', fixable: false, ...over };
}

export function pageRef(id: string, lang: Lang, title = `Page ${id}`): PageRef {
  return { id, title, lang, version: 3, url: `https://example.test/wiki/pages/${id}` };
}

export function okMember(id: string, lang: Lang, title = `Page ${id}`, role: 'source' | 'translation' = 'translation'): Member {
  return { access: 'ok', role, page: pageRef(id, lang, title) };
}

export function hiddenMember(lang: Lang, role: 'source' | 'translation' = 'translation'): Member {
  return { access: 'hidden', role, lang };
}

export function pair(target: Member, over: Partial<PairSummary> = {}): PairSummary {
  return {
    sourceId: 's1',
    targetId: target.access === 'ok' ? target.page.id : 'hidden',
    target,
    stale: false,
    ...over,
  };
}

export function set(title: string, pairs: PairSummary[], sample = false): LinkedSet {
  return { source: okMember('s1', 'en', title, 'source'), pairs, sample };
}
