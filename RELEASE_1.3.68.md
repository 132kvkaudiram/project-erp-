# v1.3.68 — Daily Energy में भी स्मार्ट Previous + Present ग्रिड

16 अक्टूबर 2026, IST · Android versionCode **75**.

## उद्देश्य और रिलीज़ स्थिति

Upload to ERP का बेहतर printed-line alignment अब Daily Energy के पिछली और वर्तमान reading वाले दोनों कॉलम में भी उपयोग होता है। मीटर की पूरी row, दशमलव और किनारे के अंक जाँचना आसान करना है; केवल ग्रिड अच्छा होने से हर हस्तलिखित अंक सही पढ़ जाने का दावा नहीं है।

Daily extension, automated suites और वास्तविक फोन पर ERP/Daily geometry जाँच पूरी है। v1.3.68/code75 फोन में install है; public APK download का SHA-256 और update manifest सत्यापित हैं। Android सहित source ZIP और Desktop files की स्वतंत्र receipts साथ दी गई हैं।

आधार v1.3.67 update channel पर प्रकाशित हो चुका है: Android code 74, APK 38,053,594 bytes, SHA-256 `6fcaed241b7eee8cbfb975001442b1886414f6259a4329d5e6e36dbf925827ec`। पुष्टि `verification/mobile-keys-1.3.67/published-manifest.json` में है। यह पिछली release की receipt है; अंतिम v1.3.68 का hash नीचे है।

## v1.3.68 में क्या बदला

### ऑटो “best fit” और Gemini 4 सुझाव का निर्णय

16 अक्टूबर को Google की आधिकारिक जानकारी जाँची: Gemini 4 Argon (`gemini-4-argon`) उपलब्ध है, लेकिन Free tier और Google AI Pro में शामिल नहीं है। स्रोत: https://ai.google.dev/gemini-api/docs/latest-model?hl=en । इसलिए मुफ्त/कोटा-बचत लक्ष्य वाले इस station app के grid selection में नया paid model dependency नहीं जोड़ा गया।

फोटो चुनने पर मौजूदा automatic selection अपने आप शुरू होता है। ERP detector सात image bands में तीन print-strength thresholds पर candidate row chains जाँचकर अधिक support वाला क्रम चुनता है; पूर्ण29rule family और कम-से-कम3agreeing bands चाहिए। उसके बाद दोनों दिशाओं की ordered line tracing और topology validation होती है। Daily में चुने Previous+Present crop के भीतर दोनों columns और सभी printed rows automatic align होते हैं। यह उपलब्ध image evidence का best fit है, हर फोटो पर सर्वोत्तम/शत-प्रतिशत सही होने का दावा नहीं। कमजोर किनारे पर review रखा गया है; सिर्फ model का बड़ा नाम देखकर coordinates स्वीकार नहीं किए जाते। इस निर्णय से APK का model/provider configuration नहीं बदला और कोई नया paid API call नहीं किया गया।

1. Daily के पूरे Previous + Present crop पर दोनों दिशाओं की curved printed lines पहचानने के बाद वही uncertainty review उपलब्ध है जो ERP में है। कमजोर या बीच से टूटी सीमा पर “जगह जाँचें” से सीधे पहुँच सकते हैं।
2. Daily में “दोनों readings बड़े देखें” चुनकर किसी मीटर को छूने पर उसी मीटर की पिछली और वर्तमान साथ खुलती हैं। ऊपर मूल pixels और नीचे सीधे किए गए पूरे boxes दिखते हैं; दोनों कॉलम पर स्पष्ट labels हैं। दूसरे मीटर की row साथ नहीं मिलती।
3. 25 physical printed rows, spare rows सहित, पहले की तरह 22 logical meter rows में रहती हैं। Review अब `dailyAlignment.rowBoundaries` से physical line को उसी logical meter boundary में बदलता है। अंदर की spare line को अगले मीटर की सीमा मानकर खिसकाने का संदेश नहीं आता।
4. खाने के आकार की तुलना उसी मूल logical meter crop से होती है। Spare rows वाला ऊँचा खाना सामान्य है। अत्यधिक दबा/फैला या गलत क्रम वाला crop confirmation और OCR शुरू होने, दोनों जगह रोका जाता है। गलत physical-to-logical mapping भी रोकती है।
5. “ऑटो ग्रिड वापस लाएँ” Daily में 22 logical meter rows वापस लाता है; सीधे 25 physical rows डालकर मीटरों का क्रम नहीं बदलता। Current manual boundaries पर review focus और source-photo comparison बने रहते हैं।

Daily Previous + Present के **44 boxes** साथ पढ़े जाते हैं। Difference और MF के boxes OCR में नहीं जाते; difference, units और loss की गणना app करता है। सेव पिछली reading, decimal-place और order checks पहले जैसे लागू हैं।

## अंक धुंधले होने से बचाने की व्यवस्था

- Perspective और curved-cell mapping को जोड़कर अंतिम aligned image सीधे मूल source pixels से एक sampling pass में बनती है। Detection preview को फिर से warp करके अंतिम OCR image नहीं बनाते।
- बड़े comparison में original crop integer pixel copy और PNG है; उस crop में नई warp, sharpening या JPEG recompression नहीं होती। Outline केवल SVG overlay है, OCR pixels में नहीं मिलती।
- Logical Daily row कई physical rows को घेरती हो या सीमा हाथ से बदली गई हो, source comparison हर perimeter point को सही पुराने mesh cell से मूल photo में लौटाता है। केवल चार पुराने corners के आधार पर गलत crop नहीं चुनता।
- पूरा cell edge सुरक्षित है; rule को छूता अंक जानबूझकर trim नहीं होता। Existing faint-decimal contrast और native-size retry tiles बने हैं।

स्क्रीन पर preview fit होने के लिए display scaling हो सकती है; यह stored/raw crop pixels को नहीं बदलती। Camera की मूल फोटो में पहले से motion blur या खोया detail निश्चित रूप से वापस नहीं आता। कोई AI-generated digit, नया decimal या generative deblur नहीं जोड़ा गया।

## v1.3.67 से शामिल ERP सुधार

- Printed ink के केंद्र पर line tracing; दोनों axes में लंबे टूटे/overwrite हुए हिस्से अलग `uncertainSegments` में दर्ज। Geometry केवल सुरक्षित समर्थित endpoints के बीच जोड़ती है; ऐसा हिस्सा review में रहता है।
- पूरे 64 columns और 28 rows के grid में चुने OCR घंटे स्पष्ट, बाकी rows मंद; चुने घंटों और transformer columns पर बड़ा focus उपलब्ध। Fold/crossing guards बने हैं।
- Weak/local boundaries तक सीधा focus; असमान वास्तविक column widths को बराबर बनाने की कोशिश नहीं। बहुत सँकरे या असामान्य रूप से बड़े cells पर रोक और auto-grid reset।
- किसी ERP box का original-vs-aligned full-cell comparison; full edges और native-size retry mosaics से अतिरिक्त crop/resize कम होते हैं।

v1.3.67 में `IMG20261014161816.jpg` पर वास्तविक APK से 07:00–14:00 की 8 rows, original/flat Oil और MW comparison, narrow-cell रोक और reset जाँचे गए। Portrait तथा landscape में horizontal overflow 0 और footer दिखाई दिया। यह geometry/preview परीक्षण था: **0 external OCR requests**, business records अपरिवर्तित और कोई नया SAP upload नहीं। Evidence: `verification/mobile-keys-1.3.67/smart-grid-phone.json` तथा उसी folder की screenshots। यही ERP परीक्षण अंतिम v1.3.68 पर भी दोहराया गया; उसकी अलग receipt नीचे है।

## बदली हुई मुख्य files

| File | v1.3.68 में भूमिका |
| --- | --- |
| `src/lib/erpGridReview.js` | Daily physical-to-logical boundary mapping, grouped-height guard, spare-line filtering; ERP mapping सुरक्षित |
| `scripts/test_erp_grid_review.mjs` | Daily grouped/spare rows, mapped warnings, moved boundaries, invalid mapping और raw crop regression |
| `src/components/ErpGridAlignModal.jsx` | Daily में shared review, paired inspection और सही logical-row auto reset |
| `src/components/ErpGridCellReview.jsx` | उसी मीटर की Previous + Present original/flat comparisons साथ |
| `src/components/OfflineOcrPanel.jsx` | Daily सहित OCR entry पर invalid-grid guard |
| `package.json`, Android release metadata | v1.3.68 / code 75 |

## Automated verification — पास

इस Daily extension के बाद निम्न suites फिर चलाए गए:

- `test_erp_grid_review.mjs`: ERP selection और unequal widths; Daily logical/spare mapping, hidden spare boundaries, mapped weak/local warnings, grouped-height error guard, current manual positions, invalid map और grouped source crop।
- `test_daily_grid_alignment.mjs`: 25 physical → 22 stable meter IDs; दोनों reading columns, 44 jobs, zero Difference jobs और पूरे cell edges।
- `test_erp_grid_mesh.mjs`: दोनों axes की curves/slopes, shared intersections, missing/interrupted rules, handwriting decoys, centering, crossing/folding rejection, adjacent-cell identity और cancellation।
- `test_cloud_crop_precision.mjs`: cloud/offline full edges और ERP/Daily retry mosaics में native pixels; अतिरिक्त resize नहीं।

Code review में paired preview, logical reset और scan-entry guard जाँचे गए। Automated geometry और pixel tests वास्तविक handwriting accuracy प्रतिशत नहीं हैं।

## पहले के कार्य शामिल

तीनों sections का साझा बड़ा camera button और recent-photo thumbnails, Daily saved-reading/decimal validation, pending page पर cloud-provider fallback, UFR missing-feeder warning, monthly Supply PDF/CSV तथा बड़े OCR evidence का IndexedDB storage शामिल हैं। विवरण `RELEASE_1.3.66.md` और `RELEASE_1.3.67.md` में है। S/D और B/D classification तथा existing calculation rules नहीं बदले।

Offline handwriting अभी भरोसेमंद automatic विकल्प सिद्ध नहीं हुआ है। v1.3.66 की फोन जाँच में Daily 0/44 accepted values और ERP 21/160 review values थीं; ERP में 2 rule-based temperature estimates शामिल थे। नए Daily grid review से इनमें सुधार का मापा दावा अभी नहीं किया गया है। Free cloud providers की quota/availability स्थायी होने की गारंटी भी नहीं है।

## v1.3.68 की अंतिम फोन जाँच और वितरण

| चरण | अंतिम स्थिति / receipt |
| --- | --- |
| Web/Android build | v1.3.68 / code75; build और installation सफल |
| APK | 3,79,81,107 bytes; embedded web assets 32, सभी समान |
| APK SHA-256 | `19d2f782ec49754172ddf435dffaaa0bb26a3ee1e638d5654b09b83b7dcd6beb` |
| Signature | पुराने app का ही signing certificate; SHA-256 `bac635c24a3327d1e7c04f62fb585727e1195d8af781cfd73df82b20d15a8260` |
| Daily फोन | 2 columns, 22 logical meters / 25 physical rows, warpVersion4; 28/29 printed lines; 1 weak boundary |
| Daily paired review | 2 original + 2 aligned boxes; Previous/Present labels, horizontal overflow0; narrow-cell रोक और reset2×22 पास; 22 saved readings अपरिवर्तित |
| ERP फोन | IMG20261014161816.jpg; 07–14 के8घंटे; 91/94 lines; alignment 3824ms; चुने8rows/बाकी20मंद; original Oil/MW review; narrow-cell रोक/reset पास |
| Mobile viewport | ERP portrait492px और landscape176px canvas; footer visible; overflow0; Daily paired view overflow0 |
| Update channel | [APK डाउनलोड](https://<your-supabase-project>.supabase.co/storage/v1/object/public/updates/kauriram-v1.3.68.apk); public APK hash और version.json दोनों मिले |
| Source package | `Kauriram-Codebase-v1.3.68.zip`; Android source/Gradle wrapper/resources सहित; exact bytes/hash और required-file audit `source-package-audit.json` में |
| Desktop | `C:\Users\Sandeep\Desktop\Kauriram-v1.3.68`; APK, source ZIP, reports और delivery receipts |

Geometry/preview जाँच में external OCR requests **0**। कोई नया SAP upload या business reading Apply नहीं किया गया। यह नए OCR accuracy result का दावा नहीं है। मूल crop और rectified crop के screenshots देखे गए; Oil47 और MW14.6 के पूरे strokes/decimal दोनों में सुरक्षित रहे। Daily paired अंक भी दोनों views में पूरे हैं। बहुत बड़े display पर source resolution की सीमा रहेगी; app कोई नया अंक बनाकर blur नहीं ढकता।

Evidence folder: `verification/mobile-keys-1.3.68/` — `daily-paired-alignment-phone.json`, `daily-smart-grid-phone.json`, `smart-grid-phone.json`, `auto-grid-ui.json`, `apk-verification.json`, `published-manifest.json`, `source-package-audit.json`, `desktop-delivery.json`। Phone test scripts: `mobile_daily_paired_verify.mjs --align-only`, `mobile_daily_smart_grid_verify.mjs`, `mobile_auto_grid_verify.mjs`, `mobile_smart_grid_verify.mjs`।

## 16 अक्टूबर 2026 — वैकल्पिक Gemini 3.8 grid selection की वास्तविक फोन जाँच

उपयोगकर्ता की शर्त: फोटो चुनने पर पहले स्थानीय automatic selection; उसी जगह Gemini 3.8 Flash से adjustment का विकल्प **केवल वास्तविक सटीकता लाभ मिलने पर**। इस शर्त के लिए वास्तविक Vivo V2219 के installed APK **v1.3.68 / build75** से चयन की सीमित जाँच पूरी की गई।

तीन bounded requests (primary, secondary, फिर अंतराल के बाद केवल primary) में Gemini ने हर बार **HTTP503 UNAVAILABLE / high demand** लौटाया। यह **429 quota error नहीं** है। कोई geometry proposal नहीं आया, इसलिए सटीकता का लाभ न सिद्ध हुआ, न खारिज। नया Gemini adjustment button या APK बदलाव जारी नहीं किया गया। मौजूदा auto selection और हाथ से adjustment बने हैं।

उसी फोटो पर स्थानीय detector फिर **91/94 boundaries** पहचानता है; 07:00–14:00 के selected hours में **2 review warnings** हैं। Mesh और curved topology valid हैं। अंक पढ़ने/नए SAP upload का परीक्षण इस evaluation में नहीं हुआ। Checked ERP upload-history flags और last scan snapshot अपरिवर्तित रहे।

पूर्ण प्रक्रिया, API समय, सीमाएँ और आगे स्वीकार करने की शर्तें: GEMINI_GRID_SELECTION_EVALUATION_2026-10-16.md। मूल v1.3.68 APK/update channel अपरिवर्तित है; नया source ZIP केवल reports, reproducible evaluation script और packaging support जोड़ता है।

## 17 अक्टूबर 2026 — Gemini selection retry का परिणाम

वास्तविक फोन APK v1.3.68/build75 से Gemini3.8 ने इस बार HTTP200,5329ms में जवाब दिया; एक API request में1358tokens। सुझाए corners से valid mesh नहीं बना। वही local row priors लगाने पर भी candidate असफल हुआ; ये अतिरिक्त controls cached response से चले और0APIcalls हुईं। Original photo पर right-edge row drift और bottom-left TIME cropping concern मिला। Existing auto grid91/94lines और2selected-hour warnings के साथ valid है। इसलिए precision benefit सिद्ध नहीं होने पर नया Gemini button/APK नहीं जारी किया।

Detailed evidence, storage-comparison caveat और implementation changes: GEMINI_GRID_SELECTION_RETRY_2026-10-17.md। Previous16October503 result historical है; आज का successful request अलग dated folder में सुरक्षित है।