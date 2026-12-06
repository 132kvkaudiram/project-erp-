import React from 'react';
import { createPortal } from 'react-dom';

/**
 * Renders children into #print-portal (a sibling of #root) so the
 * @media print rule that hides #root / .app-shell leaves the print
 * containers visible.
 */
export default function PrintPortal({ children }) {
  const mount = typeof document !== 'undefined' ? document.getElementById('print-portal') : null;
  if (!mount) return null;
  return createPortal(children, mount);
}
