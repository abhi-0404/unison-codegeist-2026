import Resolver from '@forge/resolver';
import { forgePorts } from '../app/forge-ports';
import { createService } from '../app/service';

const resolver = new Resolver();

/** One service per call: it holds the person's identity and nothing else. */
function service(context: { accountId?: string } | undefined) {
  return createService(forgePorts(context?.accountId));
}

resolver.define('getPageView', ({ payload, context }) => service(context).getPageView(payload));
resolver.define('linkPages', ({ payload, context }) => service(context).linkPages(payload));
resolver.define('unlinkPage', ({ payload, context }) => service(context).unlinkPage(payload));
resolver.define('checkPair', ({ payload, context }) => service(context).checkPair(payload));
resolver.define('explainFinding', ({ payload, context }) => service(context).explainFinding(payload));
resolver.define('previewFix', ({ payload, context }) => service(context).previewFix(payload));
resolver.define('applyFix', ({ payload, context }) => service(context).applyFix(payload));
resolver.define('getOverview', ({ context }) => service(context).getOverview());
resolver.define('listSpaces', ({ context }) => service(context).listSpaces());
resolver.define('createSample', ({ payload, context }) => service(context).createSample(payload));
resolver.define('removeSample', ({ context }) => service(context).removeSample());
resolver.define('forgetSample', ({ context }) => service(context).forgetSample());

export const handler = resolver.getDefinitions();
