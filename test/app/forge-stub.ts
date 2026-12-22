/**
 * Stand-ins for the Forge packages, so the layer that talks to Forge runs under `node --test`.
 * Importing this file registers a resolve hook (node:module, no flag needed) that points the Forge imports of
 * files under src/ at this module. Import the source under test with `await import(...)` afterwards.
 * Everything pure (route, the Forge error classes, InvocationError, Resolver) is the real package.
 */
import { createRequire, registerHooks } from 'node:module';
import * as realService from '../../src/app/service';
import type { Ports } from '../../src/app/ports';

// ---------- the hook (registered before the real packages are loaded) ----------

const FORGE = new Set(['@forge/api', '@forge/kvs', '@forge/events', '@forge/resolver']);
const SERVICE_FROM = /\/src\/(resolvers\/index|worker|trigger)\.ts$/;

registerHooks({
  resolve(specifier, context, nextResolve) {
    const parent = context.parentURL ?? '';
    if (parent.includes('/src/') && (FORGE.has(specifier) || (specifier.endsWith('/app/service') && SERVICE_FROM.test(parent)))) {
      return { url: import.meta.url, shortCircuit: true };
    }
    // register.mjs appends .ts to every extensionless relative path, which breaks require() inside the real
    // Forge packages. Name the JavaScript file for them.
    if (parent.includes('/node_modules/') && /^\.{1,2}(\/|$)/.test(specifier) && !/\.(js|json|cjs|mjs)$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.js`, context);
      } catch {
        return nextResolve(`${specifier}/index.js`, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const load = createRequire(import.meta.url);
const realApi = load('@forge/api') as typeof import('@forge/api');
const realKvs = load('@forge/kvs') as typeof import('@forge/kvs');
const realEvents = load('@forge/events') as typeof import('@forge/events');

// ---------- @forge/api ----------

export const route = realApi.route;
export const assumeTrustedRoute = realApi.assumeTrustedRoute;
export const NeedsAuthenticationError = realApi.NeedsAuthenticationError;

export type Who = 'user' | 'app';

export interface Call {
  who: Who;
  method: string;
  path: string;
  headers: Record<string, string>;
  body?: string;
}

export interface Reply {
  status: number;
  json?: unknown;
  text?: string;
}

export const calls: Call[] = [];
let responder: (call: Call) => Reply = () => ({ status: 200, json: {} });

export function respond(next: (call: Call) => Reply): void {
  responder = next;
}

function client(who: Who) {
  return {
    async requestConfluence(path: { value?: unknown }, init: { method?: string; body?: string; headers?: Record<string, string> } = {}) {
      // The real client refuses plain strings: only a Route built by @forge/api is accepted.
      if (typeof path?.value !== 'string') throw new Error('not a Route');
      const call: Call = {
        who,
        method: init.method ?? 'GET',
        path: path.value,
        headers: init.headers ?? {},
        ...(init.body === undefined ? {} : { body: init.body }),
      };
      calls.push(call);
      const reply = responder(call);
      return {
        ok: reply.status >= 200 && reply.status < 300,
        status: reply.status,
        json: async () => reply.json,
        text: async () => reply.text ?? '',
      };
    },
  };
}

export const asUser = () => client('user');
export const asApp = () => client('app');

// ---------- @forge/kvs ----------

export const WhereConditions = realKvs.WhereConditions;
export const ForgeKvsAPIError = realKvs.ForgeKvsAPIError;

export const kvData = new Map<string, unknown>();
export const kvLog: unknown[][] = [];
export const kvFail: { get?: Error; set?: Error; execute?: Error } = {};

export const kvs = {
  async get(key: string) {
    kvLog.push(['get', key]);
    if (kvFail.get) throw kvFail.get;
    return kvData.get(key);
  },
  async set(key: string, value: unknown, options?: { keyPolicy?: string; returnValue?: string }) {
    kvLog.push(options ? ['set', key, value, options] : ['set', key, value]);
    if (kvFail.set) throw kvFail.set;
    const had = kvData.has(key);
    const previous = kvData.get(key);
    if (had && options?.keyPolicy === 'FAIL_IF_EXISTS') throw new Error('KEY_ALREADY_EXISTS');
    kvData.set(key, structuredClone(value));
    return options?.returnValue === 'PREVIOUS' && had ? { key, value: previous } : undefined;
  },
  async delete(key: string) {
    kvLog.push(['delete', key]);
    kvData.delete(key);
  },
  transact() {
    const ops: unknown[][] = [];
    const tx = {
      set(key: string, value: unknown) {
        ops.push(['set', key, value]);
        return tx;
      },
      delete(key: string) {
        ops.push(['delete', key]);
        return tx;
      },
      async execute() {
        kvLog.push(['transact', ops]);
        if (kvFail.execute) throw kvFail.execute;
        for (const [kind, key, value] of ops) {
          if (kind === 'set') kvData.set(key as string, structuredClone(value));
          else kvData.delete(key as string);
        }
      },
    };
    return tx;
  },
  query() {
    let prefix = '';
    let size = 100;
    let start = 0;
    const query = {
      where(field: string, condition: { condition: string; values: string[] }) {
        if (field !== 'key' || condition.condition !== 'BEGINS_WITH') throw new Error('unexpected query');
        prefix = condition.values[0] as string;
        return query;
      },
      limit(n: number) {
        size = n;
        return query;
      },
      cursor(c: string) {
        start = Number(c);
        return query;
      },
      async getMany() {
        kvLog.push(['query', prefix, size, start]);
        const all = [...kvData.keys()].filter((k) => k.startsWith(prefix)).sort();
        const results = all.slice(start, start + size).map((key) => ({ key, value: kvData.get(key) }));
        return { results, ...(start + size < all.length ? { nextCursor: String(start + size) } : {}) };
      },
    };
    return query;
  },
};

// ---------- @forge/events ----------

export const InvocationError = realEvents.InvocationError;
export const InvocationErrorCode = realEvents.InvocationErrorCode;
export const pushed: { queue: string; events: unknown }[] = [];
export const queueFail: { push?: Error } = {};

export class Queue {
  readonly key: string;
  constructor(params: { key: string }) {
    this.key = params.key;
  }
  async push(events: unknown) {
    if (queueFail.push) throw queueFail.push;
    pushed.push({ queue: this.key, events });
  }
}

// ---------- @forge/resolver ----------

export default (load('@forge/resolver') as { default: unknown }).default;

// ---------- the service as the entry points see it ----------

export const serviceSpy: { create?: (ports: Ports) => unknown } = {};

/** The real service unless a test replaced it. Only the imports of the three entry points come here. */
export function createService(ports: Ports): unknown {
  return serviceSpy.create ? serviceSpy.create(ports) : realService.createService(ports);
}

export function reset(): void {
  calls.length = 0;
  kvData.clear();
  kvLog.length = 0;
  delete kvFail.get;
  delete kvFail.set;
  delete kvFail.execute;
  pushed.length = 0;
  delete queueFail.push;
  delete serviceSpy.create;
  responder = () => ({ status: 200, json: {} });
}

// ---------- a small Confluence REST site behind `respond` ----------

export interface SitePage {
  id: string;
  title: string;
  version: number;
  adf: unknown;
}

export function pageJson(p: SitePage) {
  return {
    id: p.id,
    status: 'current',
    title: p.title,
    spaceId: '10',
    version: { number: p.version, createdAt: '2026-12-01T09:00:00.000Z' },
    body: { atlas_doc_format: { value: JSON.stringify(p.adf) } },
  };
}

/** Serves the page list, one page, its operations and the page update. */
export function site(pages: SitePage[]): (call: Call) => Reply {
  const byId = new Map(pages.map((p) => [p.id, p]));
  return (call) => {
    const url = new URL(call.path, 'https://x.invalid');
    const list = url.searchParams.get('id');
    if (list !== null) {
      return { status: 200, json: { results: list.split(',').flatMap((id) => (byId.has(id) ? [pageJson(byId.get(id) as SitePage)] : [])) } };
    }
    const match = /^\/wiki\/api\/v2\/pages\/(\d+)(\/operations)?$/.exec(url.pathname);
    const page = byId.get(match?.[1] ?? '');
    if (!page) return { status: 404 };
    if (match?.[2]) return { status: 200, json: { operations: [{ operation: 'update', targetType: 'page' }] } };
    if (call.method === 'PUT') {
      const body = JSON.parse(call.body as string);
      if (body.version.number !== page.version + 1) return { status: 409 };
      page.version = body.version.number;
      page.adf = JSON.parse(body.body.value);
    }
    return { status: 200, json: pageJson(page) };
  };
}
