import React from 'react';
import { safeCloudText } from '../lib/cloudSyncStatus.js';
import { appErrors } from '../lib/appErrorLog.js';

/**
 * ErrorBoundary — last-resort crash guard for the whole app.
 *
 * WHY (31-Aug-2026): a `ReferenceError` thrown during ANY component's
 * render makes React 18 unmount the entire root — the user just sees a
 * blank white screen with no way to recover except killing the app.
 * That's exactly how the "OCR camera → screen goes blank" bug
 * manifested in the field (providerLabel referenced from the wrong
 * scope in DailyEntry.jsx).
 *
 * This boundary catches render errors and shows a readable card with
 * the error message, a "Reload" button, and the stack trace (collapsed)
 * so field failures can be reported back verbatim instead of
 * "screen goes blank".
 *
 * Class component because React still requires componentDidCatch /
 * getDerivedStateFromError — function components can't be boundaries.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, showStack: false };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    appErrors.record('Screen', error);
    // Log so the cause is visible in remote debugging / Android logcat.
    console.error('[ErrorBoundary] App crashed:', safeCloudText(error?.message), safeCloudText(info?.componentStack));
  }

  handleReload = () => {
    try {
      // Hard reload — clears the crashed tree completely.
      window.location.reload();
    } catch {
      /* no-op */
    }
  };

  render() {
    const { error, showStack } = this.state;
    if (!error) return this.props.children;

    const msg = safeCloudText(error?.message || error);

    return (
      <div className="fixed inset-0 z-[100] bg-slate-100 flex items-center justify-center p-4">
        <div className="card p-6 max-w-lg w-full text-center space-y-4">
          <div className="text-4xl">⚠️</div>
          <div className="text-lg font-bold text-slate-800">
            App में एक गड़बड़ी आई — कृपया Reload करें
          </div>
          <div className="text-sm text-slate-600">
            Something went wrong while drawing the screen. Your saved data is
            safe on this device — reloading usually fixes it.
          </div>
          <div className="bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 text-xs text-rose-700 font-mono break-words text-left">
            {msg}
          </div>
          <div className="flex gap-3 justify-center">
            <button onClick={this.handleReload} className="btn-primary">
              ⟳ Reload App
            </button>
            {typeof error?.stack === 'string' && (
              <button
                onClick={() => this.setState({ showStack: !showStack })}
                className="btn-ghost"
              >
                {showStack ? 'Hide' : 'Show'} Details
              </button>
            )}
          </div>
          {showStack && (
            <pre className="text-left text-[10px] leading-relaxed bg-slate-800 text-slate-100 rounded-xl p-3 overflow-auto max-h-48 whitespace-pre-wrap">
              {safeCloudText(error.stack)}
            </pre>
          )}
        </div>
      </div>
    );
  }
}
