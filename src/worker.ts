import { InvocationError, InvocationErrorCode } from '@forge/events';
import type { AsyncEvent } from '@forge/events';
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

/** Queue consumer. Retries only when a retry can help (late page version, Confluence busy). */
export async function handler(event: AsyncEvent): Promise<InvocationError | void> {
  try {
    const outcome = await createService(forgePorts()).runCheckJob(event.body as unknown as CheckJob);
    if (outcome === 'retry') return retry(event);
  } catch (error) {
    if (error instanceof PortError && error.kind === 'TEMPORARY') return retry(event);
    console.error(`unison worker failed: ${error instanceof Error ? error.name : 'unknown'}`);
  }
}
