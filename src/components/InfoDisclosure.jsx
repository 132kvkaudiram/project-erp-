import React from 'react';

/** Optional guidance stays one tap away; warnings belong outside this control. */
export default function InfoDisclosure({ label = 'जानकारी', children, className = '' }) {
  return <details className={`text-xs ${className}`} data-info-disclosure>
    <summary aria-label={label} title={label} className="list-none cursor-pointer inline-flex min-h-10 min-w-10 items-center justify-center rounded-full border border-current/25">
      <span aria-hidden="true" className="text-lg">ⓘ</span>
    </summary>
    <div className="py-2 leading-relaxed break-words">{children}</div>
  </details>;
}
