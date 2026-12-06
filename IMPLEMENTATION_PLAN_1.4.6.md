# ERP box OCR implementation and verification — v1.4.6

## Implemented

1. Keep the existing paper outline, perspective correction, printed-grid detection and manual corner adjustment.
2. Read the selected hours once, then send only missing, low-confidence, out-of-range, decimal-conflicting or visually ambiguous boxes to the focused re-read queue.
3. Place original and grayscale versions of each focused box next to one another so the vision provider receives larger handwritten evidence without increasing the number of boxes.
4. Apply field-aware confidence floors while retaining all domain limits and 8/0 confusion checks.
5. Cross-check transformer MW with `Amp / 5` and MVA with `Amp / 4.89`. Preserve the original candidate and source crop; never replace a photographed value automatically from the formula.
6. Block an unconfirmed positive whole-number MW at TXT generation. Keep ratio, overrating, missing-cell and explicit-status safeguards in the final upload gate.
7. Distinguish provider quota, timeout, authentication and unavailable-model states. Skip a provider only for the appropriate cooldown window and continue the remaining focused boxes with the next configured provider.

## Acceptance criteria

- A clear in-range phase is accepted without an unnecessary three-phase re-read.
- A possible 8/0, missing decimal or conflicting provider result remains in review.
- A formula mismatch shows both the photo candidate and calculated suggestion; only an operator action can approve or correct it.
- Pending boxes survive the partial scan flow and can be retried without re-uploading or rereading the complete page.
- No scan-only test transfers data to the ERP table or SAP.

## Evidence and limits

- Automated regression: 38/38 passed.
- Real-photo mobile baseline: 108/176 readings safe after targeted retry; 68 intentionally remained for review on v1.4.5. This baseline proves the gate prevents unsafe transfer, not that the provider read every box.
- v1.4.6 must be accepted through the normal update channel and checked on the same phone. Provider availability is external and can still affect scan completion time.
