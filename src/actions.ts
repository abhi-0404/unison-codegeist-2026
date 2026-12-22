import { checkTranslation, explainMismatch, listMismatches, orNeedsAccess } from './app/agent';
import type { ActionPayload } from './app/agent';
import { forgePorts } from './app/forge-ports';
import { createService } from './app/service';

interface ActionContext {
  principal?: { accountId?: string };
}

function service(context: ActionContext | undefined) {
  return createService(forgePorts(context?.principal?.accountId));
}

export const check = (payload: ActionPayload, context?: ActionContext) =>
  orNeedsAccess(() => checkTranslation(service(context), payload));
export const list = (payload: ActionPayload, context?: ActionContext) =>
  orNeedsAccess(() => listMismatches(service(context), payload));
export const explain = (payload: ActionPayload, context?: ActionContext) =>
  orNeedsAccess(() => explainMismatch(service(context), payload));
