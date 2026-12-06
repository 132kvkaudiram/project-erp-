import {readFile,writeFile} from 'node:fs/promises';
const root='verification/mobile-keys-1.3.68';
const first=JSON.parse(await readFile(root+'/gemini-selection/comparison.json','utf8'));
const retry=JSON.parse(await readFile(root+'/gemini-selection-retry/comparison.json','utf8'));
const attempts=[...first.requests,...retry.requests];
if(attempts.length!==3||attempts.some(r=>r.status!==503)||first.proposal||retry.proposal)throw Error('Evaluation result changed; manually review the documentation');
const title='## 16 अक्टूबर 2026 — वैकल्पिक Gemini 3.8 grid selection की वास्तविक फोन जाँच';
const decision=`${title}

उपयोगकर्ता की शर्त: फोटो चुनने पर पहले स्थानीय automatic selection; उसी जगह Gemini 3.8 Flash से adjustment का विकल्प **केवल वास्तविक सटीकता लाभ मिलने पर**। इस शर्त के लिए वास्तविक Vivo V2219 के installed APK **v1.3.68 / build75** से चयन की सीमित जाँच पूरी की गई।

तीन bounded requests (primary, secondary, फिर अंतराल के बाद केवल primary) में Gemini ने हर बार **HTTP503 UNAVAILABLE / high demand** लौटाया। यह **429 quota error नहीं** है। कोई geometry proposal नहीं आया, इसलिए सटीकता का लाभ न सिद्ध हुआ, न खारिज। नया Gemini adjustment button या APK बदलाव जारी नहीं किया गया। मौजूदा auto selection और हाथ से adjustment बने हैं।

उसी फोटो पर स्थानीय detector फिर **91/94 boundaries** पहचानता है; 07:00–14:00 के selected hours में **2 review warnings** हैं। Mesh और curved topology valid हैं। अंक पढ़ने/नए SAP upload का परीक्षण इस evaluation में नहीं हुआ। Checked ERP upload-history flags और last scan snapshot अपरिवर्तित रहे।

पूर्ण प्रक्रिया, API समय, सीमाएँ और आगे स्वीकार करने की शर्तें: GEMINI_GRID_SELECTION_EVALUATION_2026-10-16.md। मूल v1.3.68 APK/update channel अपरिवर्तित है; नया source ZIP केवल reports, reproducible evaluation script और packaging support जोड़ता है।
`;
const details=`# Gemini 3.8 Flash — ERP selection evaluation, 16 October 2026

${decision}

## योजना और निर्णय

1. पहले वर्तमान automatic table detector का baseline लें।
2. उसी original photo का अधिकतम1600px thumbnail phone APK से Gemini 3.8 को दें। केवल चार table corners और चार TIME anchors माँगें; readings और1792boxes न माँगें।
3. यदि geometry मिले तो अलग candidate बनाकर local mesh validation और original-cell comparison करें। सफल तुलना से पहले वर्तमान grid न बदलें।
4. केवल स्पष्ट लाभ पर optional preview/accept/revert वाला UI जोड़ें। Quota, busy, timeout या ambiguity पर auto/manual selection सुरक्षित रहे।

चरण1–2 वास्तविक फोन पर चले। चरण3 के लिए Gemini proposal उपलब्ध नहीं हुआ। इसलिए चरण4 की उपयोगकर्ता-शर्त पूरी नहीं हुई और feature जारी नहीं किया गया। इसे accuracy failure नहीं कहा जा रहा है। Model-wide503 पर keys बदलते रहना solution नहीं; जाँच तीन अनुरोधों के बाद समाप्त हुई।

## वास्तविक अनुरोध

| क्रम | key slot (secret नहीं) | HTTP | Native request समय |
| --- | --- | --- | --- |
${attempts.map((r,i)=>`| ${i+1} | ${r.slot} | ${r.status} | ${r.ms}ms |`).join('\n')}

Model: gemini-3.8-flash; endpoint: Google Generative Language API. Route: installed APK में CapacitorHttp, PC से provider request नहीं। Temperature0; response JSON; maxOutputTokens1536; low thinking; connect8s/read40s। कोई model/provider substitute नहीं। Usage token metadata server ने नहीं लौटाया; इसलिए consumed token/quota का शून्य दावा नहीं। Keys console/report में छिपी हैं।

Provider message: “This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.”

Photo: C:/Users/Sandeep/Downloads/IMG20261014161816.jpg। Source preparation:4096px bound, portrait हो तो वही rotation; request thumbnail1600px bound। Baseline वर्तमान app के detector, row fractions, mesh और original-single-pass-cubic rendering से बना। Final sample मूल source से लिया जाता है; Gemini को भेजे thumbnail से OCR image नहीं बनती।

## Baseline और सीमा

- 64columns/28physical rows,94boundaries,3weak lines। Selected07–14 में2warnings।
- Grid construction ${first.baseline.ms}ms और retry में ${retry.baseline.ms}ms; ये पूरे upload/prepare समय नहीं हैं।
- Geometry validity pass; इससे handwriting accuracy या सारे digits सही होने का दावा नहीं।
- Geometry harness अलग temporary state में चला; React modal की calibration replace नहीं की। Cleanup ने temporary functions/canvases हटाए।
- erp_uploaded_* और erp_last_scan_snap पहले/बाद बराबर। यह सभी storage keys का full audit नहीं। SAP Execute या readings Apply नहीं किया गया।
- Existing APK app asset/version/signature नहीं बदली; नया APK बनाने/उसी version को दोबारा publish करने की आवश्यकता नहीं।

## यदि भविष्य में candidate मिले तो स्वीकार करने की शर्तें

1. चार bounded, clockwise/non-crossing corners; validGridQuad, validGridMesh और validCurvedGridMesh pass।
2. 01:00–24:00 table extent, TIME/capacitor edges और18:00केबाद half-hour physical rows सही रहें। Visible anchors से row identity जाँची जाए।
3. केवल line count बढ़ना पर्याप्त नहीं। मूल photo पर printed-rule support और selected-row uncertain spans में मापा सुधार हो; मजबूत पुरानी boundaries न बिगड़ें।
4. First/last row, narrow transformer columns, Oil/MW और selected-hours के original full-cell comparison में किसी digit/decimal का कटना या adjacent-row mixing न हो।
5. Candidate preview के बाद explicit adoption; previous calibration सुरक्षित; request के दौरान manual edit, timeout, cancellation,429/503 या unclear output पर पुराने चयन में बदलाव नहीं।
6. एक bounded request/photo/orientation, cached geometry; घंटे बदलने से फिर API call नहीं। ये implementation acceptance criteria हैं, अभी shipped features नहीं।

Harness geometry validate करता है, anchors record करता है और candidate हो तो image artifacts बचाता है। **Anchor agreement और original-pixel precision का automatic acceptance scorer अभी नहीं है**; manual evidence review आवश्यक है।

## फाइलें और पुनः जाँच

- scripts/mobile_gemini_grid_evaluate.mjs: actual APK में isolated baseline और सीमित native Gemini comparison; secrets redact; original source sampling।
- verification/mobile-keys-1.3.68/gemini-selection/comparison.json: पहले दो requests और baseline।
- verification/mobile-keys-1.3.68/gemini-selection-retry/comparison.json: final single primary retry; baseline फिर valid।
- दोनों folders में auto-flat.png और auto-overlay.jpg। Gemini candidate image नहीं बनी।
- scripts/package_source.ps1 -ArchiveTag gemini-check-20261016 और node scripts/verify_source_zip.mjs gemini-check-20261016: अलग updated source archive; पुराने published release/hash receipts सुरक्षित। Android folder और आवश्यक source शामिल; build caches/server service-role secret बाहर।

ADB connection और forward तैयार होने पर node scripts/mobile_gemini_grid_evaluate.mjs अधिकतम primary+secondary requests चलाता है; --retry-primary केवल एक request करता है। बिना जरूरत इसे लगातार न चलाएँ। यह production feature नहीं, reproducible investigation script है।
`;
await writeFile('GEMINI_GRID_SELECTION_EVALUATION_2026-10-16.md',details);
for(const file of ['MOBILE_OCR_WEBGUI_CHANGE_REPORT_2026-10-13.md','MOBILE_OCR_IMPLEMENTATION_PLAN_2026-10-13.md','CLOUD_GRID_OCR_IMPLEMENTATION_2026-10-14.md','RELEASE_1.3.68.md']){
 let text=await readFile(file,'utf8');const start=text.indexOf(title);if(start>=0)text=text.slice(0,start).trimEnd();await writeFile(file,text.trimEnd()+'\n\n'+decision);
}
console.log('Updated evaluation report and four existing documents; app remains v1.3.68.');
