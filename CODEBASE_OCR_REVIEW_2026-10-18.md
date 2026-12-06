# OCR codebase review — 18 अक्टूबर 2026

## निर्णय और दायरा

v1.3.71 / Android code78 में Daily Energy और Upload to ERP की photo handling, cell boundaries, OCR providers, saved scans और review/approval paths की समीक्षा की गई। सभी 119 JS/JSX/TS source files parse हुए, 346 relative imports मिले और कोई syntax/missing-import issue नहीं मिला (`verification/mobile-keys-1.3.71/source-audit.json`)। यह पूरे ऐप के हर व्यवहार का exhaustive audit नहीं है। वर्तमान डेटा और पुराने release/report दस्तावेज़ हटाए नहीं गए।

## Offline में क्या रखा और क्या हटाया

नई handwritten numeric scan के provider menu से Offline हटाया। `ocrProviderSelection.js` पुराने Offline preference को Gemini पर migrate करता है और सीधे नई offline scan के प्रयास को स्पष्ट संदेश देता है। Cloud विकल्प Gemini, OpenRouter Free और Groq हैं।

Local table/grid/line detection और printed header recognition उपयोगी हैं तथा बने हैं। ML Kit/native plugin, उसकी compatibility files और पुराने saved offline records भी रखे हैं। `पुराना Offline रिकॉर्ड` से पुराने परिणाम खोलना, manually सुधारना और review करना उपलब्ध है। इसलिए यह native OCR engine का पूर्ण removal या उसके APK-size saving का दावा नहीं है। गलत numeric extraction वाला नया scan रास्ता बंद किया गया है। पुराने Offline record के बाद सामान्य “पिछली scan” वापस cloud record खोलती है।

## अतिरिक्त सुधार

| फाइल/क्षेत्र | अंतिम बदलाव और कारण |
| --- | --- |
| `geminiRequestPolicy.js`, `ocr.js` | एक model के अनुरोध क्रम से; 500/502/503/504 पर deadline के भीतर अधिकतम एक छोटी retry; shared cooldown; duplicate request को साझा response; busy server पर सभी keys दोहराने से बचाव। |
| `ocrAvailability.js`, `ocrProviderPolicy.js` | quota और server busy अलग; Retry-After का सम्मान; Google ने reset नहीं बताया हो तो ऐप की अगली कोशिश को Google reset नहीं बताया जाता। बाकी provider उसी अधूरे page से जारी रहता है। |
| `ocr.js` | हर scan से पहले सभी keys पर countTokens probe हटाया; explicit diagnostic अलग रखा। Gemini3.6+ की unsupported temperature setting नहीं भेजी जाती। |
| `erpReadingApproval.js`, `OfflineOcrPanel.jsx` | explicit review action के बाद दिखाई गई numeric suggestion/estimate स्वीकार; manual correction प्राथमिक; provenance और saved scan सुरक्षित; खाली raw-conflict से अंक स्वतः नहीं चुना जाता। |
| `erpTemplate.js`, `erpOcr.js`, `offlineGrid.js`, `erpStationRules.js`, `cloudGridOcr.js` | Current/MW में स्पष्ट dash, ON/OFF/S/D/B/D/TRIP का zero rule; raw marker सुरक्षित। पूरी तरह unread/cropped cell को zero नहीं माना जाता; temperature/kV पर यह rule नहीं लगता। |
| `dailyDecimalSeparator.js`, `dailyGridOcr.js` | `921-056` जैसे एक internal dash के लिए operator/saved-history decimal count मेल खाने पर `921.056` review suggestion। Raw evidence वही; autoaccepted नहीं। |
| `gridCellGeometry.js`, `erpGridReview.js`, `ErpGridCellReview.jsx` | verified long printed border की पूरी मोटाई तक outward-only bounded crop; original/flat preview और OCR crop एक geometry। पड़ोसी digit/row पर blind padding नहीं। |
| `recentPhotos.js`, `RecentPhotosPlugin.java`, `erpStripScan.js`, `ErpGridAlignModal.jsx` | photo URI/object URL और canvas reuse; अनावश्यक Base64/PNG round-trip कम। Source-pixel sampling और पुराने resolution bounds बने हैं। |
| `cloudGridOcr.js`, `dailyGridOcr.js`, `ocrGridRecovery.js`, `ocrCompactPrompts.js`, `ocrPageCache.js`, `alternativeOcr.js` | छोटे focused pages, paired Daily columns, बचे cells की retry; manual/accepted values सुरक्षित; cache में model/prompt policy; मुफ्त route पर zero price cap। |

Google की [आधिकारिक troubleshooting सलाह](https://ai.google.dev/gemini-api/docs/troubleshooting) के अनुसार bounded backoff उपयोगी है। यह Google की capacity या API quota बढ़ाता नहीं; free service की लगातार उपलब्धता की गारंटी नहीं है।

## परीक्षण और वास्तविक सीमाएँ

23 targeted regression suites सभी पास (`final-regressions.txt`): approval, explicit zero, Gemini overload/cooldown/cancellation, daily decimal separator, grid boundaries/crops/mesh/previews, half-hour isolation, loading, focused retries, provider fallback, partial resume, temperature provenance, paired readings, compact prompts और saved scan।

अंतिम installed APK में वास्तविक saved ERP scan पर approval परीक्षण पास: 142/160 भरे fields से 153/160 हुए; ये 11 स्वीकृत सुझाव थे, नया OCR नहीं। एक input वास्तविक UI से बदला, वह manual value सुरक्षित रही। 111 approval annotations persist हुए; 180 companion phase estimates अलग चिह्नित रहे। सात बिना numeric suggestion के fields नहीं बनाए गए। परीक्षण के बाद पुराना scan वापस रखा गया; Daily/ERP/Supply/tripping/remarks records के hashes नहीं बदले।

अंतिम APK से Gemini3.8 Flash ने P4 के 01:00 के 18 actual boxes एक अनुरोध/7.251s में पढ़े; cache0, errors0, साथ में 2 estimated temperatures। यह उस समय server उपलब्ध होने का प्रमाण है, स्थायी overload समाप्त होने का नहीं।

P2 Daily पर अंतिम parser/UI test ने 3 saved OpenRouter pages reuse कीं (0 नई API calls); 32/44 स्वीकार्य values और 12 review fields रहे। पहले unread नौ internal-dash values अब उपयोगी decimal review suggestions हैं। चयन के लिए चार कोने manually मिलाने पड़े। यह 44/44 accuracy का दावा नहीं है।

पाँचों photos, dates, अनुमान और unresolved readings का विवरण `PHOTO_TEST_REVIEW_2026-10-18.md` में है। P1/P2 में पूरी ERP table photo में नहीं है; P3 Daily के 12 cells response deadline के बाद अधूरे रहे; P5 में ratios/decimal/provider gaps हैं। फोटो में कटा या overwritten अंक algorithm से सुनिश्चित नहीं होता। इस testing batch में SAP पर duplicate historical readings upload नहीं की गईं।

## वितरण प्रमाण

अंतिम APK: `releases/Kauriram-Energy-v1.3.71.apk`, 38,536,880 bytes; SHA256 `67cb14754118d866c9c128cad38eb7c7be12a54c087b48992b39b67cf51b8b50`। सभी32 bundled web assets build से identical; फोन ने version1.3.71/build78 लौटाया।

Source ZIP में जरूरी code, Android project, tests, reports और उपयोगकर्ता द्वारा माँगा OCR env configuration शामिल होगा; build caches/node_modules/service-role credential बाहर। Archive audit/public manifest/Desktop receipts `verification/mobile-keys-1.3.71/` में वितरण के समय बनते हैं। Archive अपने hash को अपने भीतर नहीं रखता।
