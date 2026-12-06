// Final delivery receipts: run only after the public APK has been verified.
import {readFile,writeFile} from 'node:fs/promises';
const version='1.3.68',dir=`verification/mobile-keys-${version}`;
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const apk=await json(`${dir}/apk-verification.json`),manifest=await json(`${dir}/published-manifest.json`),daily=await json(`${dir}/daily-smart-grid-phone.json`),erp=await json(`${dir}/smart-grid-phone.json`),auto=await json(`${dir}/auto-grid-ui.json`);
if(manifest.latestVersion!==version||manifest.sha256!==apk.sha256||!daily.narrowCellBlocked||!erp.blocked)throw Error('Final receipts incomplete');
const publicUrl=manifest.apkUrl;
let text=await readFile('RELEASE_1.3.68.md','utf8');
text=text.replace(/Daily extension का code[^\n]+/,`Daily extension, automated suites और वास्तविक फोन पर ERP/Daily geometry जाँच पूरी है। v${version}/code75 फोन में install है; public APK download का SHA-256 और update manifest सत्यापित हैं। Android सहित source ZIP और Desktop files की स्वतंत्र receipts साथ दी गई हैं।`);
text=text.replace('पुराने release document की pending तालिका के स्थान पर यह receipt उसकी publication स्थिति बताती है; इसे v1.3.68 का hash नहीं माना जाए।','यह पिछली release की receipt है; अंतिम v1.3.68 का hash नीचे है।');
text=text.replace('ये v1.3.67 के परिणाम हैं; v1.3.68 की Daily फोन receipt नीचे अलग भरनी है।','यही ERP परीक्षण अंतिम v1.3.68 पर भी दोहराया गया; उसकी अलग receipt नीचे है।');
text=text.slice(0,text.indexOf('## v1.3.68 की अंतिम फोन जाँच और वितरण'))+`## v1.3.68 की अंतिम फोन जाँच और वितरण

| चरण | अंतिम स्थिति / receipt |
| --- | --- |
| Web/Android build | v1.3.68 / code75; build और installation सफल |
| APK | ${apk.bytes.toLocaleString('en-IN')} bytes; embedded web assets ${apk.assetsCompared}, सभी समान |
| APK SHA-256 | \`${apk.sha256}\` |
| Signature | पुराने app का ही signing certificate; SHA-256 \`bac635c24a3327d1e7c04f62fb585727e1195d8af781cfd73df82b20d15a8260\` |
| Daily फोन | 2 columns, 22 logical meters / 25 physical rows, warpVersion4; 28/29 printed lines; 1 weak boundary |
| Daily paired review | 2 original + 2 aligned boxes; Previous/Present labels, horizontal overflow0; narrow-cell रोक और reset2×22 पास; 22 saved readings अपरिवर्तित |
| ERP फोन | IMG20261014161816.jpg; 07–14 के8घंटे; 91/94 lines; alignment ${auto.state.ms}ms; चुने8rows/बाकी20मंद; original Oil/MW review; narrow-cell रोक/reset पास |
| Mobile viewport | ERP portrait${erp.initial.viewportHeight}px और landscape${erp.landscape.viewportHeight}px canvas; footer visible; overflow0; Daily paired view overflow0 |
| Update channel | [APK डाउनलोड](${publicUrl}); public APK hash और version.json दोनों मिले |
| Source package | \`Kauriram-Codebase-v1.3.68.zip\`; Android source/Gradle wrapper/resources सहित; exact bytes/hash और required-file audit \`source-package-audit.json\` में |
| Desktop | \`C:\\Users\\Sandeep\\Desktop\\Kauriram-v1.3.68\`; APK, source ZIP, reports और delivery receipts |

Geometry/preview जाँच में external OCR requests **0**। कोई नया SAP upload या business reading Apply नहीं किया गया। यह नए OCR accuracy result का दावा नहीं है। मूल crop और rectified crop के screenshots देखे गए; Oil47 और MW14.6 के पूरे strokes/decimal दोनों में सुरक्षित रहे। Daily paired अंक भी दोनों views में पूरे हैं। बहुत बड़े display पर source resolution की सीमा रहेगी; app कोई नया अंक बनाकर blur नहीं ढकता।

Evidence folder: \`verification/mobile-keys-1.3.68/\` — \`daily-paired-alignment-phone.json\`, \`daily-smart-grid-phone.json\`, \`smart-grid-phone.json\`, \`auto-grid-ui.json\`, \`apk-verification.json\`, \`published-manifest.json\`, \`source-package-audit.json\`, \`desktop-delivery.json\`। Phone test scripts: \`mobile_daily_paired_verify.mjs --align-only\`, \`mobile_daily_smart_grid_verify.mjs\`, \`mobile_auto_grid_verify.mjs\`, \`mobile_smart_grid_verify.mjs\`।
`;
await writeFile('RELEASE_1.3.68.md',text);
let prior=await readFile('RELEASE_1.3.67.md','utf8');
prior=prior.replace(/कार्यान्वयन और नीचे दर्ज automated tests पूरे हैं\.[^\n]+/,'कार्यान्वयन, automated tests, actual phone geometry/preview और public release67 सफल हैं। बाद के Daily सुधार सहित अंतिम Desktop delivery v1.3.68 में है; RELEASE_1.3.68.md देखें।');
prior=prior.replace('अंतिम चरण की receipts अभी लंबित हैं।','अंतिम वितरण receipts नीचे और RELEASE_1.3.68.md में हैं।');
prior=prior.slice(0,prior.indexOf('## वास्तविक फोन जाँच और वितरण — PENDING'))+`## वास्तविक फोन जाँच और वितरण

v1.3.67/code74 फोन पर install और जाँचा गया:94सीमाएँ,91साफ;07–14की8rows; Oil/MW original-vs-flat review; narrow-cell रोक/reset; portrait/landscape overflow0;0external OCR requests और कोई SAP write नहीं। APK38,053,594bytes, SHA-256 \`6fcaed241b7eee8cbfb975001442b1886414f6259a4329d5e6e36dbf925827ec\`। Public download/hash और manifest सत्यापित: \`verification/mobile-keys-1.3.67/published-manifest.json\`।

इसी codebase के ऊपर Daily का अंतिम विस्तार v1.3.68 में प्रकाशित और Desktop पर दिया गया। अलग67source ZIP की जगह सभी सुधारों वाला68package लें। विस्तृत receipts [RELEASE_1.3.68.md](RELEASE_1.3.68.md) में हैं।
`;
await writeFile('RELEASE_1.3.67.md',prior);
let old=await readFile('RELEASE_1.3.66.md','utf8');
old=old.replace('इस अंतिम PDF बदलाव की visual verification और अंतिम release package की पुनः जाँच अभी शेष है।','Final PDF की दोनों pages में signatures, UFR और coverage दृश्य रूप से जाँचे गए; monthly-final-1.png और monthly-final-2.png evidence हैं।');
old=old.replace('अंतिम PDF layout बदलाव के बाद package/hash verification, update-channel publication और Android सहित Desktop source ZIP की अंतिम receipt अभी दर्ज की जानी है।','यह66tested build है; इसका पूरा काम final v1.3.68 APK/source delivery में शामिल है। Final PDF layout जाँच पास; नवीनतम public/ZIP receipts RELEASE_1.3.68.md में हैं।');
await writeFile('RELEASE_1.3.66.md',old);
const summary=`## अंतिम अपडेट — v1.3.68 / code75 — 16 अक्टूबर 2026

यह स्थिति नीचे के ऐतिहासिक status से प्राथमिक है। ERP तथा Daily Previous+Present में smart printed-line grid, actual ink centering, बीच से टूटी boundary की जाँच, पूरे cell pixels और मूल/सीधी फोटो का बड़ा comparison लागू और फोन पर जाँचा गया। अस्पष्ट लाइनें चेतावनी में रहती हैं; बेहद सँकरे/गलत खाने confirmation तथा OCR entry दोनों पर रुकते हैं। Auto-grid reset उपलब्ध है।

ERP में पहले चुने1–8घंटे ही उजले/हरे, बाकी rows मंद; चुने घंटों पर6×focus और label; photo-selection के बाद घंटे दोबारा नहीं लिखने पड़ते। Daily में25printed rows/22meters का स्थायी mapping, दोनों readings साथ compare, Difference/MF ऐप की गणना हैं। मूल pixels से एक warp; full-edge crop; retry tiles native size पर—बार-बार resize से बचाव।

अंतिम फोन: Daily2original+2aligned previews,1weak boundary, reset2×22; ERP91/94lines,8selected hours, Oil/MW comparison; दोनों में narrow-cell रोक पास। Saved readings नहीं बदलीं, नए OCR API calls0, SAP transactions0। पहले के camera/recent-photo3sections, monthly PDF/CSV, UFR warning और scan restore सब शामिल हैं। Offline handwritten recognizer की पहले दर्ज सीमा बनी है।

विस्तृत implementation, हर बदली file, tests, limitations और final delivery receipts: [RELEASE_1.3.68.md](RELEASE_1.3.68.md), [ERP सुधार67](RELEASE_1.3.67.md), [मासिक/कैमरा66](RELEASE_1.3.66.md)। अंतिमAPK SHA-256: \`${apk.sha256}\`। [अपडेट APK](${publicUrl})। Android सहित source ZIP और reports Desktop के \`Kauriram-v1.3.68\` folder में हैं; ZIP आकार/hash की receipt \`source-package-audit.json\` में है।

`;
for(const file of ['MOBILE_OCR_WEBGUI_CHANGE_REPORT_2026-10-13.md','MOBILE_OCR_IMPLEMENTATION_PLAN_2026-10-13.md','CLOUD_GRID_OCR_IMPLEMENTATION_2026-10-14.md']){
 const previous=await readFile(file,'utf8');if(!previous.startsWith('## अंतिम अपडेट — v1.3.68'))await writeFile(file,summary+previous.replace('यह सबसे नया status नीचे के ऐतिहासिक निर्देशों से प्राथमिक है।','यह v1.3.66 का ऐतिहासिक status है; final68स्थिति ऊपर देखें।').replace('Portrait PDF signature clipping का अंतिम सुधार किया गया; उसकी visual recheck तथा अंतिम APK/update channel/Desktop ZIP receipt अभी रिलीज़ रिपोर्ट में पूरी की जानी है।','Portrait PDF की अंतिम visual जाँच पास है; अंतिमAPK/update/Desktop receipts RELEASE_1.3.68.md में हैं।'));
}
console.log('Final smart-grid reports updated from verified APK, phone and public manifest receipts.');
