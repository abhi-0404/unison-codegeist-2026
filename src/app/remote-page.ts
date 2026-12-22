/** Reads a Confluence REST v2 page answer into a RemotePage. Pure, so it is tested without Forge. */
import type { AdfNode } from '../engine/types';
import type { RemotePage } from './ports';

function parseAdf(value: unknown): AdfNode | undefined {
  if (value === undefined || value === null) return undefined;
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return parsed && typeof parsed === 'object' && (parsed as AdfNode).type === 'doc' ? (parsed as AdfNode) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Reads one page from a REST v2 answer. `historical` is the status of an old version, so it is accepted only
 * when a specific version was asked for. Everywhere else it is refused, like trashed and draft pages.
 */
export function toPage(json: any, base?: string, versionRequested = false): RemotePage | undefined {
  if (!json || json.id === undefined) return undefined;
  const allowed = versionRequested ? ['current', 'archived', 'historical'] : ['current', 'archived'];
  if (json.status && !allowed.includes(String(json.status))) return undefined;
  const id = String(json.id);
  const webui: string | undefined = json._links?.webui;
  const root: string = json._links?.base ?? base ?? '/wiki';
  const body = json.body?.atlas_doc_format?.value ?? json.body?.value;
  const adf = parseAdf(body);
  return {
    id,
    title: String(json.title ?? ''),
    spaceId: String(json.spaceId ?? ''),
    ...(json.parentId ? { parentId: String(json.parentId) } : {}),
    version: {
      number: Number(json.version?.number ?? 0),
      createdAt: String(json.version?.createdAt ?? ''),
      ...(json.version?.authorId ? { authorId: String(json.version.authorId) } : {}),
    },
    url: webui ? `${root}${webui}` : `/wiki/pages/viewpage.action?pageId=${id}`,
    ...(adf ? { adf } : {}),
  };
}
