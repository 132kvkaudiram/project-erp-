# Kauriram v1.4.15 — Grid, ERP OCR और cloud sync audit

दिनांक 10-12-2026 · Android versionCode 123

## लागू सुधार

1. `erpGridReview.js` और `erpGridAlignment.js` में अलग warning/error deduplication, ±0.5 px सीमा tolerance और reference grid न होने पर सही boundary index।
2. `offlineGrid.js` और `erpGridMesh.js` में column detection mode, registration support, template/weak registration संकेत और चौड़ाई का offset। Weak registration तथा बाहरी अस्पष्ट line का संयुक्त संकेत और selected-hour weak segment की severity का मूल्यांकन।
3. ERP raw OCR के लिए `erpShiftGate.js`। पाँच feeder limits, 33 kV के 400 A के नियम, V132 के 80–160 outer bounds, MW>MVA×1.05, दोनों transformer का MW/MVA अनुपात 2±0.35 और पड़ोसी feeder सीमा के बेहतर match का संकेत। Raw phase evidence तथा manual approval का ध्यान। Direct OCR में MVA केवल cross-check के लिए पढ़ा जाता है।
4. Daily Energy में दो physical rows वाले meter की ऊँचाई और स्थिर meter IDs की जाँच। फोटो से पुनः मिलाने के लिए meter-specific सूचना।
5. Reference-phase estimation में सीमा से अधिक anchor के लिए नए companion नहीं बनते। Operator-approved literal anchor सुरक्षित रहता है।
6. Grid फोटो के preview में JPEG Blob URL और revoke, पाँच distributed strips से pixel sanity, temporary canvas cleanup, abort guards और OOM का OCR issue log किया जाना। OCR हेतु मूल कैमरा pixels तथा lossless handoff सुरक्षित।
7. UFR के खाली trip time के लिए अलग प्रारंभ समय भरने का संदेश।
8. वास्तविक cloud sync race में पुराने SELECT snapshot से हाल की push को overwrite करने की समस्या ठीक। Cloud revision baseline से stale snapshot की पहचान।

## Blocking acceptance

नए geometry severity और अतिरिक्त shift संकेत रोज़ के workflow में समीक्षा के रूप में उपलब्ध हैं। `enforceAuditRules:true` के परीक्षण से संभावित blocking परिणाम निकाला गया है। Clean फोटो के लिए 0 errors मिले लेकिन 3 warnings रहीं। उपयोगकर्ता की 2 से कम warnings की acceptance शर्त के लिए production enforcement को अभी सक्रिय नहीं किया गया। वास्तविक 400 A upload सुरक्षा और पहले से लागू reading validation काम करते हैं।

## पहले के छह failing assertions

| Test | Expected | Actual before | निर्णय |
|---|---|---|---|
| expandCanonicalGrid phase spread | ±3–4 from 121 | 120 (±1) | स्टेशन का वर्तमान ±1–3 rule सही, पुरानी expectation सुधारी |
| all-keys 429 popup | literal retry सूचना | अगली कोशिश और अज्ञात reset time का स्पष्ट संदेश | stale text assertion, honest message सत्यापित |
| T99 quota fast-fail | 6 mock requests | 0 | पिछले scenario का provider cooldown, isolated test clock |
| prose response | invalid JSON + photo hint | पिछले scenario का quota | cooldown isolation, वास्तविक prose hint सत्यापित |
| offline tripping survives | Bansgaon Tehsil OC 4 | 0 | वास्तविक stale cloud pull race, source fix |
| Gajpur after pulls | OC 3 | 2 | उसी race का source fix |

ERP suite 77/77, tripping pipeline 28/28। Cloud mirror test में stale bulk read का regression जोड़ा। Mobile OCR recovery में mock time isolation भी आवश्यक था, 17/17 functional checks पास। कुल 24 चयनित regression scripts पास (22 मुख्य scripts और provider integration तथा compact prompts की 2 अतिरिक्त scripts)। दो अलग पुरानी suites में ज्ञात test harness समस्याएँ बची हैं (remarks deletion tombstone expectation और audit5 mock seed)।

## Build verification

- Non-debuggable signed release APK 34,984,447 bytes।
- SHA-256 `6766bdd35d1ea6ac7b45c4d3bc80519a4eef67bb0fe24e88a317e39f3dbac1f0`
- 32/32 packaged web assets का hash dist से मेल खाता है।
- Android package `com.kauriram.energy` versionName 1.4.15, versionCode 123।
- कोई नया SAP अपलोड, energy save या tripping business-record edit परीक्षण में नहीं किया गया।

## फोन फोटो की जाँच

VIVO 10BD4K01930007X उपयोगकर्ता की अनुमति से परीक्षण किया गया। CDP Runtime.getHeapUsage से alignment के समय 200 ms interval के JS heap samples लिए गए। Native bitmap/GPU memory इसमें शामिल नहीं होती।




### तीन ERP फोटो के परिणाम

| फोटो | columnDetection | Registration support | Strict errors | Warnings | OCR भरे / कुल | Alignment | Live OCR | Peak JS heap MiB |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 5 दिसम्बर साफ़ फोटो, 09:00 | `global-rule-registration` | 96.83% | 0 | 3 | 22/22 | 3.82s | 38.8s | 54.76 |
| पुरानी 18-11 फोटो, 17:00 (तारीख अपुष्ट) | `global-rule-registration` | 98.41% | 0 | 3 | 17/22 | 3.19s | 125.0s | 71.96 |
| 4 दिसम्बर टेढ़ी फोटो, 18–22 | `weighted-template` | 4.76% | 2 | 38 | 91/110 | 4.27s | 165.2s | 68.32 |

फोटो geometry दोनों अंतिम WebView builds पर समान रही। Live OCR परिणाम उन्हीं फोन के diagnostic builds से हैं। अंतिम encoding सुधार के बाद सभी तीन फोटो का grid, handoff और request preview पुनः जाँचा गया। किसी OCR result को ERP/SAP में apply या upload नहीं किया गया।

#### 5 दिसम्बर साफ़ फोटो, 09:00

- Errors `[]`
- Warnings `column-template, weak:xs:0, weak:xs:64`
- Raw ERP shift gate `{"ok":true,"errors":[],"warnings":[]}`
- JS heap baseline 11.21 MiB, sampled peak 54.76 MiB, 17 samples।
- फोटो grid evidence `verification/mobile-keys-1.4.15/vivo-speed-clean/report.json` और OCR evidence `verification/mobile-keys-1.4.15/vivo-clean-retry/report.json`।

#### पुरानी 18-11 फोटो, 17:00 (तारीख अपुष्ट)

- Errors `[]`
- Warnings `photo-edge, column-template, weak:xs:64`
- Raw ERP shift gate `{"ok":true,"errors":[],"warnings":[]}`
- JS heap baseline 52.73 MiB, sampled peak 71.96 MiB, 12 samples।
- फोटो grid evidence `verification/mobile-keys-1.4.15/vivo-speed-historic/report.json` और OCR evidence `verification/mobile-keys-1.4.15/vivo-historic/report.json`।

#### 4 दिसम्बर टेढ़ी फोटो, 18–22

- Errors `column-shift-suspected, weak:xs:1`
- Warnings `column-template, weak:xs:64, segment:xs:2:569:637, segment:xs:3:511:559, segment:xs:21:749:801, segment:xs:22:735:805, segment:xs:26:695:753, segment:xs:27:689:755, segment:xs:28:725:824, segment:xs:31:749:803, segment:xs:32:759:821, segment:xs:33:741:809, segment:xs:34:747:824, segment:xs:35:747:824, segment:xs:36:701:767, segment:xs:37:697:769, segment:xs:38:693:761, segment:xs:39:689:753, segment:xs:40:645:677, segment:xs:40:707:733, segment:xs:41:675:751, segment:xs:42:655:725, segment:xs:43:639:717, segment:xs:44:631:697, segment:xs:45:621:695, segment:xs:46:615:689, segment:xs:47:615:683, segment:xs:48:631:705, segment:xs:49:629:705, segment:xs:50:635:703, segment:xs:51:641:709, segment:xs:52:637:729, segment:xs:53:673:747, segment:xs:54:687:763, segment:xs:55:711:749, segment:xs:56:737:824, segment:xs:57:743:801, segment:xs:58:761:824`
- Raw ERP shift gate `{"ok":true,"errors":[],"warnings":[]}`
- JS heap baseline 59.77 MiB, sampled peak 68.32 MiB, 16 samples।
- फोटो grid evidence `verification/mobile-keys-1.4.15/vivo-speed-peak/report.json` और OCR evidence `verification/mobile-keys-1.4.15/vivo-final-peak-retry/report.json`।

### पुराने column-shift की पुष्टि

पुरानी फोटो के नए scan ने 17/22 फ़ील्ड लौटाए, 5 review में रहे। वर्तमान registration 98.41% है। उसी फोटो से पहले रिकॉर्ड किए गए OCR उत्तर (v1.4.5 Coarena) को नए raw gate में चलाने पर `mwmva:17:TF1` और `mwmva:17:TF2` errors मिले। पुराने उत्तर में 40.2 MW/19.2 MVA तथा 56 MW/6.1 MVA थे। Ratio warnings `tfdouble:17:LOAD`, `tfdouble:17:MVA` भी निकलीं। यह deterministic replay था।

Peak-photo पर 22:00 में 10 MVA II के Y phase में लिखे 38 को OCR ने 8 पढ़ा। Raw value 8 अनुमत range के भीतर होने से numerical gate ने इसे नहीं पकड़ा। Geometry strict review ने `column-shift-suspected` और `weak:xs:1` पहले ही पकड़े। इस फोटो के लिए manual grid/reading review आवश्यक है। केवल filled-count को accuracy नहीं माना गया है।

### Daily Energy

- दोनों दी गई फोटो से Previous/Present का grid फोन पर स्वतः मिला। प्रत्येक में 25 physical rows → 22 logical meter IDs, 2 columns। दोनों में spare-row height mismatch शून्य।
- साफ़ फोटो 6.43 s और दूसरी फोटो 8.04 s। यह alignment और handoff जाँच है, live Daily OCR नहीं।

### फोन पर गति का वास्तविक सुधार

VIVO WebView में समान 3382×1880 फोटो के JPEG encoding में toBlob 4.13 s और synchronous toDataURL 0.20 s लगा। compressed JPEG bytes को Blob बनाकर preview URL revoke किया जाता है। Lossless handoff अलग रहता है। तीन ERP फोटो पर alignment क्रमशः 28.8→3.8 s, 7.8→3.2 s, 29.4→4.3 s हुआ। JS heap में native/GPU canvas memory सम्मिलित नहीं है और लगातार tests में baseline अलग था।

### अंतिम APK readback

- VIVO 10BD4K01930007X पर signed non-debuggable release स्थापित, versionName 1.4.15 / versionCode 123।
- फोन के base.apk SHA-256 का packaged release से पूर्ण मिलान और MainActivity का launch सत्यापित।
- सार्वजनिक update channel की release acceptance लंबित है क्योंकि clean photo में 3 warnings हैं। Strict audit rules advisory mode में हैं।
