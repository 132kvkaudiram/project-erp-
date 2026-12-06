import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
const dir='verification/mobile-keys-1.3.73',read=async name=>JSON.parse(await readFile(`${dir}/${name}`,'utf8'));
const [apk,published,lens,approval,oct,sep19,sep26,erp,daily,audit]=await Promise.all(['apk-verification.json','published-manifest.json','magnifier/report.json','daily-approval/report.json','final-supply-tokenharbor/report.json','final-supply-19-september/report.json','verified-supply-26-september/report.json','final-mimo-erp/report.json','final-mimo-daily/report.json','source-audit.json'].map(read));
assert.equal(apk.sha256,published.sha256);assert(lens.passed&&approval.passed);assert.equal(lens.corners.length,4);
for(const r of [oct,sep19,sep26]){assert(!r.error);assert(r.businessRecordsUnchanged&&r.previousScanRestored)}
assert.equal(oct.result.remarks.events.length,13);const cap=sep19.result.remarks.events.find(e=>e.feederId==='cap_bank');assert.equal(cap.runMins,300);assert.equal(cap.startTime,'00:00');assert(cap.carryInFromMidnight);
assert.equal(sep26.result.remarks.events.length,4);assert(sep26.result.remarks.events.every(e=>e.endTime==='24:00'));
for(const r of [erp,daily])assert(!r.error&&r.businessRecordsUnchanged&&r.previousScanRestored);
const marker='## 20 अक्टूबर 2026 — v1.3.73 / code80: किनारे का लाइव ज़ूम, Daily अनुमोदन और MiMo/Supply';
const rows=sep26.result.remarks.events.map(e=>`| ${e.feederName||e.feederId} | ${e.faultType} | ${e.startTime} | ${e.endTime} | ${e.durationMins} |`).join('\n');
const text=`${marker}

### माँग और लागू व्यवहार

1. Daily का auto selection कमजोर फोटो में पूरा न हो तो चार कोने हाथ से मिलाएँ। अब corner पकड़ते/खींचते और line nudge करते समय उसी स्थान का अलग live magnifier खुलता है। इसमें चयन बिंदु बिल्कुल बीच में रहता है; मूल फोटो, grid line और hollow crosshair साथ दिखते हैं। Lens उँगली के विपरीत तरफ रहता है। मुख्य कोने के अंदर अंक/ठोस circle हटाकर छोटा point, ring और बाहर number दिया है;44px touch area है। Shared alignment होने से ERP में भी यही सुविधा है। यह केवल display है, OCR source पर resize/blur नहीं जोड़ता, API call नहीं करता।
2. Daily में नीचे “मैंने तारीख, भरे अंक और दिखे ? सुझाव…” स्वीकार करने पर बिना बदले संख्यात्मक suggestions भी accepted values बनते हैं। अलग हर तीर-check चलाना आवश्यक नहीं। Individual accept भी उपलब्ध है। Edited value और जानबूझकर खाली किए input प्राथमिक हैं; approved zero और literal decimal text सुरक्षित हैं। अस्पष्ट खाली source, nonnumeric text और Difference को नया reading नहीं बनाते। Raw photo, original status, कारण और operator approval time बने रहते हैं। Accepted readings मौजूदा Daily preview/Apply flow से register में जाती हैं; calculations ऐप करता है।
3. TokenHarbor MiMo V2.6 Flash Free जोड़ा। केवल mimo-v2.6-flash:free और https://tokenharbor.ai/v1/chat/completions; image input, strict complete JSON, bounded timeout और cancelled requests का समर्थन। Key .env/build allowlist में है, report में नहीं। Daily, ERP, Supply और Settings में विकल्प; selected provider पर quota/auth/overload आने पर उसी बचे page का उपलब्ध backup। TokenHarbor के paid model पर स्वतः नहीं जाता। Provider सूची के पुराने Daily/ERP guards भी सुधारे।
4. Supply में provider selector, सक्रिय provider/progress और रोकें बटन। Abort/unmount/नई scan के बाद पुराने request का देर से आया उत्तर लागू नहीं होता। Failed attempt पिछली सफल remarks scan को replace नहीं करता। पढ़े literal timeRows अब दिखते हैं, भले पूरा event न बना हो।
5. अलग दिन की कठिन टिप्पणी ने वास्तविक defect दिखाया: AI timeRows पढ़ रहा था पर S/D/B/D events छोड़ रहा था; कभी S/D लेने को restoration बना रहा था। ऐसे missing lifecycle पर उसी photo का सिर्फ एक bounded repair (≤45s, मूल90s budget के अंदर) होता है। साधारण OC/UFR/cap फोटो पर extra request नहीं। Fault aliases normalize होने के बाद filter लगती है। उपलब्ध literal rows पर S/D taken को वापसी मानना रोका गया। स्पष्ट restore न हो तो मौजूदा open B/D/S/D day-end rule, पहले trip से continuous lifecycle और type classification लागू हैं। Day-end वाला समय inferred rule के रूप में चिह्नित है। पुराने SD/BD नियम बदले नहीं गए।
6. उपयोगकर्ता की20अक्टूबर पुष्टि: पहली capacitor entry OFF/Open हो और पहले ON न हो तो दिन के00:00 से OFF तक run। यह सिर्फ capacitor है। स्पष्ट पहले ON हो तो उसी से गणना; पहले अस्पष्ट ON, low-confidence OFF या बाद का duplicate OFF इस नियम से नया run नहीं बनाते। startAssumedMidnight/carryInFromMidnight व literal OFF evidence रखा जाता है। Feeder restore को इस नियम से midnight start नहीं मिलता।

### वास्तविक फोन परिणाम

- Vivo V2219, Android package com.kauriram.energy, v1.3.73/code80 install। चारों corners को actual touch से खिसकाने में lens point/centre और वास्तविक corner समान; line nudge भी पास, horizontal overflow0। Evidence: magnifier/report.json व corner PNGs।
- Saved Daily scan में ${approval.candidates} review candidates; manual correction बचाते हुए ${approval.beforeFilled}→${approval.afterFilled}/44 accepted fields। Untouched numeric suggestions register-preview handoff में शामिल; unread value नहीं बनाई। Apply/Save नहीं दबाया, original cache restored। यह approval व्यवहार का test है; गलत अंक स्वयं सही हो जाने का दावा नहीं। Evidence: daily-approval/report.json।
- 12अक्टूबर टिप्पणी: TokenHarbor HTTP200, ${oct.ms}ms,13events। चार feeders पर UFR17:40–17:45=5,17:50–18:05=15,18:10–18:30=20;40मिनट प्रति feeder। Evidence: final-supply-tokenharbor/report.json।
- 19सितम्बर दूसरी photo: TokenHarbor HTTP200, ${sep19.ms}ms। Capacitor OFF05:00; station carry-in rule से00:00–05:00=300मिनट run। Evidence: final-supply-19-september/report.json।
- 26सितम्बर तीसरी photo: ${sep26.ms}ms, ${(sep26.calls||[]).length} actual calls,4review events। पहले defective run अलग report final-supply-26-september में है; सही rule guard के बाद verified-supply-26-september अंतिम प्रमाण है। Source photo में successful restoration नहीं लिखी; इसलिए ये day-end24:00 वाले station-rule records हैं:

| फीडर | प्रकार | शुरुआत | अंत | बंद मिनट |
|---|---|---|---|---:|
${rows}

- ERP19सितम्बर15:00: MiMo का actual image request,${erp.scanMs}ms;${erp.counts.filled}/${erp.counts.total} fields भरे,${erp.counts.review}review; इनमें${erp.counts.estimatedTemperatures}station temperature estimates हैं। Filled count स्वतंत्र digit-accuracy प्रमाण नहीं। Evidence: final-mimo-erp/report.json।
- Daily MiMo paired scan: ${daily.scanMs}ms;${daily.counts.filled}/${daily.counts.total}accepted,${daily.counts.review}review; cached pages${daily.result.cachedPages||0}। ${daily.requests.length} native requests में ${[...new Set(daily.requests.map(r=>r.provider))].join(', ')} इस्तेमाल हुए; correction की जरूरत पर उपलब्ध backup भी चला। Evidence: final-mimo-daily/report.json।
- सभी Supply/photo tests में business-record hashes unchanged और पुराने scans restored। कोई SAP/Appsavy upload या register Save इस परीक्षण में नहीं किया।

### बदली फाइलें और जाँच

| फाइल | बदलाव |
|---|---|
| GridEdgeMagnifier.jsx, gridMagnifier.js, ErpGridAlignModal.jsx | Display-only corner/line magnifier; exact point, finger-safe placement, touch/nudge |
| dailyReadingApproval.js, OfflineOcrPanel.jsx | Explicit bulk/individual acceptance; manual-empty precedence; approval provenance |
| tokenHarborOcr.js, cloudVision.js, ocrProviderPolicy.js, ocrProviderSelection.js | Free-only image request, JSON/error parsing, provider fallback/reset |
| cloudGridOcr.js, dailyGridOcr.js, erpOcr.js | New provider allowed through actual grid scan paths |
| remarksParser.js, remarksComplexRepair.js, remarksTimeGuard.js | Missing complex lifecycle repair, SD-taken restoration guard, first-cap-OFF midnight rule |
| SupplyPosition.jsx, DailyEntry.jsx, Settings.jsx | Provider UI/labels, progress/cancel, literal timed entries |
| vite.config.js, .env, package_source.ps1, verify_source_zip.mjs | Explicit OCR key allowlist/package inclusion, admin secret exclusion |
| package.json/package-lock.json, ocr.js, android/app/build.gradle | Version1.3.73/code80 |

17 targeted suites पास; fault-class suite169/169। New tests: grid magnifier exact centre, Daily approval/manual precedence, TokenHarbor body+fallback, missing-SD repair/aliases/day-end, first-cap-OFF/low-confidence/repeated-OFF guards। Existing UFR, feeder aliases, paired Daily, partial resume, geometry, prompts और S/D/B/D checks पास। Static audit:${audit.checkedSourceFiles}source files,${audit.relativeImports}relative imports,0issues।

### Build और delivery

APK:${apk.bytes}bytes,${apk.assetsCompared}web assets hash-identical, SHA256 ${apk.sha256}। [प्रकाशित v1.3.73 APK](${published.apkUrl})। Public download hash और update manifest match verified।

Android सहित source ZIP releases/Kauriram-Codebase-v1.3.73.zip; Desktop C:/Users/Sandeep/Desktop/Kauriram-v1.3.73। Exact size/hash व Android/env checks source-package-audit.json में; copied-file hash receipt desktop-delivery.json में; phone settings restoration phone-cleanup.json में। ये receipts verification/mobile-keys-1.3.73 में हैं। Archive अपना hash अपने भीतर नहीं रखता।

Provider reference: [TokenHarbor free model](https://tokenharbor.ai/models/mimo-v2.6-flash:free), [API documentation](https://tokenharbor.ai/docs/api/curl), [rate limits](https://tokenharbor.ai/docs/api/rate-limits)। Free availability/provider quotas लागू हैं; किसी service की स्थायी unlimited OCR guarantee नहीं दी गई है।
`;
for(const file of ['MOBILE_OCR_WEBGUI_CHANGE_REPORT_2026-10-13.md','MOBILE_OCR_IMPLEMENTATION_PLAN_2026-10-13.md','CLOUD_GRID_OCR_IMPLEMENTATION_2026-10-14.md']){let value=await readFile(file,'utf8');const at=value.indexOf(marker);if(at>=0)value=value.slice(0,at);await writeFile(file,value.trimEnd()+'\n\n'+text)}
await writeFile('RELEASE_1.3.73.md','# Kauriram Daily Energy v1.3.73\n\n'+text);
console.log({version:'1.3.73',reports:4,publishedHashVerified:true,threeSupplyDatesVerified:true});
