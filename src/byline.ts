import { forgePorts } from './app/forge-ports';
import { createService } from './app/service';

interface BylinePayload {
  extension?: { content?: { id?: string } };
}

/** dynamicProperties of the byline. Stored results only, counts and words, never a page value. */
export async function handler(payload: BylinePayload): Promise<{ title: string; tooltip: string }> {
  const id = payload?.extension?.content?.id;
  return createService(forgePorts()).bylineText(id ?? '');
}
