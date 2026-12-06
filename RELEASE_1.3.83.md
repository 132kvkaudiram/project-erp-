# v1.3.83 — 24 अक्टूबर 2026 — Android code90

## अंतिम रूप और कार्ययोजना

इस release में पहले से बाकी report branding, OCR choices, handwritten digit review और Android print का काम पूरा किया गया। मालिक की अंतिम रंग-पसंद प्राथमिक है: **हल्का saffron header, सफेद header text, सफेद/हल्की saffron reading surfaces और grey secondary text**। बीच में प्रस्तावित brown/gold header अंतिम APK में नहीं है। लाल error और हरे success indicators अलग पहचान रखते हैं।

1. साझा स्क्रीन/report palette, Daily/Monthly/Supply/MVA exports और print styles मिलाना।
2. पिछली reading को opt-in और Supply result inclusion को default-checked करना।
3. तीनों OCR flows में छोटे handwriting instructions; मूल पिक्सेल और हल्का grayscale साथ देना; संदिग्ध readings की सीमित पुनर्जाँच।
4. वास्तविक Android APK में फोटो, OCR, native export, print preview और मोबाइल layout जाँचना।
5. संशोधित APK के assets/hash, public download, manifest और Android सहित source ZIP/Desktop copy सत्यापित करना।

## स्क्रीन और exports

- `src/config/themePalette.js`, `tailwind.config.js`, `src/index.css`: पूरे React UI की साझा palette; forms/reading surfaces हल्के, muted borders, tabular digits, focus indicators और reduced-motion support। पुराने utility names compatibility के लिए रखे गए हैं।
- `Header.jsx`: light saffron (`#d58031`) header, white title, छोटे subtitle के पीछे अधिक contrast, icon की सफेद plate। `DailyEntry.jsx`: उसी hue का date banner/table header और हल्के section bands।
- `pdf.js`, `PrintDaily.jsx`, `TrippingReport.jsx`, `supplyImageGen.js`, `maximumLoad33.js`: matching report/print palette, व्यवस्थित station letterhead; Daily/Supply/MVA में header के बाएँ bundled icon, नीचे print area में बड़ा low-opacity watermark।
- `reportLogo.js`: local icon cache, transparent watermark artwork, clipped body bounds, bounded image-load wait। Canvas exports में opacity .08; Daily PDF/print .065 (PDF serialization precision से .06)। अंक opaque dark text में रहते हैं।
- Daily और Monthly PDF/JPG, Supply PDF/JPG, MVA JPG की visual verification हुई। Daily HTML print backgrounds ON/OFF दोनों में watermark छपता है। Default Daily/Monthly layouts एक A4 landscape page पर हैं।
- MVA में चयनित Daily तारीख से पिछला दिन, केवल कुल MVA, कोई समय/अलग readings नहीं; 18.2+8.9=27.1। Monthly में कोई नया MVA column नहीं।

## Android print

`print.js`, `MainActivity.java`, `PrintPlugin.java`: Capacitor nativePromise bridge और registered print adapter। Android preview के बंद होने तक print-only class रखी जाती है; adapter finish पर cleanup। पुरानी bridge call/जल्दी class हटने की समस्या ठीक हुई। Native print dialog खोलकर cancel किया गया; printer को कुछ नहीं भेजा गया।

## Daily Energy OCR

- फोटो के बाद **प्रीवियस reading भी पढ़ें** checkbox शुरू में बंद। नए फोटो/date पर reset। Tick होने पर ही previous OCR; अन्यथा 22 current boxes। दोनों columns का physical grid alignment बना रहता है। Difference/MF scan नहीं होते; calculation पहले की तरह app करता है।
- `meterReadingRules.js`, `OfflineOcrPanel.jsx`, `ErpGridAlignModal.jsx`, `dailyGridOcr.js`: explicit current-only selection, paired selection और resume संरक्षण। Saved previous missing हो तो user previous option या manual entry चुन सकता है।
- `dailyOcrContext.js`: केवल चयनित तारीख से पुराने valid records; एक दिन की duplicate rows decimal consensus नहीं बढ़ातीं। Reliable per-meter precision, trailing zero और manual override सुरक्षित; history से नया अंक नहीं गढ़ा जाता।
- `handwritingViews.js`: एक ही cell ID का मूल camera crop और हल्का enhanced rectified crop साथ। मूल source से pixels, बार-बार resized tile से enlargement नहीं।
- `dailyAccuracyReview.js`: decimal/order/pattern anomalies के छोटे batches, अधिकतम दो shared repair requests (missing-cell recovery और accuracy review उसी budget में)। Conflicting rereads को review में रखा जाता है; approved/manual values सुरक्षित।
- वास्तविक phone test, `IMG20261001171631.jpg`, 30 September: 22 current readings, 19 candidate values और 3 review items; 3 initial requests + 1 targeted request। Goyal prefix और reference-meter reading में कुछ सुधार मिला; कई handwritten digits अभी भी गलत/अस्पष्ट हैं। **19 filled का अर्थ 19 verified-correct नहीं है**। सही readings के लिए फोटो-review/approval जरूरी है।

## काला selection — वास्तविक फोन समस्या और fix

24 October के phone test में rotate करने के बाद original canvas pixels transparent और flattened preview black मिले। AI को भी blank/black tiles जा रहे थे। इसे theme opacity समझकर केवल रंग बदलना पर्याप्त नहीं था।

- `ocrCanvasRotation.js`: exact CPU pixel quarter-turn, source/channel preservation; large Android GPU rotated-canvas copy पर निर्भरता हटाई।
- `ErpGridAlignModal.jsx`: Daily/ERP auto/manual rotation में helper; blank/black source check before alignment। ERP unselected row tint .56 से .16 किया, जिससे आसपास के अंक दिखाई देते हैं।
- `ImageCropModal.jsx`: Supply/shared crop rotation उसी helper से। `erpStripScan.js`: loaded source pixels की जाँच; empty/black decoded image पर साफ error, AI quota नहीं खर्च होता।
- उसी Daily फोटो पर पुनः actual APK test: nonblack source/preview, auto selection और OCR लौटे। भौतिक photo blur को जादुई तरीके से हटाने का दावा नहीं।

## Supply Position / ERP handwriting

- `ocrCompactPrompts.js`: तीनों prompts में 7/2/3, 8/3/0, 1/7, 4/9 और faint decimal strokes पर ध्यान; unclear digit=null; duplicate image views एक ही reading/event हैं।
- `remarksPhoto.js`: original-color remarks, gently enhanced grayscale copy और बड़ा time gutter एक request image में। मूल view के pixels unchanged; original image से हर copy एक बार बनती है।
- `SupplyPosition.jsx`, `RemarksEventsPanel.jsx`, `UserManual.jsx`: OCR results सभी checked; user uncheck करके Apply से बाहर कर सकता है। Low-confidence/incomplete warnings कायम।
- वास्तविक Groq test में remarks result लौटा, लेकिन capacitor के enum और literal quote उलटे थे (`close` को OFF, `open` को ON)। `remarksTimelineNormalization.js` अब स्पष्ट, non-negated quote को प्राथमिकता देता है: capacitor close=ON/open=OFF। `test_capacitor_literal_action.mjs` में 18:00–24:00 =360min; ambiguous text/time में मनमाना सुधार नहीं। Live model ने 24:00 को21:00 भी पढ़ा था: इसका timestamp स्वतः सही मानकर नहीं बदला गया; यह accuracy सीमा report में सुरक्षित है।
- TokenHarbor Supply कोशिश 31s पर timeout हुई; अलग Groq कोशिश11.2s में result लाई। इसे उसी request की automatic fallback सफलता नहीं कहा गया है। मौजूदा provider fallback logic कायम।
- `cloudGridOcr.js`: ERP focused/missing-cell retry में मूल+grayscale views; पहली pass में extra requests नहीं। Peak half-hour physical row mapping सुरक्षित।
- 12 October logsheet,07:00, actual APK: auto alignment35.98s, OCR30.87s, 17/20 candidate readings (2 temperature estimates),3 review/missing; business records unchanged। दूसरी14October filename वाली photo पर auto selection नहीं मिला, और AI call रोकी गई—manual alignment आवश्यक। सभी photos पर100% automatic claim नहीं।

## सत्यापन और सीमाएँ

Proof directory: `verification/mobile-keys-1.3.83/`। केवल चुना फोन `005162713722563C` इस्तेमाल हुआ; VIVO पर कोई action नहीं। OCR harness ने Apply/Save/SAP/Appsavy या recipient messaging नहीं की; scan cache/provider restore और business data hash checks हुए।

- `theme/report.json`: Daily, Supply, ERP, Tripping, Monthly screen navigation; no page overflow; तीनों OCR sections में एक photo entry; white icon plate।
- `browser-reports/report.json`: Daily/Monthly/Supply PDF + JPG, MVA JPG, HTML print; no external requests/business writes; no logo/text overlap।
- `005162713722563C/ocr-choices/report.json`: current-only22, checkbox paired44, off22/reset; Supply checked/uncheck behavior।
- `005162713722563C/report-branding/report.json`: native file/export handoff और print preview lifecycle। Shares intercepted; कोई message नहीं भेजा गया।
- `daily-cpu-rotation/report.json`, `erp-12oct/report.json`, `supply-handwriting-groq/report.json`: वास्तविक phone network OCR, सीमाओं सहित ऊपर संक्षेप।
- Regression scripts: canvas rotation, Daily accuracy/current-only/paired/resume/context, compact prompts, focused retry, source crop, remarks original-pixel preparation, capacitor literal action, remarks time guard, Argon remarks, ERP peak rows। Source integrity:146 files,417 imports,0 issues।
- Vite/Android build pass। Existing bundle-size, dependency flatDir और pdfjs eval warnings nonfatal रहे; upgrade/dependency redesign इस release का scope नहीं।
- Free AI capacity/accuracy की स्थायी guarantee नहीं; server rate limits app खत्म नहीं कर सकता। पीले boxes छिपाए नहीं गए; चुने हुए readings की review user कर सकता है। नया SAP production upload इस release में नहीं दोहराया गया।

## वितरण

APK `releases/Kauriram-Energy-v1.3.83.apk`, versionCode90। Final hash/size: `apk-verification.json`। Public APK को पूरा डाउनलोड कर SHA-256 मिलाने के बाद ही `published-manifest.json` द्वारा channel publication की पुष्टि। `resumable-state.json` केवल जारी upload का प्रमाण है, publication का नहीं।

Source `releases/Kauriram-Codebase-v1.3.83.zip` में Android, आवश्यक sources, scripts, MD और पहले से अधिकृत OCR env configuration; node_modules/Gradle caches/service-role credential बाहर। Desktop folder `Kauriram-v1.3.83` में APK/ZIP/reports और verified copy receipt। `source-package-audit.json` तथा `desktop-delivery.json` size/hash की authoritative receipts हैं।
