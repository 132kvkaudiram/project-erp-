# Kauriram v1.3.101

Android versionCode 108. Baseline v1.3.100.

Euron GPT-5.3 Instant and Coarena GPT-6 Luna work as selectable vision readers in ERP, Daily Energy and Supply Position. A selected reader goes first. The default fallback order continues with Euron, Coarena, Groq, Gemini, OpenRouter and TokenHarbor as eligible. A quota or model failure rests the affected route. Settings and the grid's OCR options show the order and distinguish an expired response from a busy server, quota, key or model failure.

A standalone handwritten numeric zero now remains in review until a second transcription agrees. The photo instruction explicitly describes the logsheet’s unslashed oval 0 and explains the waist and lobes of 8. A conflicting or unread result retains its evidence. Clear outage markers still follow the existing station rules. The same shape guidance applies to Supply timestamp reading. The shared image MIME detector now recognizes PNG.

On the three-hour phone sample, Coarena read a written 00 as 06. The final build now also routes a nonzero ERP current with a leading zero to review and rereads its three phase boxes for 33 kV. A decimal such as 0.6 in a load box keeps its ordinary meaning.

## Six proposals checked in v1.3.100

| Proposal | Status |
| --- | --- |
| ERP selective second read | Implemented. It revisits flagged crops. Plausible but incorrect in-range readings may still pass. |
| Grid confidence and printed rule snapping | Core implemented. Detected-line counts and weak-line review are visible. Snap is offered when evidence supports it. Separate calibrated row, column and perspective scores remain an extension. |
| Resume pending cells | Implemented and tested on VIVO. Pixels, geometry, selected hours and progress survived restart. |
| Camera outline to crop | Pending. Camera outline guides the frame. Grid detection runs independently on the still. |
| Reader status and fallback | Previously partial. This release adds the active order and a distinct timeout status. A complete model-level health matrix remains pending. |
| SAP latest reading confirmation | Implemented with browser fixtures. Exact point, date, time and value are required. A fresh production SAP write was outside this verification. |

## Validation

- 37 regression suites passed. They cover exact model and image payloads, pending-page fallback, cancellation, 0/8 disagreement, confirmation of an actual zero, literal outage markers, Daily and ERP review, and restart continuity.
- In a PC probe of two actual logsheet crops, both providers read the three 72s and three 8s correctly. Euron took 4.2 s and Coarena 9.8 s. These are individual requests. Timing and reading accuracy for full scans depend on the photo and provider.
- On VIVO, both selected readers returned Goel's 10:00 reading as 8 A on the 12 October logsheet. Euron returned its upstream model name as gpt-5.3-chat-latest. The initial three-hour scan with Euron used 37.2 s of scan time and 53.0 s from tapping Read. Coarena with Euron fallback used 56.1 s of scan time and 72.1 s from tapping Read. Both populated 56 of 60 fields at that stage. These totals include estimates, and the earlier Coarena result included the incorrect 06 described above.
- The final diagnostic APK rechecked 15:00 on VIVO. Coarena transcribed the three Tehsil phases as 08 / 00 / 06. The result stayed blank in phase review. This proves the app stopped that observed mistake. Correct zero acceptance was verified with an agreeing pair in the automated regression.
- v1.3.100 phone evidence includes 17 of 22 Daily readings populated and five held after about 148.5 s during provider failures. The eight-hour ERP result had 159 of 160 fields populated after retry, including 16 labelled estimates. No full-sheet accuracy score is claimed.
- APK signature, Android version, manifest and all 34 bundled web assets were checked. Existing OCR credentials were preserved. The service-role credential is excluded from the APK and archive.

APK SHA-256 `bb51cd5eb836fbf36345256fe495c70ae1279db05a10edf85cd0dbec41b49cac` (34,964,572 bytes).
