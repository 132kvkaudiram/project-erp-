import {SUPPLY_FEEDERS} from '../config/supplyFeeders.js';

export function supplyEquipmentLabel(value) {
  return SUPPLY_FEEDERS.find(f=>f.id===value)?.name || String(value||'उपकरण का नाम स्पष्ट नहीं');
}
export function readableSupplyWarning(value) {
  let text=String(value||'');
  for(const feeder of [...SUPPLY_FEEDERS].sort((a,b)=>b.id.length-a.id.length)) {
    text=text.replace(new RegExp(`(^|[^a-z0-9_])${feeder.id}(?=$|[^a-z0-9_])`,'gi'),(_,prefix)=>prefix+feeder.name);
  }
  return text.replace(/^DROPPED unusable event:\s*/,'अधूरी entry — ');
}
// Preserve every warning, including entries that could not become an event.
// No event/reading is invented from an absent name or an absent timestamp.
export function supplyReviewWarnings(remarks) {
  const warnings=(remarks?.__warnings||[]).map(readableSupplyWarning);
  for(const ev of remarks?.events||[]) {
    if(ev.timeEvidenceReason)warnings.push(readableSupplyWarning(ev.timeEvidenceReason));
    if(!ev.startTime||!ev.endTime)warnings.push(`${supplyEquipmentLabel(ev.feederId)} · ${ev.startTime||'?'}–${ev.endTime||'?'}: ${!ev.startTime?'शुरुआत':'वापसी / OFF'} का समय नहीं मिला।`);
  }
  return [...new Set(warnings.filter(Boolean))];
}
