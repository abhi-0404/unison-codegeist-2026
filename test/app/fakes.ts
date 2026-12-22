/** In-memory ports for the app tests: a fake Confluence site, key-value store and queue. */
import type { AdfNode } from '../../src/engine/types';
import type { SpaceOption } from '../../src/app/contract';
import { PortError } from '../../src/app/ports';
import type {
  CheckJob,
  ConfluencePort,
  CreatePageInput,
  Ports,
  QueuePort,
  RemotePage,
  RemoteVersion,
  StoreOp,
  StorePort,
  UpdatePageInput,
} from '../../src/app/ports';
import { page as pageFromMarkup } from '../dev/markup';

export const page = pageFromMarkup;

interface StoredVersion extends RemoteVersion {
  adf: AdfNode;
  message?: string;
}

interface FakePage {
  id: string;
  title: string;
  spaceId: string;
  parentId?: string;
  versions: StoredVersion[];
}

/** Looks like the NeedsAuthenticationError of @forge/api: same name, same status. */
export function needsAuth(): Error {
  return Object.assign(new Error('Authentication Required'), { name: 'NEEDS_AUTHENTICATION_ERR', status: 401 });
}

const clone = <T>(value: T): T => structuredClone(value);

export class FakeSite {
  pages = new Map<string, FakePage>();
  /** Pages the person cannot open. The app can still read them. */
  hidden = new Set<string>();
  /** Pages the person can read but not change. */
  readOnly = new Set<string>();
  /** The permission lookup of the person fails with a temporary error. */
  canEditFails = false;
  /** Every call as the person throws the Forge consent error, like a missing consent. */
  userNeedsConsent = false;
  /** The next update is stored, but the call then fails like a timeout. */
  failAfterWrite = false;
  /** The next update fails like a timeout and stores nothing. */
  failBeforeWrite = false;
  /** The next update answers with a version conflict. */
  conflictOnUpdate = false;
  /** Updates succeed but the body is not stored, so a read-back cannot confirm. */
  dropWrites = false;
  /** Number of createPage calls that succeed before the next one fails. */
  createBudget = Infinity;
  clock = Date.parse('2026-12-01T09:00:00Z');
  /** Milliseconds the clock moves on every body fetch of an old version. */
  fetchCost = 0;
  nextId = 1000;
  writes = 0;
  calls = { user: 0, app: 0 };
  oldVersionFetches = 0;

  now(): Date {
    return new Date(this.clock);
  }

  private stamp(): string {
    this.clock += 60_000;
    return new Date(this.clock).toISOString();
  }

  seed(title: string, adf: AdfNode, spaceId = '10', author = 'acc-author'): string {
    const id = String(this.nextId++);
    this.pages.set(id, {
      id,
      title,
      spaceId,
      versions: [{ number: 1, createdAt: this.stamp(), authorId: author, adf: clone(adf) }],
    });
    return id;
  }

  /** A new version made by somebody else. */
  edit(id: string, adf: AdfNode, author = 'acc-editor'): number {
    const p = this.must(id);
    const number = (p.versions.at(-1)?.number ?? 0) + 1;
    p.versions.push({ number, createdAt: this.stamp(), authorId: author, adf: clone(adf) });
    return number;
  }

  must(id: string): FakePage {
    const p = this.pages.get(id);
    if (!p) throw new Error(`no fake page ${id}`);
    return p;
  }

  current(id: string): StoredVersion {
    const v = this.must(id).versions.at(-1);
    if (!v) throw new Error('no version');
    return v;
  }

  private toRemote(p: FakePage, version: StoredVersion, withBody: boolean): RemotePage {
    return {
      id: p.id,
      title: p.title,
      spaceId: p.spaceId,
      ...(p.parentId ? { parentId: p.parentId } : {}),
      version: { number: version.number, createdAt: version.createdAt, ...(version.authorId ? { authorId: version.authorId } : {}) },
      url: `https://site.example/wiki/spaces/S/pages/${p.id}/Page`,
      ...(withBody ? { adf: clone(version.adf) } : {}),
    };
  }

  port(who: 'user' | 'app'): ConfluencePort {
    const site = this;
    const enter = (): void => {
      site.calls[who]++;
      if (who === 'user' && site.userNeedsConsent) throw needsAuth();
    };
    const visible = (id: string): FakePage | undefined => {
      const p = site.pages.get(id);
      if (!p) return undefined;
      if (who === 'user' && site.hidden.has(id)) return undefined;
      return p;
    };
    return {
      async getPage(id, version) {
        enter();
        const p = visible(id);
        if (!p) return undefined;
        if (version !== undefined) {
          site.oldVersionFetches++;
          site.clock += site.fetchCost;
        }
        const v = version === undefined ? p.versions.at(-1) : p.versions.find((x) => x.number === version);
        return v ? site.toRemote(p, v, true) : undefined;
      },
      async getPages(ids, withBody) {
        enter();
        const out: RemotePage[] = [];
        for (const id of ids) {
          const p = visible(id);
          const v = p?.versions.at(-1);
          if (p && v) out.push(site.toRemote(p, v, withBody));
        }
        return out;
      },
      async listVersions(id, limit) {
        enter();
        const p = visible(id);
        if (!p) throw new PortError('NOT_FOUND', 'missing');
        return p.versions
          .slice(-limit)
          .reverse()
          .map(({ number, createdAt, authorId }) => ({ number, createdAt, ...(authorId ? { authorId } : {}) }));
      },
      async createPage(input: CreatePageInput) {
        enter();
        if (site.createBudget <= 0) throw new PortError('TEMPORARY', 'create failed');
        site.createBudget--;
        for (const p of site.pages.values()) {
          if (p.spaceId === input.spaceId && p.title === input.title) throw new PortError('CONFLICT', 'title taken');
        }
        site.writes++;
        const id = String(site.nextId++);
        const fake: FakePage = {
          id,
          title: input.title,
          spaceId: input.spaceId,
          ...(input.parentId ? { parentId: input.parentId } : {}),
          versions: [{ number: 1, createdAt: site.stamp(), authorId: 'acc-user', adf: clone(input.adf) }],
        };
        site.pages.set(id, fake);
        return site.toRemote(fake, fake.versions[0] as StoredVersion, true);
      },
      async updatePage(input: UpdatePageInput) {
        enter();
        const p = visible(input.id);
        if (!p) throw new PortError('NOT_FOUND', 'missing');
        if (who === 'user' && site.readOnly.has(input.id)) throw new PortError('FORBIDDEN', 'read only');
        const latest = p.versions.at(-1) as StoredVersion;
        if (site.conflictOnUpdate || input.versionNumber !== latest.number + 1) {
          site.conflictOnUpdate = false;
          throw new PortError('CONFLICT', 'version');
        }
        if (site.failBeforeWrite) {
          site.failBeforeWrite = false;
          throw new PortError('TEMPORARY', 'timeout');
        }
        site.writes++;
        if (site.dropWrites) return site.toRemote(p, { ...latest, number: input.versionNumber }, true);
        const next: StoredVersion = {
          number: input.versionNumber,
          createdAt: site.stamp(),
          authorId: 'acc-user',
          adf: clone(input.adf),
          message: input.message,
        };
        p.versions.push(next);
        if (site.failAfterWrite) {
          site.failAfterWrite = false;
          throw new PortError('TEMPORARY', 'timeout');
        }
        return site.toRemote(p, next, true);
      },
      async deletePage(id) {
        enter();
        if (!visible(id)) throw new PortError('NOT_FOUND', 'missing');
        if (who === 'user' && site.readOnly.has(id)) throw new PortError('FORBIDDEN', 'read only');
        site.writes++;
        site.pages.delete(id);
      },
      async canEdit(id) {
        enter();
        if (site.canEditFails) throw new PortError('TEMPORARY', 'operations failed');
        if (!visible(id)) return false;
        return who === 'app' || !site.readOnly.has(id);
      },
      async listSpaces(): Promise<SpaceOption[]> {
        enter();
        return [
          { id: '20', key: 'ZED', name: 'Zed' },
          { id: '10', key: 'ALP', name: 'Alpha' },
        ];
      },
    };
  }
}

export const MAX_VALUE_BYTES = 240 * 1024;

export class FakeStore implements StorePort {
  data = new Map<string, string>();
  reads = 0;
  writes = 0;
  /** Most bytes seen in one stored value. */
  largest = 0;

  private put(key: string, value: unknown): void {
    const text = JSON.stringify(value);
    const bytes = new TextEncoder().encode(text).length;
    if (bytes > MAX_VALUE_BYTES) throw new Error(`value of ${key} is ${bytes} bytes, over the limit`);
    if (key.length > 500) throw new Error('key too long');
    this.largest = Math.max(this.largest, bytes);
    this.data.set(key, text);
    this.writes++;
  }

  async get<T>(key: string): Promise<T | undefined> {
    this.reads++;
    const text = this.data.get(key);
    return text === undefined ? undefined : (JSON.parse(text) as T);
  }
  async set(key: string, value: unknown): Promise<void> {
    this.put(key, value);
  }
  async setIfAbsent(key: string, value: unknown): Promise<boolean> {
    if (this.data.has(key)) return false;
    this.put(key, value);
    return true;
  }
  async swap<T>(key: string, value: unknown): Promise<T | undefined> {
    const text = this.data.get(key);
    this.put(key, value);
    return text === undefined ? undefined : (JSON.parse(text) as T);
  }
  async delete(key: string): Promise<void> {
    this.data.delete(key);
  }
  async transact(op: StoreOp): Promise<void> {
    if ((op.set?.length ?? 0) + (op.delete?.length ?? 0) > 25) throw new Error('more than 25 operations');
    for (const item of op.set ?? []) this.put(item.key, item.value);
    for (const key of op.delete ?? []) this.data.delete(key);
  }
  async list<T>(prefix: string): Promise<{ key: string; value: T }[]> {
    return [...this.data.keys()]
      .filter((k) => k.startsWith(prefix))
      .sort()
      .map((key) => ({ key, value: JSON.parse(this.data.get(key) as string) as T }));
  }
  keys(prefix = ''): string[] {
    return [...this.data.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
}

export interface StoreHooks {
  /** Throws on a write of this key. */
  failSet?: (key: string) => boolean;
  /** Runs before a write of this key reaches the store. */
  beforeSet?: (key: string) => void | Promise<void>;
  /** Runs after a write of this key reached the store. */
  afterSet?: (key: string) => void | Promise<void>;
}

/** Wraps a store so a test can fail a write or interleave another change around it. */
export function hookedStore(inner: StorePort, hooks: StoreHooks): StorePort {
  return {
    get: (key) => inner.get(key),
    list: (prefix) => inner.list(prefix),
    delete: (key) => inner.delete(key),
    swap: (key, value) => inner.swap(key, value),
    transact: (op) => inner.transact(op),
    setIfAbsent: (key, value) => inner.setIfAbsent(key, value),
    async set(key, value) {
      if (hooks.failSet?.(key)) throw new Error('storage failed');
      await hooks.beforeSet?.(key);
      await inner.set(key, value);
      await hooks.afterSet?.(key);
    },
  };
}

export class FakeQueue implements QueuePort {
  jobs: CheckJob[] = [];
  async push(jobs: CheckJob[]): Promise<void> {
    this.jobs.push(...jobs);
  }
}

export interface Rig {
  site: FakeSite;
  store: FakeStore;
  queue: FakeQueue;
  ports: Ports;
}

export function rig(accountId = 'acc-user'): Rig {
  const site = new FakeSite();
  const store = new FakeStore();
  const queue = new FakeQueue();
  const ports: Ports = {
    user: site.port('user'),
    app: site.port('app'),
    store,
    queue,
    now: () => site.now(),
    accountId,
    sleep: async () => {},
  };
  return { site, store, queue, ports };
}
