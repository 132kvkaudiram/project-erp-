import React from 'react';
import { cloudFailureSummary } from '../lib/cloudSyncStatus.js';

const formatDate = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: '2-digit', year: 'numeric',
});
const formatTime = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
});

export default function CloudSyncBanner({ cloud, busy, onRetry, onConflicts, expanded, onToggle }) {
  const newest = cloud.failures[0];
  const hasConflict = cloud.failures.some((failure) => failure.conflict);
  const onlyConflicts = cloud.failures.every((failure) => failure.conflict);
  const summary = onlyConflicts
    ? `${cloud.failures.length} रिकॉर्ड की readings मिलाएँ।`
    : `${cloudFailureSummary(newest)}${cloud.failures.length > 1 ? ` (+${cloud.failures.length - 1})` : ''}`;

  return (
    <aside className="border-t border-rose-200 bg-rose-50 text-rose-950" aria-label="Supabase sync समस्या">
      <div className="mx-auto max-w-7xl px-3 py-2 text-xs sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0" role="status">
            <p className="font-bold">
              {summary}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              className="min-h-10 min-w-10 rounded-full border border-rose-300"
              aria-expanded={expanded}
              aria-controls="cloud-sync-details"
              aria-label={expanded ? 'Supabase समस्या समेटें' : 'Supabase समस्या खोलें'}
              onClick={onToggle}
            >
              {expanded ? '−' : 'ⓘ'}
            </button>
          </div>
        </div>
        {expanded && (
          <div id="cloud-sync-details">
            <div className="max-h-[25vh] overflow-y-auto" aria-live="polite">
              {cloud.failures.map((failure) => (
                <div key={failure.key} className="mt-1 min-w-0 break-words [overflow-wrap:anywhere]">
                  <p className="font-semibold">{failure.operations.join(' / ')}</p>
                  <p>{failure.message}</p>
                  <p className="text-rose-800">
                    {failure.status > 0 && `HTTP ${failure.status} · `}
                    {failure.code && `${failure.code} · `}
                    {formatTime.format(failure.at)}, {formatDate.format(failure.at).replaceAll('/', '-')}
                  </p>
                </div>
              ))}
            </div>
            <p className="mt-1">
              {busy ? 'Sync की जाँच चल रही है।' : cloud.nextRetryAt
                ? `अगली कोशिश ${formatTime.format(cloud.nextRetryAt)} बजे।`
                : 'अभी कोई retry निर्धारित नहीं है।'}
              {cloud.level === 'offline' && ' रिकॉर्ड फोन पर सुरक्षित हैं।'}
            </p>
            <div className="flex flex-wrap gap-3">
              <button type="button" disabled={busy} onClick={onRetry} className="min-h-11 font-bold underline disabled:opacity-50">दोबारा कोशिश करें</button>
              {hasConflict && <button type="button" className="min-h-11 font-bold underline" onClick={onConflicts}>डेटा मिलान खोलें</button>}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
