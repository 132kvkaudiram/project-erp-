# v1.3.90 — verified audit fixes

Base: published v1.3.89 source ZIP, hash verified in DEEP_AUDIT_VERIFICATION_2026-11-11.md. The previous workspace has a verified local backup under verification/audit-fixes-1.3.90; v1.3.89 report styles and image quality are retained.

1. Correct ERP temperature-key mapping and preserve estimate/approval provenance. Record uploaded hours only after SAP confirmation; retain old ambiguous markers for operator review instead of silently resubmitting.
2. Use one monthly reporting period for screen, print, PDF/JPG, filename and coverage. Preserve Hindi remarks in PDF. Keep existing station calculation conventions.
3. Persist AppSavy progress before delays; require linked Outage IDs; reconcile uncertain responses before another Create. Merge pending-storage fallbacks and surface persistence failures.
4. Prevent stale cloud writes and silent loss of local edits with conditional updates and retained conflict copies. Remove automatic production sample seeding. Review deployed-access prerequisites without breaking existing station devices.
5. Align OCR settings/messages with the actual model and overload policy; fix updater boolean handling and build portability; remove verified dead UI elements and credential literals from diagnostic scripts.
6. Add focused regressions, run relevant existing tests and web/Android builds. Inspect generated Hindi/monthly outputs and verify the new APK on the attached phone. Package Android source and update the change report, with live versus isolated evidence recorded separately.

Version target: 1.3.90 / Android versionCode 97. Publication and device claims will be made only after the corresponding checks succeed.
