# Gemini 3.8 selection — 17 अक्टूबर 2026 की वास्तविक फोन जाँच

## परिणाम

Gemini 3.8 Flash ने इस बार सफल **HTTP200** जवाब दिया। एक primary-key request फोन के installed APK v1.3.68/build75 से CapacitorHttp द्वारा चली; native request समय **5329ms**। पिछली503/high-demand समस्या इस अनुरोध में नहीं आई। इससे लगातार availability या quota reset होने का निष्कर्ष नहीं निकलता।

इस फोटो पर Gemini का सुझाया चयन बेहतर सिद्ध नहीं हुआ। Candidate की लाइनें आपस में मिलने/fold होने की geometry जाँच असफल रही। इसलिए automatic local selection सुरक्षित रखा और नया Gemini adjustment button/APK जारी नहीं किया। उपयोगकर्ता की शर्त “पहले auto selection, Gemini विकल्प केवल सटीक फायदा मिले तो” लागू है।

## Photo और अनुरोध

- Photo: `C:/Users/Sandeep/Downloads/IMG20261014161816.jpg`। Source3564×1656, request thumbnail1600×743।
- वास्तविक फोन: Vivo V2219; `com.kauriram.energy`, v1.3.68/build75।
- Model: `gemini-3.8-flash`; एक request, कोई अन्य model/provider substitute नहीं।
- Prompt में केवल reading-table के चार corners और TIME01/07/14/24 के anchors; measurements नहीं माँगी गईं।
- Token usage: text170 + image1078 = prompt1248; output110; total **1358**।
- API key report में शामिल नहीं। मूल photo या app calibration overwrite नहीं हुई।

## स्थानीय ऑटो चयन बनाम Gemini

| जाँच | वर्तमान ऑटो चयन | Gemini proposal |
| --- | --- | --- |
| Printed boundaries | 91/94 पहचानीं;3weak | Valid mesh नहीं बना |
| चुने07–14 घंटे |2review warnings | Confirmation योग्य नहीं |
| Mesh topology | Valid | Lines meeting/folding guard ने रोका |
| उन्हीं local row fractions के साथ control | Valid baseline | फिर भी guard असफल |
| Adoption | मौजूदा grid सुरक्षित | Adopt नहीं किया |

Gemini normalized0..1000 corners: TL[14,251], TR[919,209], BR[936,838], BL[16,846]। Original-pixel coordinates लगभग TL[49.9,415.7], TR[3275.3,346.1], BR[3335.9,1387.7], BL[57.0,1401.0]।

मौजूदा boundary की तुलना में top-right लगभग37source pixels ऊपर और bottom-right लगभग84pixels नीचे है। Bottom-left लगभग57pixels अंदर है, जिससे TIME का निचला हिस्सा काटने का जोखिम है। Original photo की visual review भी इन differences को concern मानती है; baseline अपने आप ground truth नहीं माना गया।

TIME anchors broadly01/07/14/24 की सही physical row में हैं, लेकिन24:00 anchor baseline TIME column की सीमा के दाईं ओर जाता है और07/14 anchors centre के बजाय cell के नीचे हैं। इसलिए केवल सही hour नाम या HTTP200 से precision improvement का दावा नहीं किया गया।

## Controlled comparison और डेटा सीमा

पहली candidate pipeline में local row fractions और auto baseline की priors अलग थीं। उस संभावित कारण को अलग करने के लिए वही cached Gemini response, वही photo और **baseline वाले row fractions** लगाकर दो local comparisons किए। दोनों में geometry guard असफल रहा। इनमें **0 अतिरिक्त API calls** हुईं। Final corrected image sampling मूल source से single-pass रहती है; thumbnail को OCR source नहीं बनाते।

Live-request run में checked ERP upload-history flags और last-scan snapshot unchanged थे। एक बीच की local-review run ने पुराने string-order आधारित storage comparison में false दर्ज किया; उस run में per-key delta नहीं रखा गया, इसलिए उसके कारण का निश्चित दावा नहीं किया जाता। Harness में sorted/per-key comparison जोड़ा। अंतिम controlled run में `changedTrackedKeys: []` और unchanged=true मिला। यह सभी app storage/records का full audit नहीं है। Script ने कोई reading Apply, SAP Execute या calibration adoption नहीं किया।

## Code/report बदलाव

- `scripts/mobile_gemini_grid_evaluate.mjs`: अलग dated run tags से पुराने evidence सुरक्षित; cached response reuse से zero-API comparison; same-row-prior candidate; sorted per-key storage comparison; दोनों candidate paths के अनुसार decision।
- App `src/` और APK version/assets नहीं बदले। नया build/publish नहीं किया गया।
- Main change report, implementation plan और cloud-grid report में इस परिणाम का addendum।
- Android सहित अलग dated source ZIP में नई report/harness शामिल; server service-role key और build caches बाहर।

## Evidence

- `verification/mobile-keys-1.3.68/gemini-selection-20261017/comparison.json`: HTTP200, timing, usage, returned geometry और first guard failure।
- `verification/mobile-keys-1.3.68/gemini-selection-20261017-local-review/comparison.json`: cached output, zero API, same-row-prior guard failure; intermediate storage caveat ऊपर दर्ज।
- `verification/mobile-keys-1.3.68/gemini-selection-20261017-controlled/comparison.json`: final zero-API control, दोनों candidate failures, valid baseline, changedTrackedKeys[]।
- प्रत्येक run का auto-flat.png/auto-overlay.jpg; Gemini valid corrected image नहीं बनी क्योंकि guard ने रोका।

अगला optional UI तभी उचित होगा जब समर्थित corners, सही TIME/capacitor extent, selected-hour printed-line support और original full-cell coverage में वास्तविक सुधार दिखे। Gemini availability अब इस request में सफल है; इस specific grid proposal की precision पर्याप्त नहीं है।
