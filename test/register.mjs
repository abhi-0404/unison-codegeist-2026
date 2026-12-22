// Lets Node resolve extensionless relative imports of .ts files. The Forge bundler needs imports without extensions.
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (/^\.{1,2}\//.test(specifier) && !/\.(ts|mjs|js|json)$/.test(specifier)) {
      for (const suffix of ['.ts', '.tsx', '/index.ts']) {
        try {
          return nextResolve(specifier + suffix, context);
        } catch (error) {
          if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
        }
      }
    }
    return nextResolve(specifier, context);
  },
});
