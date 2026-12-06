import React from 'react';

/** A compact, complete list: expand only the selected hour you want to fix. */
export default function ErpMissingReadingsPanel({summary, onSelectCell}) {
  if (!summary?.total) return null;
  return <details className="card p-3 no-print scroll-mt-24 border-amber-200 bg-amber-50/60" data-erp-missing-readings data-erp-missing-count={summary.total}>
    <summary className="cursor-pointer text-sm text-amber-950" data-erp-missing-summary>
      <strong>अधूरी readings ({summary.total})</strong>
      <span className="text-xs ml-2">{summary.groups.length} चुने घंटे · equipment और खाली खाने देखें</span>
    </summary>
    <p className="text-xs text-amber-900 mt-2">केवल चुने घंटों के खाली खाने हैं। नीचे reading पर टैप करके टेबल में भरें, या फोटो/ग्रिड जाँचकर दोबारा पढ़ें। खाली खाने अपने आप zero नहीं बनते।</p>
    <div className="mt-2 max-h-80 overflow-auto space-y-2">
      {summary.groups.map(group => <details key={group.hour} className="rounded-lg border border-amber-200 bg-white p-2" data-erp-missing-hour={group.hour}>
        <summary className="cursor-pointer font-semibold text-xs text-slate-800">{group.label} · {group.readings.length} reading खाली</summary>
        <ul className="mt-2 space-y-2">
          {group.readings.map(item => <li key={item.key} className="border-t border-slate-100 pt-2 text-xs break-words" data-erp-missing-cell={`${group.hour}:${item.key}`}>
            <button type="button" className="text-left w-full text-teal-800 underline decoration-dotted underline-offset-2 min-h-[44px]" onClick={() => onSelectCell?.(group.hour, item.key)} aria-label={`${group.label} ${item.equipment} ${item.reading} भरें`}>
              <strong>{item.equipment}</strong><br/>{item.reading} · {item.key} / MP {item.mp}
            </button>
            <p className="text-amber-900 mt-1">{item.reason}</p>
          </li>)}
        </ul>
      </details>)}
    </div>
  </details>;
}
