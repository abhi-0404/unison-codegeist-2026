import { invoke } from '@forge/bridge';
import type { Api, ErrorCode } from '../app/contract';
import { ALL_ERROR_CODES } from './logic/errors';

/** Every code the resolver can send. A code missing here would turn a real answer into a generic failure. */
const CODES: readonly string[] = ALL_ERROR_CODES;

function failure(message: string): { ok: false; code: ErrorCode; message: string } {
  return { ok: false, code: 'TEMPORARY', message };
}

function isResult(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as { ok?: unknown; code?: unknown; message?: unknown };
  if (v.ok === true) return 'data' in v;
  return v.ok === false && typeof v.code === 'string' && CODES.includes(v.code) && typeof v.message === 'string';
}

/**
 * Calls one resolver function. Never throws: a failed call, a timeout or an odd reply
 * becomes a TEMPORARY error that the screens already know how to show.
 */
export async function call<K extends keyof Api>(name: K, input: Api[K]['in']): Promise<Api[K]['out']> {
  try {
    const reply: unknown = await invoke(name, input as Record<string, unknown>);
    if (isResult(reply)) return reply as Api[K]['out'];
    return failure('Unexpected reply from Unison.') as Api[K]['out'];
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The request failed.';
    return failure(message) as Api[K]['out'];
  }
}
