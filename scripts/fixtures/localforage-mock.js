// In-memory localforage mock for Node tests. Loaded via
// scripts/localforage-mock-loader.mjs (maps the 'localforage' bare
// specifier to THIS file). Stores live in globalThis.__lfStoreMap so
// tests can inspect / wipe them.
const instanceStores = (globalThis.__lfStoreMap ||= new Map());

function getMap(opts = {}) {
  const key = opts.storeName || opts.name || 'default';
  let m = instanceStores.get(key);
  if (!m) {
    m = new Map();
    instanceStores.set(key, m);
  }
  return m;
}

export default {
  createInstance(opts = {}) {
    const m = getMap(opts);
    return {
      name: opts.storeName || opts.name || 'default',
      async getItem(k) { return structuredClone(m.get(k) ?? null); },
      async setItem(k, v) { m.set(k, structuredClone(v)); return v; },
      async removeItem(k) { m.delete(k); },
      async keys() { return [...m.keys()]; },
      async length() { return m.size; },
      async clear() { m.clear(); },
      async iterate(fn) {
        const out = [];
        for (const [k, v] of m) out.push(fn(v, k));
        return out;
      },
    };
  },
  config() {},
  async ready() {},
  async setDriver() {},
  driver() { return 'mockMemory'; },
};
