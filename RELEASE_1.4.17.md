# Kauriram v1.4.17 — Printed-rule contact and handwritten digit reread

दिनांक 11-12-2026 · Android versionCode 125

## सुधार

- 4 दिसंबर की टेढ़ी लॉगशीट पर 22:00 के 10 MVA-II Y बॉक्स का पहला अंक बाईं printed divider से मिलता है। इसी वजह से 38 का OCR 8, 18 या 78 कर रहा था। मूल फोटो और सीमा के पास की लिखावट को सुरक्षित रखते हुए bounded rule-lightened diagnostic view जोड़ा गया। मूल फोटो भी पुनःवाचन के लिए उपलब्ध रहती है।
- संदिग्ध current के उसी उपकरण और घंटे के R/Y/B triplet के अधिकतम दो स्वतंत्र focused rereads। पहले इस्तेमाल हुए model को scoped fallback से बाहर रखा जाता है, ताकि बार-बार उसका समान जवाब ही न मिले।
- Gemini के focused triplet reread के लिए 42 सेकंड का सीमित समय और 1024 token budget। बाकी लॉगशीट पर सामान्य OCR और provider fallback यथावत।
- OCR के literal अंक, confidence, provider और पिछला विरोधी उत्तर सुरक्षित रखें। केवल range, पास की reading या अनुमान से कोई digit न बनाएं। तीनों observed phases की संगति जरूरी है; पुष्टि अधूरी हो तो review।

## वास्तविक फोन पर शुरुआती evidence

VIVO V2219, USB serial 10BD4K01930007X। शुरुआती APK में अंतिम prompt सुधारों से पहले दोनों फोटो पर ये परिणाम मिले।

| फोटो | दायरा | परिणाम |
|---|---|---|
| IMG_20261205_231324_1.jpg | 5 दिसंबर, 09:00 | 22/22, 20 शाब्दिक सही, 2 station-rule estimates, 0 mismatch, 0 hold |
| IMG_20261205_232744_HDR.jpg | 4 दिसंबर, 18:00–22:00 | 58/110 भरे, 52 review, सत्यापित 104 fields में 42 literal सही, 8 estimates, 46 review और 8 mismatch। Provider overload में Coarena fallback ने गलत अंक दिए; 22:00 Y38 का स्वतः acceptance अभी नहीं मिला। |

मूल फोटो वाले targeted VIVO Gemini probe में वास्तविक response `gemini-3.8-flash` ने R37 (.98), Y38 (.95), B38 (.98) दिया। यह सही literal triplet है और तीनों observed phases में अधिकतम अंतर 1 A है। Probe पूर्ण APK OCR flow का विकल्प नहीं है।

- `verification/mobile-keys-1.4.17/phone-target-gemini-probe.json`
- `verification/mobile-keys-1.4.17/clean-first-comparison.json`
- `verification/mobile-keys-1.4.17/peak-first-comparison.json`

## बाद की सत्यापन स्थिति — 12-12-2026

नीचे फोन, सीधे provider probe और response replay के परिणाम अलग दर्ज हैं। `भरे` का अर्थ सभी अंक सही होना नहीं है; station-rule estimates और review में रुकी readings अलग गिनी गई हैं।

| परीक्षण | प्राप्त परिणाम | सीमा / निष्कर्ष |
|---|---|---|
| VIVO APK, साफ फोटो `IMG_20261205_231324_1.jpg`, 5 दिसंबर 09:00 | **22/22 भरे**, 20 literal fields और 2 तापमान estimates; 0 review। Auto alignment 4.504 सेकंड; पूरा scan UI 16.597 सेकंड। | इस run ने **1 cached Coarena page** इस्तेमाल किया; इसे नया Gemini network scan नहीं माना गया है। साफ फोटो की अलग comparison में 20 exact + 2 estimates और 0 mismatch मिले। |
| VIVO APK, टेढ़ी फोटो `IMG_20261205_232744_HDR.jpg`, 4 दिसंबर 18:00–22:00 | **94/110 भरे, 16 review**, जिनमें 10 तापमान estimates हैं। 128/128 requested boxes के जवाब मिले; 6 unread boxes और 0 missing-response boxes। Auto alignment 4.773 सेकंड; scan UI 129.655 सेकंड। | यह fresh scan था (`cachedPages: 0`); वास्तविक उत्तर Euron और Groq से आए। सत्यापित 104 fields में **79 exact, 10 estimates, 14 review, 1 mismatch** मिला। बचे 6 fields इस ground-truth comparison का भाग नहीं थे। |
| उसी पाँच घंटे के फोन परिणाम की तापमान जाँच | 19:00, 40 MVA T/F Oil (`OIL_TF2`) में फोटो का **46**, OCR का **44**। | यह वास्तविक mismatch है। उसे सही या केवल ± नियम वाला अनुमान नहीं गिना गया। पूरे पाँच घंटे को त्रुटिरहित घोषित नहीं किया गया है। |
| मूल फोटो का targeted VIVO Gemini probe | `gemini-3.8-flash`: **R37 (.98), Y38 (.95), B38 (.98)**। | Gemini ने literal Y38 पढ़ा। यह एक focused provider probe है; पूरे APK scan में हर बार स्वतः acceptance की पुष्टि नहीं है। |
| अंतिम browser focused validation, साफ फोटो 09:00 | **22/22**, 20 exact + 2 estimates, 0 mismatch। | Live browser OCR; VIVO की अलग नई full-scan पुष्टि का स्थानापन्न नहीं है। |
| अंतिम browser focused validation, टेढ़ी फोटो केवल 22:00 | **18/22 भरे**, 16 exact + 2 estimates, 4 review, 0 mismatch। Target `CUR_TFII` में **R37/Y38/B38**, `value: 38`, `status: phase-tolerance`, `estimatedCols: []`। | इस run में target Y38 वास्तविक Gemini reread से आया और कोई phase estimate नहीं बना। शेष 4 fields अभी review में हैं। यह केवल एक घंटे का परीक्षण है। |

दोनों VIVO runs में business-record hashes अपरिवर्तित रहे, पिछली scan वापस restore हुई, और `applied`, `savedBusinessRecords`, `sapUpload` सभी `false` हैं। परीक्षण की readings को SAP में नहीं भेजा गया।

### Target 38: वास्तविक पढ़ाई और स्वीकृत अनुमान का अंतर

पाँच घंटे वाले VIVO scan में 22:00 `CUR_TFII` पर R37/Y78/B38 मिला; इसलिए उस समय value खाली और `current-phase-review` रही। `phone-target-reference-replay.json` में उन्हीं सुरक्षित provider responses को नए reference guard से दोबारा चलाने पर **B38 reference का सुझाव** (`suggested: 38`, `value: ''`, `current-phase-reference-review`) मिला। B38 दो readers में मिला था; बाद के R उत्तर में `377` भी था, इसलिए तीनों phases की दो स्वतंत्र शुद्ध readings मिलने का दावा नहीं है।

`actual-two-provider-reference-replay.json` में अलग वास्तविक browser responses पर approval **simulation** ने R37/Y38/B38 दिया, मगर Y को `estimatedCols: [56]` तथा `operatorApproval` के साथ दर्ज किया। यह simulation किसी ऑपरेटर की वास्तविक स्वीकृति या SAP upload का प्रमाण नहीं है। ऐसे reference सुझाव को उपयोगकर्ता फोटो देखकर स्वीकार करे तभी उसे आगे ले जाना है; Y को literal OCR की तरह प्रस्तुत नहीं किया जाना चाहिए। ऊपर का Gemini literal Y38 वाला focused result इससे अलग प्रमाण है।

### उपलब्ध प्रमाण

- `verification/mobile-keys-1.4.17/vivo-final-phone-clean/report.json`
- `verification/mobile-keys-1.4.17/vivo-final-phone-tilted/report.json`
- `verification/mobile-keys-1.4.17/phone-peak-comparison.json`
- `verification/mobile-keys-1.4.17/phone-target-gemini-probe.json`
- `verification/mobile-keys-1.4.17/phone-target-reference-replay.json`
- `verification/mobile-keys-1.4.17/actual-two-provider-reference-replay.json`
- `verification/mobile-keys-1.4.17/browser-live-focused-final/clean.json`
- `verification/mobile-keys-1.4.17/browser-live-focused-final/tilted.json`
- `verification/mobile-keys-1.4.17/clean-final-focused-comparison.json`
- `verification/mobile-keys-1.4.17/peak-final-focused-comparison.json`

## Release gate और बची पुष्टि

Relevant regression logs `verification/mobile-keys-1.4.17/regressions/final/` में उपलब्ध हैं: grid, printed-rule preview, leading-digit reread, phase provenance, explicit approval, zero guards, partial resume और provider fallback के checks पास हैं; ERP upload suite **77 passed / 0 failed**, tripping suite **28 passed / 0 failed** है। ये स्थानीय checks ऊपर मिली Oil mismatch को समाप्त होने का प्रमाण नहीं हैं।

उपलब्ध `apk-verification.json` में v1.4.17 / code 125, signed एवं non-debuggable APK, 32 समान packaged assets और service-role key अनुपस्थित होना सत्यापित है। उसी receipt में `deviceAcceptance: pending` है। **अंतिम source/build पर focused VIVO validation, अंतिम installed APK readback तथा update-channel publication अभी लंबित हैं।** इनके बाद ही अंतिम artifact hash और live channel receipt दर्ज किए जाएँगे। इस दस्तावेज़ के इस चरण में नया संस्करण प्रकाशित होने का दावा नहीं किया गया है।

## अंतिम VIVO जाँच — 12 दिसंबर 2026

| परीक्षण | परिणाम |
|---|---|
| साफ़ फोटो, 5 दिसंबर 09:00 | नए फोन OCR में 22/22 फ़ील्ड भरे। 20 वास्तविक अंक और दो स्टेशन-नियम तापमान अनुमान सही रहे। शून्य review और शून्य mismatch। |
| तिरछी फोटो, 4 दिसंबर 18:00–22:00 | पहले फोन परीक्षण में 94/110 फ़ील्ड भरे। 104 संदर्भ फ़ील्ड में 79 सटीक, 10 अनुमान, 14 समीक्षा और 19:00 Oil T/F2 में 44 बनाम 46 का एक mismatch। |
| तिरछी फोटो, 4 दिसंबर 22:00 | नए एक-घंटे फोन परीक्षण में 19/22 भरे। 22 संदर्भ फ़ील्ड में 16 सटीक, दो अनुमान, तीन समीक्षा और Oil T/F2 में 47 बनाम 45 का एक mismatch। Y के पुराने 18 के बाद Euron ने वास्तविक R37/Y38/B38 पढ़ा। Y का भरोसा .88 था। |

अंतिम नियम ने इसी वास्तविक फोन उत्तर के पुनर्परीक्षण में **Y38** स्वीकार किया। Gemini के पुराने 18 और स्वतंत्र Euron के 38 वाले उत्तर सुरक्षित हैं। R की .97 और B की .95 confidence, B38 की शाब्दिक पुष्टि और तीनों फेज़ की संगति पर ही .88 confidence वाले Y38 की स्वीकृति हुई। इस बदलाव के लिए समान provider और कम भरोसे वाले पड़ोसी फेज़ स्वीकार नहीं होते। पांच घंटे वाले फोन उत्तर में स्वतंत्र B38 को समीक्षा सुझाव के रूप में सत्यापित किया। अस्पष्ट Y का अनुमान केवल ऑपरेटर की स्वीकृति पर लागू होता है।

परीक्षण के दौरान फोटो से जुड़े OCR पेज कैश का मूल डेटा वापस रखा गया। ERP और अन्य रिकॉर्ड सुरक्षित रहे। कोई लाइव SAP या AppSavy लिखाई नहीं हुई।

- `verification/mobile-keys-1.4.17/vivo-release-focused-tilted/report.json`
- `verification/mobile-keys-1.4.17/vivo-release-fresh-clean/report.json`
- `verification/mobile-keys-1.4.17/focused-vivo-literal-replay.json`
- `verification/mobile-keys-1.4.17/phone-target-reference-replay.json`

## Signed APK और डिवाइस पुष्टि

VIVO V2219 पर signed v1.4.17 / code 125 स्थापित और लॉन्च हुआ। स्थानीय APK और डिवाइस के base.apk का SHA-256 `3bbbdd21ee25a4859d62e68af5f507c204e7a03e07764fc5d9dc1a73e2658c23` समान है। 34,994,728 बाइट वाली APK में टेस्ट बिल्ड और dist से 32 वेब फ़ाइलें मेल खाती हैं।

## अपडेट चैनल — प्रकाशित

चैनल v1.4.17 पर लाइव है। प्रकाशित manifest और 9 हिस्सों में पढ़ी गई पूरी APK का SHA-256 स्थानीय signed APK और VIVO की स्थापित APK से मिला। इसकी रसीद `verification/mobile-keys-1.4.17/published-manifest.json` में है। ऊपर दर्ज Oil T/F2 OCR की सीमा रिलीज़ के बाद भी लागू है।
