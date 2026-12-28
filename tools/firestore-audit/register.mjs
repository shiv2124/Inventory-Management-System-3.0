import { registerHooks } from 'node:module';
const shim = new URL('./sdk.mjs', import.meta.url).href;
registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'firebase/firestore' && context.parentURL !== shim) return { url: shim, shortCircuit: true };
  return next(specifier, context);
} });
