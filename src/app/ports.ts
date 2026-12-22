/**
 * Everything the service needs from the outside world. The Forge implementations are in forge-ports.ts,
 * the tests use in-memory fakes. Nothing here imports Forge.
 */
import type { AdfNode } from '../engine/types';
import type { SpaceOption } from './contract';

export type PortErrorKind =
  /** Missing page, or a page the caller may not open. The two are not told apart. */
  | 'NOT_FOUND'
  /** A newer version exists, or the title is taken. */
  | 'CONFLICT'
  /** The caller may read but not write. */
  | 'FORBIDDEN'
  /** Rate limit, timeout or a server error. Worth a retry. */
  | 'TEMPORARY';

export class PortError extends Error {
  readonly kind: PortErrorKind;
  constructor(kind: PortErrorKind, message: string) {
    super(message);
    this.name = 'PortError';
    this.kind = kind;
  }
}

export interface RemoteVersion {
  number: number;
  createdAt: string;
  authorId?: string;
}

export interface RemotePage {
  id: string;
  title: string;
  spaceId: string;
  parentId?: string;
  version: RemoteVersion;
  /** Absolute or site-relative address of the page. */
  url: string;
  /** Present only when the body was requested. */
  adf?: AdfNode;
}

export interface CreatePageInput {
  spaceId: string;
  title: string;
  parentId?: string;
  adf: AdfNode;
}

export interface UpdatePageInput {
  id: string;
  title: string;
  adf: AdfNode;
  /** Current version plus one. */
  versionNumber: number;
  message: string;
}

export interface ConfluencePort {
  /** One page, or undefined when it is missing or hidden. Version 'undefined' means the current one. */
  getPage(id: string, version?: number): Promise<RemotePage | undefined>;
  /** Several pages in one call. Pages that are missing or hidden are left out. */
  getPages(ids: string[], withBody: boolean): Promise<RemotePage[]>;
  /** Newest first, at most `limit` entries. */
  listVersions(id: string, limit: number): Promise<RemoteVersion[]>;
  createPage(input: CreatePageInput): Promise<RemotePage>;
  updatePage(input: UpdatePageInput): Promise<RemotePage>;
  deletePage(id: string): Promise<void>;
  listSpaces(): Promise<SpaceOption[]>;
  /**
   * True when this identity may edit the page. False when it can only read it, and also when the page is
   * missing or hidden. A failed lookup throws: it is never read as "may edit" or "may not edit".
   */
  canEdit(id: string): Promise<boolean>;
}

export interface StoreOp {
  set?: { key: string; value: unknown }[];
  delete?: string[];
}

export interface StorePort {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  /** Writes only when the key is free. Returns false when it already exists. */
  setIfAbsent(key: string, value: unknown): Promise<boolean>;
  delete(key: string): Promise<void>;
  /**
   * Writes the value and returns what was there before, in one atomic step. Undefined when the key was free.
   * Lets two callers that both saw a stale lock find out which of them replaced it.
   */
  swap<T>(key: string, value: unknown): Promise<T | undefined>;
  /** All or nothing, at most 25 operations. */
  transact(op: StoreOp): Promise<void>;
  /** Every key that begins with the prefix, in key order. */
  list<T>(prefix: string): Promise<{ key: string; value: T }[]>;
}

/** A job for the worker. IDs and a version hint only, never page content. */
export interface CheckJob {
  sourceId: string;
  targetId: string;
  /** The page whose edit started the job, and its version in the event. Both optional. */
  pageId?: string;
  version?: number;
}

export interface QueuePort {
  push(jobs: CheckJob[]): Promise<void>;
}

export interface Ports {
  /** Reads and writes as the person who is using the app. */
  user: ConfluencePort;
  /** Reads and writes as the app. Used by background work only. */
  app: ConfluencePort;
  store: StorePort;
  queue: QueuePort;
  now(): Date;
  /** Atlassian account ID of the person, when there is one. */
  accountId?: string;
  /** Waits. Tests replace it. */
  sleep?(ms: number): Promise<void>;
}
