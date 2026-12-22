/**
 * Storage layout (plain KVS, keys under 500 characters, values under 240 KiB):
 *   page:<id>                  { sourceId }            which set a page belongs to
 *   set:<sourceId>             SetRecord               source and its translations
 *   result:<sourceId>:<targetId>  StoredResult         last check of one pair
 *   fix:<sourceId>:<iso time>  FixLogEntry             one applied fix
 *   sample:record              SampleRecord            pages created as sample data
 *   sample:lock                SampleLock              which sample change is running, and since when
 */
import type { Lang } from '../engine/types';

export const MAX_TRANSLATIONS = 3;

export interface Locale {
  lang: Lang;
  region?: string;
}

export interface SetRecord {
  sourceId: string;
  source: Locale;
  translations: (Locale & { pageId: string })[];
  sample: boolean;
  createdAt: string;
  createdBy?: string;
}

export interface PageLink {
  sourceId: string;
}

export interface FixLogEntry {
  sourceId: string;
  targetId: string;
  at: string;
  by?: string;
  findingKey: string;
  sourceVersion: number;
  targetVersion: number;
  newVersion: number;
  oldText: string;
  newText: string;
  confirmed: boolean;
}

export interface SampleRecord {
  /** Random value of the caller that created the record, so cleanup never removes somebody else's. */
  token?: string;
  createdAt: string;
  createdBy?: string;
  spaceId: string;
  /** Pages this app created, in creation order. Only these are ever deleted. */
  pages: { id: string; title: string }[];
  sourceId?: string;
}

/** One sample change at a time: create, remove and forget never run in parallel. */
export interface SampleLock {
  status: 'creating' | 'removing' | 'forgetting';
  /** When the lock was taken. A lock older than SAMPLE_LOCK_STALE_MS belongs to a call that died. */
  at: string;
  /** Random value of the holder, so a late release never removes somebody else's lock. */
  token: string;
}

/** Longer than a resolver can run (25 s), so a live holder is never taken over. */
export const SAMPLE_LOCK_STALE_MS = 120_000;

export const keys = {
  page: (id: string) => `page:${id}`,
  set: (sourceId: string) => `set:${sourceId}`,
  result: (sourceId: string, targetId: string) => `result:${sourceId}:${targetId}`,
  fix: (sourceId: string, iso: string) => `fix:${sourceId}:${iso}`,
  fixPrefix: (sourceId: string) => `fix:${sourceId}:`,
  sample: 'sample:record',
  sampleLock: 'sample:lock',
} as const;

export function isPageId(value: unknown): value is string {
  return typeof value === 'string' && /^\d{1,20}$/.test(value);
}

export function memberIds(rec: SetRecord): string[] {
  return [rec.sourceId, ...rec.translations.map((t) => t.pageId)];
}
