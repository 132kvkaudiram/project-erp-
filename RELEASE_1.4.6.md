# Kauriram v1.4.6

Android build 114. This release focuses on safer and faster box-level OCR for the Upload to ERP workflow.

## Operational changes

- A focused re-read now sends original and grayscale evidence side by side. The same image budget shows each handwritten box at a larger effective size instead of stacking a long portrait strip.
- Clear current, voltage, temperature and transformer-power samples use field-aware confidence thresholds. Plausible phase readings are no longer re-read solely because a provider returned a generic 0.85 confidence.
- Numeric safety remains strict for blank cells, decimal mismatch, range violations, conflicting reads and handwritten 8/0, 7/2 and 3/8 ambiguity.
- Transformer MW is cross-checked against `Amp / 5`; MVA is cross-checked against `Amp / 4.89`. A large mismatch never silently rewrites the photographed value: the box is held for operator review and the formula result is shown only as a suggestion.
- Positive whole-number MW values cannot enter the SAP TXT unless the operator has explicitly confirmed or corrected them.
- Coarena requests use the response budget and no-reasoning mode required for a complete structured response. Euron daily-allowance HTTP 403 responses are shown as quota exhaustion until the next UTC reset, not as an invalid key.

## Verification

- Production web build completed.
- Android release build completed with versionCode 114.
- The complete regression suite passed 38/38 checks, with dedicated tests for focused crops, provider handling, Daily Energy accuracy, transformer power and ERP decimal guards.
- On the real 17 November 17:00–24:00 logsheet, the grid locked to 93 of 94 lines. The prior mobile build safely held conflicting or incomplete boxes instead of transferring them to SAP; no duplicate ERP upload was performed during this verification.

## Known live-provider limits

- Gemini may still time out while its service is overloaded.
- Euron's daily token allowance can be exhausted until its UTC reset.
- Coarena can return a complete response but is not trusted to repair decimals without the app's photo, range and formula checks.
- A yellow/red box remains a required operator review. This release improves evidence and validation; it does not claim that every handwritten digit can be inferred automatically.
