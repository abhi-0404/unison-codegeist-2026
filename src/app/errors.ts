import type { ErrorCode, Result } from './contract';
import { PortError } from './ports';

/** An error the person can act on. The message is plain text without page content. */
export class AppError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

export const NEEDS_ACCESS =
  'Unison needs your permission to open this page as you. Open Unison in Confluence once, allow access, then try again.';

/** Name of the error that @forge/api throws when the person has not given consent yet. */
export const NEEDS_AUTH_NAME = 'NEEDS_AUTHENTICATION_ERR';

/**
 * True for the Forge consent error. It must escape the resolver: that is the only way the platform shows
 * its "allow access" prompt. Checked by name so this file stays free of Forge imports.
 */
export function isNeedsAuth(error: unknown): boolean {
  return error instanceof Error && error.name === NEEDS_AUTH_NAME;
}

export const NOT_FOUND_TEXT = 'That page was not found, or you do not have permission to open it.';

/** Turns any failure into an ErrorCode. Logs the code only, never page content. */
export function toAppError(error: unknown, where: string): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof PortError) {
    switch (error.kind) {
      case 'NOT_FOUND':
        return new AppError('NOT_FOUND', NOT_FOUND_TEXT);
      case 'CONFLICT':
        return new AppError('PAGE_CHANGED', 'The page changed. Check it again before you continue.');
      case 'FORBIDDEN':
        return new AppError('NO_WRITE_ACCESS', 'You do not have permission to change that page.');
      case 'TEMPORARY':
        return new AppError('TEMPORARY', 'Confluence did not answer in time. Try again in a moment.');
    }
  }
  console.error(`unison error in ${where}: ${error instanceof Error ? error.name : 'unknown'}`);
  return new AppError('TEMPORARY', 'Something went wrong. Try again in a moment.');
}

export function fail(error: AppError): { ok: false; code: ErrorCode; message: string } {
  return { ok: false, code: error.code, message: error.message };
}

/** Runs a service function and turns every failure into a Result. Only the consent error is rethrown. */
export async function guard<T>(where: string, run: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    // Never turn a missing consent into a result: the resolver lets it escape so Forge asks the person.
    if (isNeedsAuth(error)) throw error;
    const mapped = toAppError(error, where);
    if (mapped.code === 'TEMPORARY' || mapped.code === 'NO_WRITE_ACCESS') {
      console.warn(`unison ${where}: ${mapped.code}`);
    }
    return fail(mapped);
  }
}
