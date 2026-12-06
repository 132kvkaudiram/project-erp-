// Node ESM loader: map '@capgo/inappbrowser' to the test mock
// (scripts/fixtures/capgo-inappbrowser-mock.js) so WebGUI auto-upload
// tests get a recorder + event-pump instead of the real plugin's
// "not implemented on web" exceptions.
// Chain with the other two loaders:
//   node --experimental-loader ./scripts/capgo-mock-loader.mjs \
//        --experimental-loader ./scripts/localforage-mock-loader.mjs \
//        --experimental-loader ./scripts/extensionless-loader.mjs \
//        scripts/test_sap_webgui_auto.mjs
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const MOCK = path.resolve(import.meta.dirname, 'fixtures', 'capgo-inappbrowser-mock.js');

export async function resolve(specifier, context, nextResolve) {
  if (specifier === '@capgo/inappbrowser') {
    return { shortCircuit: true, url: pathToFileURL(MOCK).href, format: 'module' };
  }
  return nextResolve(specifier, context);
}
