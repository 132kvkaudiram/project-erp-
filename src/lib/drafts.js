/* ============================================================
   SESSION DRAFTS — owner rule 15-Nov-2026 (v1.3.98):
   "एक बार जो एंट्री कर दे वो डाटा सिंक हो जाए सबके फोन पर;
    फिर अगर कोई गलती से डाटा चेंज हो तो बिना Save दबाए वह
    बदलाव सिंक/सेव न हो — पुराना डाटा बना रहे।"

   इसलिए Daily Entry और Supply Position में auto-save हट गया है —
   बिना Save बटन दबाए किया गया बदलाव सिर्फ़ इस IN-MEMORY draft
   cache में रहता है:
     • tab बदलने / तारीख बदलने पर काम खोता नहीं (session के भीतर
       draft वापस मिलता है — operator का legit काम बचा रहे),
     • ऐप बंद/रीस्टार्ट पर draft मिट जाता है और सिर्फ़ सेव किया
       हुदा (भरोसेमंद) डेटा दिखता है — गलती का बदलाव कहीं नहीं
       जाता (न फोन पर, न cloud पर, न किसी और फोन पर)।
   ============================================================ */

const drafts = new Map();

const keyOf = (store, date) => `${store}::${date}`;

/** खुले तारीख़ों को बताने का event — pull ने कौन-कौन सी
 *  तारीख़ों पर नया cloud डेटा लगाया। DailyEntry / SupplyPosition
 *  इसी से live reload या "नया डेटा आया" banner दिखाते हैं। */
export const CLOUD_APPLIED_EVENT = 'kauriram:cloud-applied';

/** खुली कंपोनेंट्स को events मिलता है — यहाँसे हम रखा है ताकि sync.js
 *  और supplyDb.js दोनों इसे इस्तेमाल कर सकें (दोनों में यहाँवाला
 *  ऐप के भीतर है, पर modules आपस में परस्पर ठीक रेता) और
 *  कोई circular import न बने। */
export function notifyCloudApplied(store, dates) {
  if (!dates?.length || typeof window === 'undefined') return;
  for (const d of dates) markDraftCloudNewer(store, d);
  window.dispatchEvent(new CustomEvent(CLOUD_APPLIED_EVENT, { detail: { store, dates } }));
}

/** उस तारीख़ का चालू draft (या null)। Shape: { record, cloudNewer } */
export function getDraft(store, date) {
  return drafts.get(keyOf(store, date)) || null;
}

/** Draft रखो — record सीधा JSON-safe state snapshot है। */
export function setDraft(store, date, record) {
  try { drafts.set(keyOf(store, date), { record, cloudNewer: false }); } catch { /* non-serialisable — ignore */ }
}

/** Save/Discard के बाद draft हटाओ। */
export function clearDraft(store, date) {
  drafts.delete(keyOf(store, date));
}

/**
 * Cloud pull ने इस तारीख़ का नया सेव किया हुआ रिकॉर्ड लाया है — यदि
 * उस तारीख़ का कोई draft अभी भी pending है तो उसे चिह्नित कर दो ताकि
 * वापस खुलने पर banner दिखे: "किसी और फोन से नया सेव आया है"।
 */
export function markDraftCloudNewer(store, date) {
  const key = keyOf(store, date);
  const entry = drafts.get(key);
  if (entry && !entry.cloudNewer) drafts.set(key, { ...entry, cloudNewer: true });
}
