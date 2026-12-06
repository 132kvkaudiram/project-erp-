// Node ESM loader: map the 'localforage' bare specifier to the in-memory
// mock (scripts/fixtures/localforage-mock.js) so storage-layer tests can
// run the REAL src modules in Node without IndexedDB. All other
// specifiers pass through (chain with extensionless-loader.mjs).
//
//   node --experimental-loader ./scripts/localforage-mock-loader.mjs \
//        --experimental-loader ./scripts/extensionless-loader.mjs \
//        scripts/test_tripping_pipeline.mjs
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const MOCK = path.resolve(import.meta.dirname, 'fixtures', 'localforage-mock.js');

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'localforage') {
    return { shortCircuit: true, url: pathToFileURL(MOCK).href, format: 'module' };
  }
  return nextResolve(specifier, context);
}
