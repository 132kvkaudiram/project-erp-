// InAppBrowser test mock — @capgo/inappbrowser की जगह (Node tests)
//
// Tests mock के दो हिस्सों की उम्मीद करते हैं:
//   (1) recorder — InAppBrowser.calls.{openWebView, executeScript}
//       हर plugin call record करता है ताकि driver-code inspect हो सके।
//   (2) event pump — InAppBrowser._emit(event, payload) registered
//       listeners को fire करता है; _reset() हर test-case के बीच सफ़ाई।
//
// Real plugin (node_modules में असली package) web-platform पर
// "_reset() is not implemented on web" देता है — इसीलिए tests इस mock
// से चलते हैं (loader: capgo-mock-loader.mjs)।
const listeners = new Map();   // event -> Set<cb>
const calls = {
  openWebView: [],
  executeScript: [],
  close: [],
  getCookies: [],
  open: [],        /* ★ T85: openSystemChrome — Custom Tabs opener */
};

function fireEvent(event, payload) {
  const set = listeners.get(event);
  if (!set) return;
  for (const cb of [...set]) {
    try {
      cb(payload);
    } catch (e) {
      console.error('[capgo-mock] listener error:', e?.message || e);
    }
  }
}

export const InAppBrowser = {
  calls,
  _reset() {
    calls.openWebView.length = 0;
    calls.executeScript.length = 0;
    calls.close.length = 0;
    calls.getCookies.length = 0;
    calls.open.length = 0;
    listeners.clear();
  },
  /* ★ T85: Custom Tabs open() — sapWebgui.js का openSystemChrome इसी से
     system Chrome खोलता है (window.open popup-block fix) */
  async open(opts = {}) {
    calls.open.push(opts);
    fireEvent('browserPageLoaded', {});
    return { completed: true };
  },
  _emit: fireEvent,
  async openWebView(opts) {
    calls.openWebView.push(opts);
    return { completed: true };
  },
  async executeScript({ code } = {}) {
    calls.executeScript.push(code);
    return null;
  },
  async close() {
    calls.close.push(true);
    fireEvent('closeEvent');
    return null;
  },
  async getCookies() {
    calls.getCookies.push(true);
    return {};
  },
  async addListener(event, cb) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(cb);
    return {
      async remove() {
        listeners.get(event)?.delete(cb);
      },
    };
  },
  async removeAllListeners() {
    listeners.clear();
  },
};

export default InAppBrowser;
