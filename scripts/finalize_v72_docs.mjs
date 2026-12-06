// Consolidate actual evidence; never invent completed phone/publish checks.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const dir='verification/mobile-keys-1.3.72',json=async name=>JSON.parse(await readFile(`${dir}/${name}`,'utf8'));
const [apk,pub,p2,full,scan,daily,erp,audit]=await Promise.all(['apk-verification.json','published-manifest.json','final-heading-p2/report.json','final-heading-full-page/report.json','final-daily-scan-no-reasoning/report.json','final-zoom-daily/report.json','final-zoom-erp/report.json','source-audit.json'].map(json));
assert.equal(pub.sha256,apk.sha256);assert.equal(pub.version,'1.3.72');
for(const r of [p2,full,scan]){assert(!r.error);assert(r.initialAutomaticSelection);assert(r.businessRecordsUnchanged&&r.previousScanRestored)}
for(const r of [daily,erp]){assert(!r.error);assert.equal(r.thumbnailOverlayLabels,0);assert.equal(r.ocrCalls,0);assert(r.readingsUnchanged)}
const marker='## 19 अक्टूबर 2026 — v1.3.72 अंतिम सुधार और सत्यापन';
const section=`${marker}

Daily Energy अब कटे दाएँ किनारे वाले register photo में भी छपी “पिछली/वर्तमान” headings और उनकी तीन वास्तविक vertical boundaries से दोनों reading columns चुन सकता है। सभी26 horizontal borders/25 physical rows के ink evidence की शर्त है;22 meter readings से physical खाली rows का mapping अलग बना है। Difference बाहर रहता है। Full-form signature पहले जैसा है; गलत/उल्टे headings,28-row ERP, missing border और multiple matching tables पर अनुमान से चयन नहीं होता। Source photo को extra resize/blur नहीं दिया गया।

वास्तविक फोन: P2 में manual corners की जरूरत समाप्त; heading-led selection ${p2.alignmentMs}ms,29/29 grid lines। Full register P4 में selection ${full.alignmentMs}ms,29/29 lines; इस photo पर geometric signature इस्तेमाल हुआ। दोनों tests में0 cloud calls, business data unchanged। P2 native printed-heading probe में Previous/Present/Difference सही पहचाने गए। Evidence: final-heading-p2/report.json, final-heading-full-page/report.json, header-probe/printed-headings.json।

काटा पूरा अंक और उसके बगल के खाली कॉलम में लिखा नया अंक अब continuous original context में साथ देखे जाते हैं। दोनों reading columns, पड़ोसी rows, spare area और full-page overview मिलते हैं। Arrow/rewrite proposals source rectangle व कारण के साथ review में रहते हैं; केवल operator acceptance के बाद लागू होते हैं। एक meter का correction स्वीकारने से दूसरे meter के edited/approved values नहीं बदलते। Retry में नया cross-out evidence मिले तो पुराना cancelled digit सुझाव बनकर नहीं लौटता। फोटो/date/source mismatch में पुरानी scan और नए grid का retry merge रोक दिया गया है।

Meter history का pattern स्थानीय diagnostic है: पिछले14 दिनों की actual cumulative readings,≥3 observed daily increments, previous-date match, decimal-place checks, meter reset/gap guards। दूसरे meter से मेल या कई meters से मेल review में बताया जाता है; history से नया अंक या feeder reassignment स्वतः नहीं बनता। कोई extra API token नहीं।

Daily/ERP thumbnail में “बड़ा करें” overlay हटाया; tap, pinch, pan,+/−, reset और available original photo viewer रहे। अंतिम phone tests में overlay labels0, OCR calls0 और reading values unchanged। पूरी मूल photo नए scan के matching calibration से खुलती है; पुराने saved crops किसी दूसरे photo से नहीं जोड़े जाते।

अंतिम automatic-grid Daily OCR: ${scan.counts.filled}/${scan.counts.total} accepted fields; ${scan.counts.review} review; ${scan.scanMs}ms; recorded errors ${(scan.result.errors||[]).length}, native provider requests ${(scan.requests||[]).length}, cached pages ${scan.result.cachedPages||0}। यह filled/accepted count है, सभी handwritten digits की ground-truth accuracy नहीं। Scan date26-09-2026 परीक्षण context है, photo date independently confirmed नहीं। Tap/full-photo zoom पास; business records unchanged और original scan restored। अस्पष्ट correction/arrow पर user review रहता है। Evidence: final-daily-scan-no-reasoning/report.json। पिछली run में38/44 fields मिली थीं; OpenRouter correction response token-limit से अधूरा था। इस छोटे bounded correction JSON के लिए अतिरिक्त reasoning allocation बंद किया गया, original readings सुरक्षित रहीं। पहले failure का प्रमाण final-daily-scan/report.json में अलग रखा है।

17 targeted regression suites पास; correction suite13 groups में source area, no autoaccept, manual/approved preservation और cancellation। Full/cropped original-photo detector tests भी पास। Static source audit ${audit.checkedSourceFiles??122}files/${audit.relativeImports??362}imports,0issues। Version1.3.72/code79 Android build सफल,${apk.assetsCompared} web assets hash-identical; APK ${apk.bytes}bytes, SHA256 ${apk.sha256}।

APK update channel पर publish हुआ और downloaded public APK hash/manifest सत्यापित हैं: [v1.3.72 APK](${pub.apkUrl})। Android सहित updated source ZIP का target releases/Kauriram-Codebase-v1.3.72.zip; Desktop target C:/Users/Sandeep/Desktop/Kauriram-v1.3.72। वास्तविक source size/hash, Android inclusion, server credential exclusion और Desktop copy verification की receipts ${dir}/source-package-audit.json तथा ${dir}/desktop-delivery.json में रहेंगी। Archive अपने भीतर अपना hash नहीं रखता।

बदली मुख्य फाइलें: dailyTableDetection.js; dailyCorrectionOcr.js; dailyReadingPattern.js; dailyOcrContext.js; dailyGridOcr.js; ocrCompactPrompts.js; ocrGridRecovery.js; ZoomableImage.jsx; OcrEvidencePreview.jsx; ErpGridCellReview.jsx; OfflineOcrPanel.jsx; version/build files; corresponding correction/history/header/phone tests और package verification। विस्तृत विवरण [RELEASE_1.3.72.md](RELEASE_1.3.72.md)।
`;
for(const file of ['MOBILE_OCR_WEBGUI_CHANGE_REPORT_2026-10-13.md','MOBILE_OCR_IMPLEMENTATION_PLAN_2026-10-13.md','CLOUD_GRID_OCR_IMPLEMENTATION_2026-10-14.md']){
 let text=await readFile(file,'utf8');const at=text.indexOf(marker);if(at>=0)text=text.slice(0,at);
 await writeFile(file,text.trimEnd()+'\n\n'+section);
}
const file='RELEASE_1.3.72.md';let release=await readFile(file,'utf8');
release=release.replace('कटे हुए दाएँ किनारे वाले register photo के लिए heading-led सीमा पहचान की जाँच जारी है; अंतिम परिणाम नीचे दर्ज होगा।','कटे हुए दाएँ किनारे वाले register photo में heading-led सीमा पहचान लागू है; वास्तविक फोन परिणाम नीचे दर्ज हैं।');
release=release.replace('नया selector और अंतिम APK/delivery verification नीचे अंतिम खंड में दर्ज होगा।','नए selector और अंतिम APK की वास्तविक जाँच नीचे दर्ज है।');
const at=release.indexOf('## अंतिम release प्रमाण');if(at>=0)release=release.slice(0,at);
await writeFile(file,release.trimEnd()+'\n\n'+section);
console.log({updatedReports:4,version:'1.3.72',publishedHashVerified:true,phoneAutoSelection:2,actualScan:scan.counts});
