# v1.4.15 audit implementation plan

## चरण और सत्यापन

| चरण | कार्य | संबंधित regression |
|---|---|---|
| 1 | Boundary tolerance, warning/error deduplication | test_erp_grid_review, test_erp_grid_alignment |
| 2 | Column detection provenance, registration support और pattern offset | test_erp_grid_mesh, test_grid_boundary_fallback |
| 3 | Selected-hour weak-line severity | test_erp_grid_review |
| 4 | Raw ERP shift checks, direct/grid flow और approval exemptions | test_erp_shift_gate, test_erp_power_decimals, test_transformer_power, test_v101_provider_integration |
| 5 | Daily spare-row geometry | test_daily_grid_alignment, test_daily_corrections |
| 6 | Anchor current guard | test_reference_erp_phases |
| 7 | Preview Blob lifecycle, temporary canvas release और OOM logging | test_ocr_canvas_rotation, test_grid_photo_resources, test_grid_canvas_loading |
| 8 | UFR missing time | test_ufr_feeder_guard |
| 9 | Six failures diagnosis तथा stale cloud pull correction | test_erp_upload, test_tripping_pipeline, test_v90_cloud |
| 10 | तीन असली फोटो, geometry strict result और live OCR read-only test | scripts/mobile_photo_suite_verify.mjs, scripts/audit_grid_photos.mjs |

## Acceptance

साफ़ फोटो पर नया geometry blocking लागू करने के लिए 0 errors और 2 से कम warnings आवश्यक हैं। Historical faulty OCR response पर shift gate में error आवश्यक है। दोनों मानदंड साथ मिलने पर ही strict rules को सामान्य workflow में सक्रिय करें। तब तक नया संकेत समीक्षा में दिखेगा। Final signed APK का version, signature, asset comparison और installed readback अलग सत्यापित किए जाएँ।

