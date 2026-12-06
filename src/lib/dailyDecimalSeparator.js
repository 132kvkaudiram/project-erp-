// Some handwritten energy meters use a short internal dash as their decimal
// separator. This is only a review suggestion; never turn it into an accepted
// OCR value or use history to insert a separator into an unseparated number.
export function dailyDecimalSeparatorSuggestion(raw, hint = {}) {
  const dp = hint?.dp;
  if (!Number.isInteger(dp) || dp < 1 || dp > 6 ||
      !['operator', 'saved-history'].includes(hint?.source)) return null;
  const text = String(raw ?? '').trim().replace(/[०-९]/g, d => '०१२३४५६७८९'.indexOf(d));
  const match = text.match(/^(\d{1,12})[-‐‑–—](\d{1,6})$/);
  if (!match || match[2].length !== dp) return null;
  return {
    suggested: `${match[1]}.${match[2]}`,
    status: 'meter-decimal-review',
    reason: `OCR में “${text}” मिला। इस मीटर की दर्ज दशमलव जगह ${dp} से बीच का चिन्ह मेल खाता है; फोटो और पिछली/वर्तमान जोड़ी देखकर पुष्टि करें। यह सुझाव अपने-आप स्वीकार नहीं हुआ है।`,
  };
}
