import { InvocationError, InvocationErrorCode } from '@forge/events';
import type { AsyncEvent } from '@forge/events';
import { ForgeKvsAPIError } from '@forge/kvs';
import { forgePorts } from './app/forge-ports';
import { PortError } from './app/ports';
import type { CheckJob } from './app/ports';
import { createService } from './app/service';

const MAX_RETRIES = 5;

function retry(event: AsyncEvent): InvocationError | undefined {
  const count = event.retryContext?.retryCount ?? 0;
  if (count >= MAX_RETRIES) return undefined;
  return new InvocationError({
    retryAfter: Math.min(900, 30 * 2 ** count),
    retryReason: InvocationErrorCode.FUNCTION_RETRY_REQUEST,
  });
}

/** A storage request that may work later: timed out, rate limited or a fault of the storage service. */
function isBusyStorage(error: unknown): boolean {
  if (!(error instanceof ForgeKvsAPIError)) return false;
  const status = error.responseDetails.status;
  return status === 408 || status === 429 || status >= 500;
}

/** Queue consumer. Retries only when a retry can help (late page version, Confluence or storage busy). */
export async function handler(event: AsyncEvent): Promise<InvocationError | void> {
  try {
    const outcome = await createService(forgePorts()).runCheckJob(event.body as unknown as CheckJob);
    if (outcome === 'retry') return retry(event);
  } catch (error) {
    if ((error instanceof PortError && error.kind === 'TEMPORARY') || isBusyStorage(error)) return retry(event);
    console.error(`unison worker failed: ${error instanceof Error ? error.name : 'unknown'}`);
  }
}
