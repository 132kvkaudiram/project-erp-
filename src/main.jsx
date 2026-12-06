import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import './index.css';
import {initializeAppearance} from './lib/themePreferences.js';
import {installGlobalErrorCapture} from './lib/appErrorLog.js';

initializeAppearance();
installGlobalErrorCapture();

// ErrorBoundary (31-Aug-2026): without it, ANY render-time error (e.g. the
// providerLabel ReferenceError that blanked the screen after an OCR photo)
// unmounts the whole React tree → blank white screen. Now such errors show
// a readable card with a Reload button instead.
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
