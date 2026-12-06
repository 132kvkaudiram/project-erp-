# v1.3.70 — ERP और Daily Energy OCR सुधार

Android versionCode 77। यह बदलाव छूटे model जवाब, बार-बार resampling से अंक धुंधले होने और Daily Previous/Present की कमजोर दृश्य प्रस्तुति को संबोधित करता है। Auto-selection की मौजूदा printed-line mesh, चार कोनों की पुष्टि और manual adjustment बने रहते हैं।

## योजना और पूरा implementation

1. उसी फोन APK में उसी फोटो का baseline लें; OCR failure और validation द्वारा रोकी reading को अलग करें।
2. Curved mesh और perspective map को जोड़कर सीधे original photo से अंतिम OCR tile बनाएँ। पहले flattened preview को बड़ा करके दूसरा resampling होता था।
3. Daily के प्रत्येक Previous/Present crop को 420px चौड़ा, उसके वास्तविक aspect के अनुकूल ऊँचा बनाएं; खाली padding कम करें। एक request में अधिकतम आठ मीटरों की जोड़ी। Sparse ERP retry में खाली lanes हटाएँ।
4. गायब ID, null/blank या invalid-format जवाबों को अधिकतम दो छोटे 16-box recovery requests में दोबारा पढ़ें। वही 210-second total deadline; provider fallback अपना page deadline साझा करता है। विरोधी/कम-confidence numeric readings के safeguards अपने-आप ढीले न हों।
5. Daily retry में केवल pending IDs का उत्तर माँगें, लेकिन accepted साथी Previous/Present फोटो को CONTEXT के रूप में साथ दिखाएँ। Accepted/manual readings सुरक्षित रखें।
6. Numeric JSON values चुपचाप null न हों; finite nonnegative values का literal string और original rawType रखें। Decimal-place, range, chronology और history checks लागू रहें। Duplicate/unknown IDs को स्थानांतरित न करें।
7. अधूरे labelled responses को page cache में न रखें और पुराना अधूरा cache दोबारा उपयोग न करें। UI में responded/unattempted/missing/unread/review/estimated counts अलग दिखाएँ।
8. Regression tests, वास्तविक फोन OCR, APK assets/signature, channel publication और Android सहित Desktop ZIP जाँचें।

## बदली मुख्य फाइलें

| File | उद्देश्य |
| --- | --- |
| src/lib/gridSourceCrop.js | Original camera pixels → composed curved/perspective final tile; immutable source buffer cache; manual boundaries और grouped spare rows |
| src/lib/offlineGrid.js | Direct source tile, fallback for legacy/manual crops, aspect-based Daily height |
| src/lib/dailyGridPage.js | Compact paired page, original prepared tile बिना resize, retry CONTEXT label |
| src/lib/dailyGridOcr.js | 420px paired crops, companion context, bounded recovery, coverage |
| src/lib/cloudGridOcr.js | Sparse page layout, JSON numeric preservation, recovery, reference-phase resume coverage |
| src/lib/ocrGridRecovery.js | Two-request cap, cancellation/deadline handling, missing-response plan and honest counters |
| src/lib/cloudVision.js | Incomplete-answer cache protection |
| src/lib/ocrCompactPrompts.js | Version 3 compact prompts; clear photographed digits take priority over history; no invented decimals |
| src/components/OfflineOcrPanel.jsx | Separate incomplete/unread/review counts |
| scripts/test_grid_source_crop.mjs | Pixel-level curved/fractional/manual/grouped-row regression |
| scripts/test_grid_recovery.mjs | Omission recovery cap, numeric values, quota/cancel, paired context |
| scripts/mobile_daily_accuracy_verify.mjs | Same-photo full-register scan through installed APK without Apply/Save/SAP |

## Baseline: वास्तविक v1.3.69 APK, 17 अक्टूबर

- Daily: IMG_20261013_174816_1.jpg, 12 October, full-register automatic selection, तीन requests, 44 returned values; 23 accepted, 12 previous-form mismatch, 2 decimal/order, 2 decimal-profile और 5 weak. यह accepted-count है, human-certified accuracy नहीं।
- ERP: IMG20261014161816.jpg, 10 October, 07–14 घंटे, Y reference phase + Oil anchor; 91/94 grid lines; तीन completed pages, 154/160 populated readings, जिनमें तापमान अनुमान शामिल हैं। Groq और Gemini fallback दोनों चले; 58,962ms।
- इसलिए केवल grid-line count से reading accuracy साबित नहीं होती। Saved Previous गलत हो या photo/date अलग हो तो mismatch review फिर भी आवश्यक है।

## परीक्षण और सीमाएँ

Cloud parser, Daily long-number/decimal/pair checks, partial resume, reference phase resume, original pixel crop, curved mesh, column detector/header, complete-cell boundaries, provider quota handover, prompt/context और cache tests पास हुए। Direct composed pixel sampling reference से rounding की एक intensity unit के भीतर है।

Auto recovery केवल missing/null/invalid output के लिए है; temperature/ratio/history conflicts, duplicate IDs, contradictory rereads और low-confidence numbers review में रहते हैं। सभी providers unavailable होने पर requests बार-बार नहीं घूमतीं; पढ़े परिणाम सुरक्षित रहते हैं और शेष boxes का count दिखता है। Quota unlimited होने या पहले से camera-blurred अंक लौट आने का दावा नहीं है।

Daily Difference/Units/MF calculations, saved business readings और SAP submission behavior नहीं बदले। परीक्षण में extracted values को business form में Apply या SAP में Execute नहीं किया गया।

## अंतिम फोन और वितरण प्रमाण

इस release के phone-result JSON, screenshots, APK verification और publication/source-package receipts `verification/mobile-keys-1.3.70/` में हैं। अंतिम परिणाम नीचे जोड़े जाते हैं।

### वास्तविक scan परिणाम

| जाँच | v1.3.69 baseline | v1.3.70 |
| --- | --- | --- |
| Daily पूरे पेज के 44 boxes | 44 जवाब; 23 readings accepted | 44 जवाब; 26 accepted; 18 review |
| ERP 07–14 घंटे, 144 photo boxes | 154/160 populated readings | 144/144 जवाब; 156/160 populated; 4 review |
| ERP inferred temperatures | अनुमान सहित count | 16 temperature estimates अलग चिह्नित |
| Transport/incomplete output | दोनों baseline passes complete | 0 missing IDs, 0 unattempted, 0 null |

Daily का first live pass 44,290ms; Groq और **OpenRouter free · dots-studio/dots-3-note-preview:free** दोनों से replies आए। ERP first live pass 61,302ms (UI total), वही दोनों providers। Gemini fallback प्रयास भी status में दिखा, पर अंतिम नए results में सफल models Groq/OpenRouter हैं।

Daily में 12 previous-form-mismatch, 4 decimal/order और 2 decimal-profile values review में हैं। कुछ सुधारों के साथ model variability भी रही: row14 Present का छूटा decimal (`443492` → `44349.2`) और row15 के अतिरिक्त leading digit का हटना दिखा; दूसरी readings में अब भी भ्रम है। इसलिए 26/44 को certified accuracy न समझें। पहली जोड़ी, 0.15, 15078, 1235.138/1236.083 जैसे स्पष्ट examples preview में देखे गए; सभी 44 का independent ground truth उपलब्ध नहीं है।

ERP में 07:00 और 08:00 के transformer currents में handwritten 7 को 9 पढ़ने से `92/36`, `96/38` मिला; ±3 station ratio check ने चारों रोके। Preview में क्रमशः `72`, `76` दिखाई देते हैं। Ratio से अंक अपने-आप बदलकर नहीं भरे। अन्य 156 में 16 अनुमान शामिल हैं; पूरे 160 को human-verified सही नहीं कहा गया।

अंतिम empty-string recovery correction के बाद APK फिर build/install किया गया। Daily के वही तीन complete pages cache से मिले: 26 accepted, 18 review, कोई अतिरिक्त cloud scan जरूरी नहीं पड़ा। Empty response से valid recovery की regression अलग से पास है। Live scan में सभी IDs पहले ही मिले थे, इसलिए 2-request automatic omission recovery इस बार trigger नहीं हुई; उसका interrupted/missing-response/cancel test simulated provider responses से हुआ है।

### अंतिम build

APK `releases/Kauriram-Energy-v1.3.70.apk`, **38,063,316 bytes**। SHA-256: `4b2b69868f261fc6730b69283a59b40b160e14a5bffcc064ffb6b891f7d01c22`। सभी 32 packaged web assets वर्तमान dist से byte-identical। Station signer और icon सुरक्षित; signer SHA-256 `bac635c24a3327d1e7c04f62fb585727e1195d8af781cfd73df82b20d15a8260`।

Evidence: `revised/daily-accuracy-phone.json`, `revised/prior-scan-results.json` (first live pass), `new-photo-ocr.json`, `auto-grid-ui.json`, `apk-verification.json`, `apk-signature.txt`। पुराने baseline: `verification/mobile-keys-1.3.69/baseline/daily-accuracy-phone.json` और `verification/mobile-keys-1.3.69/new-photo-ocr.json`।

## वितरण — v1.3.70 पूरा

अंतिम APK फोन में install है। Update channel पर APK और manifest प्रकाशित हुए; public download का SHA256 स्थानीय APK से मिला। Receipt: verification/mobile-keys-1.3.70/published-manifest.json। APK: https://<your-supabase-project>.supabase.co/storage/v1/object/public/updates/kauriram-v1.3.70.apk ।

Desktop folder: C:/Users/Sandeep/Desktop/Kauriram-v1.3.70 । इसमें APK, Android सहित लगभग18.3MB source ZIP, reports और audit receipts हैं। Server service-role key ZIP/APK में नहीं है। Final phone verification: version1.3.70/code77, mobile overflow0, no busy spinner, Daily और ERP के तीन-तीन complete cached pages reused,0 missing/unattempted boxes।

फोटो में अस्पष्ट या नियम से टकराती readings अभी भी operator review मांगती हैं: Daily18, ERP4। गलत digits को ratio/history से स्वतः बदलना इस release में शामिल नहीं है।
