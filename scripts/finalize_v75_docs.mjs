// Write release documentation only after phone, publication and cleanup proofs.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const version='1.3.75',base=`verification/mobile-keys-${version}/`;
const json=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const apk=await json(base+'apk-verification.json'),published=await json(base+'published-manifest.json');
assert.equal(published.latestVersion,version);assert.equal(published.sha256,apk.sha256);
const ui=await json(base+'clean-ui/report.json');assert(ui.passed);assert.equal(ui.exports.filter(e=>e.nativeFileWritten).length,8);
const source=await json(base+'source-audit.json');assert.equal(source.issues.length,0);
const cleanup=await json(base+'phone-cleanup.json');assert(cleanup.awakeRestored&&cleanup.forwardRemoved&&cleanup.installedApkMatches);
const gridNames=['daily-photo7','daily-sep23','daily-sep21','erp-photo1-peak','erp-sep21-eight','erp-sep30-final','erp-sep29-edge'];
const supplyNames=['supply-photo7-final','supply-sep23-verified','supply-sep28-verified','supply-oct12-final'];
const grid=[],supply=[];
for(const name of gridNames){const r=await json(base+name+'/report.json');assert(!r.error&&r.businessRecordsUnchanged&&r.previousScanRestored);grid.push({name,...r})}
for(const name of supplyNames){const r=await json(base+name+'/report.json');assert(!r.error&&r.businessRecordsUnchanged&&r.previousScanRestored);supply.push({name,...r})}
const ufr=supply.find(r=>r.name==='supply-oct12-final');assert.equal(Object.keys(ufr.ufr).length,4);for(const v of Object.values(ufr.ufr))assert.equal(v.reduce((s,e)=>s+e[2],0),40);
assert(supply.find(r=>r.name==='supply-photo7-final').result.remarks.events.some(e=>e.feederId==='cap_bank'&&e.runMins===360));
const geometry=await json('verification/argon75/geometry-regression.json');assert.equal(geometry.filter(r=>r.erp).length,9);
const baseline=await json('verification/argon75/baseline/results.json');
const geometryTable=geometry.map((g,i)=>`| ${i+1} | ${g.name} | ${baseline[i].erp.ok?'मिली':'नहीं मिली'} | मिली${g.edgeClipped?' · किनारा कटा':''} | ${g.daily?'दोनों कॉलम मिले':'पूरी Daily table नहीं; auto चयन रोका'} |`).join('\n');
const gridTable=grid.map(r=>`| ${r.mode} | ${r.readingDate} | ${r.photo} | ${r.initialAutomaticSelection?'हाँ':'भीतर का mesh अस्वीकार; manual चयन चाहिए'} | ${r.counts?`${r.counts.filled}/${r.counts.total} भरी; ${r.counts.review} जाँच; ${r.counts.estimatedTemperatures} तापमान अनुमान`:'OCR request नहीं भेजी'} | ${r.scanMs?Math.round(r.scanMs/1000)+'s':'—'} |`).join('\n');
const supplyTable=supply.map(r=>`| ${r.scanDate} | ${r.photo.split(/[\\/]/).at(-1)} | ${r.result.remarks.events.length} events | ${Math.round(r.ms/1000)}s | ${r.result.remarks.__warnings.length} समीक्षा संकेत |`).join('\n');
const supplyDetails=supply.map(r=>`### ${r.scanDate}\n\n${r.result.remarks.events.map(e=>`- ${e.feederName||e.feederId}: ${e.faultType}, ${e.startTime}–${e.endTime}, ${e.isCapBank?e.runMins:e.durationMins} मिनट।`).join('\n')}\n\n${r.result.remarks.__warnings.length?'समीक्षा संकेत: '+r.result.remarks.__warnings.join(' / '):'समय सूची की अतिरिक्त चेतावनी नहीं मिली।'}\n\nप्रमाण: ${base+r.name}/report.json; phone.png. सभी drafts पर operator review आवश्यक है।`).join('\n\n');
const report=`# v1.3.75 — स्वतंत्र OCR ऑडिट, सरल स्क्रीन और मोबाइल सत्यापन

तारीख: 21 अक्टूबर 2026 (Asia/Calcutta)। Android versionCode 82। मूल workspace E:/Codebases/132KV Kaudiram; root src/android संशोधित। पुराने Kauriram/ और codebase/ प्रतिरूपों को release source नहीं माना गया।

## माँग और निष्कर्ष

Gemini Argon की चार समस्याओं को मूल v1.3.74 स्रोत और उपयोगकर्ता की नौ तस्वीरों से स्वतंत्र रूप से जाँचा। मुख्य दोषों पर सुधार किए; “हर फोटो में 100% grid lock / OCR accuracy” का दावा स्वीकार नहीं किया। बाद के निर्देशों के अनुसार स्क्रीन सरल कीं, निर्देश व diagnostics सेटिंग्स में रखे, रिपोर्ट export केवल PDF/JPG किया (Supply में सीधा WhatsApp अपवाद), और TokenHarbor में DeepSeek प्राथमिक / MiMo fallback किया।

| दावा | स्वतंत्र निष्कर्ष और लागू बदलाव |
|---|---|
| ERP 7-band median और दाईं परछाई | v74 में सात bands थे। अब तेरह bands, deterministic two-band consensus, अगली नियमित पंक्ति का termination penalty, 29 printed rules बनाम cell interiors का ink contrast और दाएँ endpoint का local fit है। चौड़ाई की बाधा कुछ मुड़ी फोटो पर ढीली की, पर पूरी row family अनिवार्य रखी। |
| Daily peak / छोटी rows | 3.2px न्यूनतम row step, vertical slope ±0.16, नाम वाले चौड़े कॉलम में text peaks सहने वाला match और बाहरी vertical border गायब होने पर छपी आड़ी लाइनों के सिरों से नाम-कॉलम का किनारा मिला। Strict single-pixel peak split से एक वास्तविक फोटो बिगड़ी; उसे सक्षम नहीं किया। हर 1px केस ठीक होने का दावा नहीं। Slope को ठीक-ठीक radian न कहें। |
| Remarks spelling / group restore / alarm | trifed और हिंदी shorthand/Roman T/F पहचान मजबूत हुई। triped/triping जैसी कुछ spellings और exact Roman aliases पहले से आंशिक समर्थित थीं; केवल शब्द count=0 से अनुपस्थिति सिद्ध नहीं होती। हाल के स्पष्ट named group पर All/Above restore scoped है। Alarm timestamp trip/restoration नहीं बनाता। |
| AppSavy 24:00 restoration | actual end और accounting day-end अलग किए। assumed 24:00 पर केवल outage जाता है; pending में actual restoration time चाहिए। Missing end को start से भरने वाला fallback हटाया। capacitor और एक batch के duplicate jobs अलग हुए। Live AppSavy पर बनावटी outage डालकर परीक्षण नहीं किया। |

180° ERP uprightScore प्रयोग सभी उल्टी तस्वीरों पर विश्वसनीय नहीं था; release से हटाया। घुमाने का मैनुअल विकल्प उपलब्ध है। Local column mesh tracking और original-source crop पहले से थे; इन्हें नए बदलाव के रूप में प्रस्तुत नहीं किया।

## लागू करने का क्रम

1. मूल detection/parser/push स्रोत की verification/argon75/baseline-source में प्रति और नौ फोटो पर baseline बनाया।
2. ERP/Daily बाहरी चयन सुधारा; source pixel crop तथा curvature regression चलाए।
3. टिप्पणी और AppSavy guards लागू किए; 197 AppSavy और 169 fault-class checks सहित targeted tests चलाए।
4. यूज़र मैनुअल/OCR मॉनिटर, उपयोग के क्रम में बटन, PDF/JPG और DeepSeek प्राथमिक लागू किए।
5. APK फोन में लगाया और अलग दिनों की तस्वीरें पढ़ीं। Cap/Bank की गलत transformer identity तथा SD/restore contradiction पर वास्तविक परीक्षण से सुधार जोड़े।
6. सुधार वाले APK में कठिन दिन फिर जाँचे; आठ घंटे का ERP batch, चारों रिपोर्ट के आठ native export, मैनुअल/search और diagnostics सत्यापित किए।
7. APK hash/installed copy/public download मिलाए; update manifest प्रकाशित किया। Android सहित छोटा source ZIP और Desktop receipts अलग सत्यापित किए जाते हैं।

## प्रमुख बदली फाइलें

| फाइल / समूह | क्या और क्यों बदला |
|---|---|
| src/lib/erpTableDetection.js | 13-band consensus, पूरी 29-rule family, desk-shadow rejection, measured endpoints; upright experiment हटाया। |
| src/lib/dailyTableDetection.js | छोटी rows, skew, text peak tolerance, छपी horizontal endpoints से missing name-edge recovery। |
| src/components/ErpGridAlignModal.jsx | नई outer detection metadata; failure पर अनुमानित पूरी फोटो का grid चुपचाप नहीं लगाया। Original single-pass sampling यथावत। |
| src/lib/erpGridReview.js | फोटो किनारे तक आने पर आखिरी कॉलम/अंक जाँचने की चेतावनी। Invalid/folded mesh अभी भी रोका जाता है। |
| src/lib/remarksTimelineNormalization.js | array/object literal rows, aliases, scoped group restore, held बनाम trip, taken बनाम restore, alarm और explicit Cap/Bank correction। |
| src/lib/remarksParser.js, src/config/supplyFeeders.js | हिंदी/Roman aliases, day-end provenance स्थिर; normalization pipeline में literal checks। 00:00 और explicit24:00 वाले एक दिन के अलग episodes को fake overnight cascade बनने से रोका। |
| src/lib/remarksComplexRepair.js | पुराने S/D/B/D नियमों का literal timeline से प्रवर्तन: return-only carry-in, बाद का actual close, previous episode से अलग current episode, failed close→SD→day-end। केवल स्पष्ट ज्ञात feeder की first SD return से missing carry-in draft बनता है। |
| src/lib/ocrCompactPrompts.js | छोटे spelling/relay/Cap-Bank निर्देश; O/C और E/F दोनों का पूरा line-end पढ़ना। |
| src/lib/appsavyOutagePolicy.js | actual restoration, accounting fields, explicit operator time और batch filtering का साझा नियम। |
| src/lib/appsavyPush.js | fake 24:00 restoration और missing-end=start fallback रोका; capacitor request से पहले रोका। |
| src/lib/appsavyBulkQueue.js, src/lib/appsavyPendingStore.js | filtered queue, pending accounting provenance और actual restoration edit persist। |
| AppSavyVerifyModal.jsx, RemarksEventsPanel.jsx, AppSavyPendingRestorations.jsx, RemarkEventEditModal.jsx | वास्तविक end/time input, capacitor push controls हटे, changed end पर explicit confirmation, assumed end editing के दौरान नहीं मिटा। |
| src/components/UserManual.jsx | searchable Hindi manual: फोटो/ग्रिड, Daily, ERP/SAP, Supply, quota और समीक्षा नियम एक जगह। |
| src/components/OcrMonitor.jsx, Settings.jsx | तीनों flows के errors, scan logs, last AI report और locally observed provider retry status सेटिंग्स में। Advanced AI settings बंद समूह में। |
| src/App.jsx, OfflineOcrPanel.jsx | error sync app स्तर पर; panel की नई errors shared history में; सक्रिय error छोटा, पूरा विवरण monitor में। Current progress/review/empty-hour warnings सामने। |
| DailyEntry.jsx, SupplyPosition.jsx, ErpUpload.jsx, DeveloperProfile.jsx | बार-बार दिखते diagnostics/instructions हटे; date/photo→scan→review→save/upload क्रम; secondary controls बंद समूह में; mobile date overflow/overlap सुधरा। ERP में एक मुख्य upload और एक photo entry। |
| MonthlyReport.jsx, TrippingReport.jsx | Print/CSV/Send Monthly export controls हटे; केवल PDF/JPG। पुराने record/calculation stores नहीं बदले। |
| src/lib/supplyExport.js | Supply का वास्तविक PDF और JPG export; PDF में वही rendered image A4 पर फिट। Android files-only share और web download। WhatsApp का पहले का direct text flow बचा। |
| tokenHarborOcr.js, ocrProviderPolicy.js, Settings/Panel labels | deepseek-v4.1-flash:free प्राथमिक, mimo-v2.6-flash:free fallback। Same-photo budget, cooldown, cancel और paid-model rejection बने रहे। |
| package.json/package-lock.json, src/lib/ocr.js, android/app/build.gradle | v1.3.75 / code82। |
| scripts/tests और packaging | वास्तविक-photo detection, remarks, open-outage mock, native UI/export proofs, नए source/report की ZIP में अनिवार्यता और Desktop copy/hash receipt। |

## नौ फोटो का स्थानीय geometry परीक्षण

मूल तस्वीरों के pixels detection thumbnail से बदले नहीं गए। ERP 1600px और Daily2600px detection पर परीक्षण है। नीचे “मिली” सिर्फ बाहरी table पहचान है; पूरे mesh और handwriting की accuracy उससे सिद्ध नहीं होती।

| # | फोटो | v74 ERP outer | v75 ERP outer | v75 Daily |
|---|---|---|---|---|
${geometryTable}

दो पहले के पूरे ऊर्जा रजिस्टर IMG_20261013_174816_1.jpg और IMG_20260919_154904.jpg भी detect हुए। Partial Daily को पूरा template मानकर गलत feeder क्रम नहीं दिया गया। Desk वाले पहले दो फोटो के corrected right endpoints image edge से पहले हैं।

प्रमाण: verification/argon75/baseline/, candidate7/, geometry-regression.json। नया test फोटो सीधे पढ़ता है; दूसरे computer पर KAURIRAM_PHOTOS_DIR से folder बदलें। Annotated outputs बनाने के लिए node scripts/audit_argon_photos.mjs candidate चलाएँ। Sharp development runtime में चाहिए।

## वास्तविक फोन — अलग-अलग दिन

नया APK Android फोन के वास्तविक WebView/native network में चला। Photo input, grid, OCR और review controls उसी ऐप से चले। Supply की हस्तलिखित टिप्पणी पर rectangular crop इस्तेमाल किया; Supply में hourly table जैसा auto grid लागू होने का दावा नहीं है। चुने provider TokenHarbor पर DeepSeek की वास्तविक HTTP200 image requests हुईं।

| सेक्शन | reading date | फोटो | auto grid | परिणाम | OCR समय |
|---|---|---|---|---|---|
${gridTable}

Filled count स्वतंत्र handwriting accuracy प्रतिशत नहीं है। Daily में previous-form-mismatch का अर्थ फोटो की पिछली reading और पहले से सेव फॉर्म के अंक अलग हैं; reading को मिटाकर चुपचाप नया अंक नहीं भरा। Decimal/order guards और ? सुझाव operator review में हैं। Eight-hour ERP में 144 photo readings +16 स्पष्ट station temperature estimates हैं; half-hour data पूरे घंटे के रूप में नहीं आया।

29सितम्बर की IMG_20261004_065954.jpg पर outer detector सफल था, लेकिन Android पर full mesh में lines का fold/cross मिला; confirmation/OCR भेजने से पहले रुका। पूरी सीमा वाली बेहतर फोटो या manual alignment चाहिए। इसलिए नौ फोटो पर “100% full grid lock” नहीं लिखा गया।

| Supply तारीख | फोटो | draft | समय | review |
|---|---|---|---|---|
${supplyTable}

${supplyDetails}

30सितम्बर में Cap/Bank को 10MVA T/F मानने से छूटा रन अब18:00–24:00 =360मिनट मिला। 12अक्टूबर में Bansgaon Tehsil, Bansgaon Gramin, Gajpur, Unwal प्रत्येक पर17:40–17:45,17:50–18:05,18:10–18:30 =40मिनट UFR मिला।

23/28सितम्बर की कठिन पंक्तियों में spelling/time/relay के लिए समीक्षा संकेत बचे हैं। उदाहरणतः30सितम्बर की line-end E/F को मॉडल ने O/C quote के बाद छोड़ दिया था; केवल field count देखकर relay को सही नहीं माना गया। Short prompt दोनों codes माँगता है और literal quote में दोनों हों तो local ocef mapping है, पर जो pixels पढ़े ही न गए हों उनकी guarantee नहीं। अस्पष्ट feeder/SD return तथा पुराने form values फोटो से जाँचें।

## साफ स्क्रीन और export का फोन परीक्षण

- Daily, Supply, Max/Min & Tripping और Monthly में केवल PDF/JPG export controls मिले। Supply में सीधा WhatsApp button एक है। SAP के लिए .txt सुविधा अलग उपयोग की वजह से बनी है।
- सभी आठ export files फोन के native Filesystem cache में सचमुच बनीं; PDF/JPEG signatures जाँचे। Test ने Share intercept किया; किसी contact को संदेश नहीं गया। Supply PDF image आधारित है, searchable text PDF नहीं।
- Monthly की जाँच फोन में मौजूद 01-08-2026 opening और01-09-2026 closing से हुई; missing dates का बनावटी record नहीं बनाया।
- चारों screens और ERP में page overflow0। Manuals search और Settings OCR monitor खुले। ERP photo selector1 और मुख्य Auto-Upload1 मिला; upload, scan/review के बाद है।
- Reading की छोटी फोटो पर zoom/pinch/pan/reset और पूरी मूल फोटो खोलना Daily/ERP में चला; zoom से नई OCR call0।

प्रमाण: ${base}clean-ui/report.json और daily/supply/tripping/monthly.pdf/.jpg; grid/OCR screenshots अपने scan folders में। परीक्षण के दौरान v75 के successive builds बने; अंतिम S/D/cascade code को23/28सितम्बर पर फिर live जाँचा। अंतिम parser changes से grid sampling नहीं बदली। अंतिम installed APK hash नीचे है।

## परीक्षण और व्यावहारिक सीमा

- 197/197 AppSavy,169/169 fault checks; handwritten aliases/group/alarm/Cap-Bank तथा captured multi-episode tests पास। Transport tests mocked हैं; SAP/AppSavy business upload इस audit में नहीं किया।
- Original-source curved crop, paired44 Daily boxes, outline coverage, faint decimal/blur sampler, table detectors, targeted grid review और free-only TokenHarbor order/cooldown tests पास।
- Source audit ${source.checkedSourceFiles} files / ${source.relativeImports} relative imports /0issues। APK के ${apk.assetsCompared} web assets dist से hash-identical।
- सभी scan tests में business database hashes समान और पिछला scan cache restore हुआ। Test से बिजली रिकॉर्ड Apply/Save/ERP Push नहीं किया गया।
- पहले से blurry/cut अक्षर सिर्फ grid से वापस नहीं आते। सही फोटो और operator approval आवश्यक हैं। Free provider quota/availability unlimited नहीं हुई; local grid तथा saved-page reuse quota बचाते हैं। Offline handwritten scan फिर चालू नहीं किया।

## Release और delivery

APK: releases/Kauriram-Energy-v${version}.apk — ${apk.bytes} bytes। SHA256: ${apk.sha256}। Installed APK hash भी समान। [प्रकाशित APK](${published.apkUrl})। Public download और update manifest जाँचे।

Source: releases/Kauriram-Codebase-v${version}.zip; Android/Gradle wrapper सहित, node_modules/build caches छोड़कर। 20MB ceiling, required source,10 OCR env entries और service-role exclusion की अंतिम receipt ${base}source-package-audit.json में है। User-authorized OCR configuration मौजूद है; release service-role JWT source/APK में नहीं जोड़ा गया।

Desktop: C:/Users/Sandeep/Desktop/Kauriram-v${version}; copied hashes desktop-delivery.json में। फोन awake setting मूल0 पर और temporary forwarding हटे; receipt phone-cleanup.json।
`;
await fs.writeFile('ARGON_OCR_REVIEW_2026-10-21.md',report);
const release=`# Kauriram v${version}\n\n21 अक्टूबर2026 · Android code82\n\n- ERP/Daily printed-grid detection मजबूत; desk shadow और missing name-border संभले। Original image sampling बरकरार; unreliable180° auto feature शामिल नहीं।\n- Supply handwritten aliases, groups, alarm, Cap/Bank और literal S/D return/cascade handling सुधरी। Assumed24:00 से AppSavy restoration नहीं जाती।\n- Settings में searchable यूज़र मैनुअल और OCR status/logs; मुख्य screens और बटन उपयोग के क्रम में सरल।\n- रिपोर्ट export PDF/JPG; Supply में direct WhatsApp भी।\n- TokenHarbor: DeepSeek Free primary → MiMo Free fallback।\n\nवास्तविक फोन पर अलग दिन,8-hour ERP batch, चारों रिपोर्ट के8 exports जाँचे। संदिग्ध readings और clipped photo का manual review आवश्यक है। पूरी जाँच/बदली फाइलें: ARGON_OCR_REVIEW_2026-10-21.md।\n\nAPK ${apk.bytes}bytes; SHA256 ${apk.sha256}। चैनल प्रकाशित; source ZIP/Android Desktop folder Kauriram-v${version} में।\n`;
await fs.writeFile(`RELEASE_${version}.md`,release);
const marker='## 21 अक्टूबर 2026 — v1.3.75 स्वतंत्र ऑडिट और साफ मोबाइल स्क्रीन';
const appendix=`\n\n${marker}\n\n${release.split('\n').slice(3).join('\n')}\n\nचार मुख्य सुधार और उनकी सीमाएँ, नौ original photos की table, अलग दिनों के actual APK scan और 197+169 checks का विस्तृत record [ARGON_OCR_REVIEW_2026-10-21.md](ARGON_OCR_REVIEW_2026-10-21.md) में है।\n\nImplementation क्रम पूरा: baseline → measured grid fixes → remarks/push guards → simple UI/manual/monitor → phone/live OCR → final APK/public hash → Android source/Desktop receipts। कोई fake SAP/AppSavy upload नहीं किया। Phone business hashes/cache और original awake setting सुरक्षित रहे।\n`;
for(const p of ['MOBILE_OCR_WEBGUI_CHANGE_REPORT_2026-10-13.md','MOBILE_OCR_IMPLEMENTATION_PLAN_2026-10-13.md','CLOUD_GRID_OCR_IMPLEMENTATION_2026-10-14.md']){
 const before=await fs.readFile(p,'utf8');assert(!before.includes(marker),'Do not overwrite a finalized report');await fs.writeFile(p,before.trimEnd()+appendix);
}
console.log({version,document:'ARGON_OCR_REVIEW_2026-10-21.md',phonePhotoTests:grid.length+supply.length,nativeExports:8,published:true});
