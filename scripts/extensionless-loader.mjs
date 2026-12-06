// Node ESM loader: resolve Vite-style extensionless relative imports
// (e.g. '../config/feeders' → '../config/feeders.js') so we can unit-test
// src modules that were written for Vite's resolver.
import { pathToFileURL } from 'node:url';

export async function resolve(specifier, context, nextResolve) {
  if (/^[A-Za-z]:[\\/]/.test(specifier)) specifier = pathToFileURL(specifier).href;
  if (specifier.startsWith('.') || specifier.startsWith('file:')) {
    try {
      return await nextResolve(specifier, context);
    } catch {
      return nextResolve(`${specifier}.js`, context);
    }
  }
  return nextResolve(specifier, context);
}
