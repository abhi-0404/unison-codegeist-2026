import type { Lang } from '../../engine/types';
import type { Api } from '../../app/contract';
import { isLang } from './languages';

export type PageRole = 'source' | 'translation';

export interface LinkForm {
  /** What the page being viewed is. */
  role: PageRole;
  thisLang: string;
  thisRegion: string;
  otherRef: string;
  otherLang: string;
  otherRegion: string;
}

export interface LinkErrors {
  otherRef?: string;
  thisLang?: string;
  otherLang?: string;
}

/** The numeric ID in a page ID or a Confluence page URL, when there is one. */
export function pageIdIn(ref: string): string | null {
  const text = ref.trim();
  if (/^\d+$/.test(text)) return text;
  const match = /\/pages\/(\d+)(?:[/?#]|$)/.exec(text);
  return match ? (match[1] ?? null) : null;
}

export function validateLinkForm(form: LinkForm, currentPageId: string): LinkErrors {
  const errors: LinkErrors = {};
  const ref = form.otherRef.trim();
  if (ref === '') {
    errors.otherRef = 'Enter the link or ID of the other page.';
  } else if (/\s/.test(ref)) {
    errors.otherRef = 'A page link or ID has no spaces in it.';
  } else if (pageIdIn(ref) === currentPageId) {
    errors.otherRef = 'That is this page. Enter the link or ID of the other one.';
  }
  if (!isLang(form.thisLang)) errors.thisLang = 'Choose the language of this page.';
  if (!isLang(form.otherLang)) errors.otherLang = 'Choose the language of the other page.';
  if (!errors.thisLang && !errors.otherLang && form.thisLang === form.otherLang) {
    errors.otherLang = 'Choose two different languages.';
  }
  return errors;
}

export function hasErrors(errors: LinkErrors): boolean {
  return Object.keys(errors).length > 0;
}

/** Builds the resolver request. Call only after validateLinkForm found nothing. */
export function buildLinkRequest(form: LinkForm, currentPageId: string): Api['linkPages']['in'] {
  const here = { ref: currentPageId, lang: form.thisLang as Lang, region: form.thisRegion };
  const there = { ref: form.otherRef.trim(), lang: form.otherLang as Lang, region: form.otherRegion };
  const [source, target] = form.role === 'source' ? [here, there] : [there, here];
  const request: Api['linkPages']['in'] = {
    source: source.ref,
    sourceLang: source.lang,
    target: target.ref,
    targetLang: target.lang,
  };
  if (source.region) request.sourceRegion = source.region;
  if (target.region) request.targetRegion = target.region;
  return request;
}
