/**
 * Forge implementations of the ports. Thin on purpose: no decisions are made here.
 * Page IDs are digits only (checked), so paths are built from trusted text.
 */
import { NeedsAuthenticationError, asApp, asUser, assumeTrustedRoute, route } from '@forge/api';
import type { Route } from '@forge/api';
import { Queue } from '@forge/events';
import { WhereConditions, kvs } from '@forge/kvs';
import type { AdfNode } from '../engine/types';
import type { SpaceOption } from './contract';
import { isNeedsAuth } from './errors';
import { toPage } from './remote-page';
import { PortError } from './ports';
import type {
  CheckJob,
  ConfluencePort,
  CreatePageInput,
  Ports,
  QueuePort,
  RemotePage,
  RemoteVersion,
  StorePort,
  UpdatePageInput,
} from './ports';

export const QUEUE_KEY = 'check-queue';
const PAGE_CHUNK = 50;

interface ApiResponse {
  ok: boolean;
  status: number;
  json(): Promise<any>;
  text(): Promise<string>;
}

type Who = 'user' | 'app';

function digits(id: string): string {
  if (!/^\d{1,20}$/.test(id)) throw new PortError('NOT_FOUND', 'not a page ID');
  return id;
}

function trusted(path: string): Route {
  return assumeTrustedRoute(path);
}

/** The app identity has no consent step, so a 401 there is only a failed request. */
function toPortError(error: unknown): PortError {
  if (error instanceof PortError) return error;
  return new PortError('TEMPORARY', 'request failed');
}

/** A missing consent of the person. Rethrown as it is so the Forge prompt can appear. Never replaced by asApp. */
function isConsentFailure(error: unknown): boolean {
  return isNeedsAuth(error) || error instanceof NeedsAuthenticationError || (error as { status?: number } | undefined)?.status === 401;
}

async function request(who: Who, path: Route, init?: { method?: string; body?: string; headers?: Record<string, string> }): Promise<ApiResponse> {
  try {
    const client = who === 'user' ? asUser() : asApp();
    return (await client.requestConfluence(path, {
      headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
      ...(init?.method ? { method: init.method } : {}),
      ...(init?.body ? { body: init.body } : {}),
    })) as ApiResponse;
  } catch (error) {
    if (who === 'user' && isConsentFailure(error)) throw error;
    throw toPortError(error);
  }
}

/** Maps a failed response to a PortError. Reads treat 403 as "not found": a hidden page is not told apart. */
async function failure(res: ApiResponse, who: Who, write: boolean): Promise<Error> {
  switch (res.status) {
    case 401:
      // For the person this is a missing consent: throw the Forge error so the prompt can appear.
      return who === 'user'
        ? new NeedsAuthenticationError('Authentication Required', 'atlassian-token-service-key')
        : new PortError('TEMPORARY', 'authentication is needed');
    case 403:
      return new PortError(write ? 'FORBIDDEN' : 'NOT_FOUND', 'forbidden');
    case 404:
      return new PortError('NOT_FOUND', 'not found');
    case 409:
      return new PortError('CONFLICT', 'conflict');
    case 400: {
      const text = await res.text().catch(() => '');
      if (write && /version|title/i.test(text)) return new PortError('CONFLICT', 'conflict');
      return new PortError('TEMPORARY', 'bad request');
    }
    default:
      return new PortError('TEMPORARY', `status ${res.status}`);
  }
}

function pageBody(adf: AdfNode): { representation: string; value: string } {
  return { representation: 'atlas_doc_format', value: JSON.stringify(adf) };
}

export function confluencePort(who: Who): ConfluencePort {
  return {
    async getPage(id, version) {
      const pageId = digits(id);
      const path =
        version === undefined
          ? route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`
          : route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format&version=${version}`;
      const res = await request(who, path);
      if (res.status === 404 || res.status === 403) return undefined;
      if (!res.ok) throw await failure(res, who, false);
      return toPage(await res.json(), undefined, version !== undefined);
    },

    async getPages(ids, withBody) {
      const out: RemotePage[] = [];
      for (let i = 0; i < ids.length; i += PAGE_CHUNK) {
        const chunk = ids.slice(i, i + PAGE_CHUNK).map(digits);
        const body = withBody ? '&body-format=atlas_doc_format' : '';
        const res = await request(who, trusted(`/wiki/api/v2/pages?id=${chunk.join(',')}&status=current&limit=250${body}`));
        if (!res.ok) throw await failure(res, who, false);
        const json = await res.json();
        for (const item of json?.results ?? []) {
          const page = toPage(item, json?._links?.base);
          if (page) out.push(page);
        }
      }
      return out;
    },

    async listVersions(id, limit) {
      const pageId = digits(id);
      const res = await request(who, route`/wiki/api/v2/pages/${pageId}/versions?limit=${Math.min(limit, 250)}&sort=-modified-date`);
      if (!res.ok) throw await failure(res, who, false);
      const json = await res.json();
      return (json?.results ?? []).map((v: any): RemoteVersion => ({
        number: Number(v.number),
        createdAt: String(v.createdAt),
        ...(v.authorId ? { authorId: String(v.authorId) } : {}),
      }));
    },

    async createPage(input: CreatePageInput) {
      const res = await request(who, route`/wiki/api/v2/pages`, {
        method: 'POST',
        body: JSON.stringify({
          spaceId: input.spaceId,
          status: 'current',
          title: input.title,
          ...(input.parentId ? { parentId: input.parentId } : {}),
          body: pageBody(input.adf),
        }),
      });
      if (!res.ok) throw await failure(res, who, true);
      const page = toPage(await res.json());
      if (!page) throw new PortError('TEMPORARY', 'no page returned');
      return page;
    },

    async updatePage(input: UpdatePageInput) {
      const pageId = digits(input.id);
      const res = await request(who, route`/wiki/api/v2/pages/${pageId}`, {
        method: 'PUT',
        body: JSON.stringify({
          id: pageId,
          status: 'current',
          title: input.title,
          body: pageBody(input.adf),
          version: { number: input.versionNumber, message: input.message },
        }),
      });
      if (!res.ok) throw await failure(res, who, true);
      const page = toPage(await res.json());
      if (!page) throw new PortError('TEMPORARY', 'no page returned');
      return page;
    },

    async deletePage(id) {
      const pageId = digits(id);
      const res = await request(who, route`/wiki/api/v2/pages/${pageId}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 404) throw await failure(res, who, true);
      // Empty the trash so the title can be used again. May need more rights than we have: not an error.
      try {
        await request(who, route`/wiki/api/v2/pages/${pageId}?purge=true`, { method: 'DELETE' });
      } catch {
        // Left in the trash.
      }
    },

    async canEdit(id) {
      const pageId = digits(id);
      // GET /wiki/api/v2/pages/{id}/operations answers { operations: [{ operation, targetType }] } for the caller.
      // It needs only read:page:confluence. 404 means the caller cannot read the page, or it does not exist.
      const res = await request(who, route`/wiki/api/v2/pages/${pageId}/operations`);
      if (res.status === 404 || res.status === 403) return false;
      if (!res.ok) throw await failure(res, who, false);
      const json = await res.json();
      const list: unknown[] = Array.isArray(json?.operations) ? json.operations : [];
      return list.some((o) => (o as { operation?: unknown; targetType?: unknown })?.operation === 'update' && (o as { targetType?: unknown }).targetType === 'page');
    },

    async listSpaces() {
      const res = await request(who, route`/wiki/api/v2/spaces?type=global&status=current&limit=250&sort=name`);
      if (!res.ok) throw await failure(res, who, false);
      const json = await res.json();
      return (json?.results ?? []).map((s: any): SpaceOption => ({ id: String(s.id), key: String(s.key), name: String(s.name) }));
    },
  };
}

export const storePort: StorePort = {
  async get<T>(key: string) {
    return (await kvs.get<T>(key)) ?? undefined;
  },
  async set(key, value) {
    await kvs.set(key, value);
  },
  async setIfAbsent(key, value) {
    try {
      await kvs.set(key, value, { keyPolicy: 'FAIL_IF_EXISTS' });
      return true;
    } catch (error) {
      // Any failure: if the key is there, somebody else holds it. Otherwise it is a real error.
      if ((await kvs.get(key)) !== undefined) return false;
      throw error;
    }
  },
  async swap<T>(key: string, value: unknown) {
    // OVERRIDE with returnValue PREVIOUS (@forge/kvs 2.1.5): one request that replaces the value and answers with the old one.
    const result = await kvs.set<unknown, T>(key, value, { keyPolicy: 'OVERRIDE', returnValue: 'PREVIOUS' });
    return result?.value ?? undefined;
  },
  async delete(key) {
    await kvs.delete(key);
  },
  async transact(op) {
    let tx = kvs.transact();
    for (const item of op.set ?? []) tx = tx.set(item.key, item.value);
    for (const key of op.delete ?? []) tx = tx.delete(key);
    await tx.execute();
  },
  async list<T>(prefix: string) {
    const out: { key: string; value: T }[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
      if (cursor) query = query.cursor(cursor);
      const result = await query.getMany<T>();
      for (const item of result.results) out.push({ key: item.key, value: item.value });
      cursor = result.nextCursor;
      if (!cursor) break;
    }
    return out;
  },
};

export const queuePort: QueuePort = {
  async push(jobs: CheckJob[]) {
    if (jobs.length === 0) return;
    await new Queue({ key: QUEUE_KEY }).push(jobs.map((job) => ({ body: { ...job } })));
  },
};

export function forgePorts(accountId?: string): Ports {
  return {
    user: confluencePort('user'),
    app: confluencePort('app'),
    store: storePort,
    queue: queuePort,
    now: () => new Date(),
    ...(accountId ? { accountId } : {}),
  };
}
