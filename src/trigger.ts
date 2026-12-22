import { forgePorts } from './app/forge-ports';
import { createService } from './app/service';

/** avi:confluence:updated:page. Cheap: one lookup, then IDs go to the queue. */
export async function handler(event: unknown): Promise<void> {
  try {
    await createService(forgePorts()).onPageUpdated((event ?? {}) as Parameters<ReturnType<typeof createService>['onPageUpdated']>[0]);
  } catch {
    // A trigger has no retry. The next edit, or the person opening the page, checks again.
    console.warn('unison trigger failed');
  }
}
