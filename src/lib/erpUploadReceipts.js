// Only a SAP result is a receipt. Old versions also marked file sharing as
// uploaded, so retain those ambiguous markers for review rather than resend.
const receiptKey = date => `erp_receipts_v2_${date}`;
const read = (store, key, fallback) => { try { return JSON.parse(store.getItem(key)) ?? fallback; } catch { return fallback; } };
const hours = values => [...new Set((Array.isArray(values) ? values : []).map(Number).filter(Number.isFinite))].sort((a,b)=>a-b);
export function getErpUploadState(date, store = localStorage) {
  const receipt = read(store, receiptKey(date), {});
  const confirmed = hours(receipt.confirmed);
  const reviewed = hours(receipt.reviewedLegacy);
  const legacy = hours(read(store, `erp_uploaded_${date}`, []));
  return {confirmed, legacy:legacy.filter(h=>!confirmed.includes(h)&&!reviewed.includes(h))};
}
export function recordErpSapReceipt(date, selected, result, store = localStorage) {
  if (result?.ok !== true || result?.sapConfirmed !== true) return false;
  const old = read(store, receiptKey(date), {});
  store.setItem(receiptKey(date), JSON.stringify({...old,confirmed:hours([...(old.confirmed||[]),...selected]),lastReceipt:{at:Date.now(),count:result.readingCount,filename:result.filename}}));
  return true;
}
export function reviewLegacyErpHours(date, selected, store = localStorage) {
  const old = read(store, receiptKey(date), {});
  store.setItem(receiptKey(date),JSON.stringify({...old,reviewedLegacy:hours([...(old.reviewedLegacy||[]),...selected])}));
}
