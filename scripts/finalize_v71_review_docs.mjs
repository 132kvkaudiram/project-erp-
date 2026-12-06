// Assemble the final evidence summary; no credentials or photograph payloads.
import {readFile,writeFile} from 'node:fs/promises';
const dir='verification/mobile-keys-1.3.71';
const apk=JSON.parse(await readFile(`${dir}/apk-verification.json`,'utf8'));
const manifest=JSON.parse(await readFile(`${dir}/published-manifest.json`,'utf8'));
if(apk.sha256!==manifest.sha256)throw Error('Publication does not match final build');
const section=`## अंतिम समीक्षा — 18 अक्टूबर 2026, v1.3.71 / code78

पाँचों दी गई photos पर उपलब्ध Daily/ERP tables की वास्तविक Android जाँच पूरी हुई। विस्तृत counts, dates, manual alignment, cached pages और limitations [PHOTO_TEST_REVIEW_2026-10-18.md](PHOTO_TEST_REVIEW_2026-10-18.md) में हैं। Full code-path review और बदली फाइलें [CODEBASE_OCR_REVIEW_2026-10-18.md](CODEBASE_OCR_REVIEW_2026-10-18.md) में हैं।

- P3/P4 ERP के चार-चार घंटे:72 actual OCR fields +8 temperature estimates। P5:59 actual +8 estimates;13 review/response gaps। P1/P2 की ERP table फोटो में अधूरी है।
- Daily accepted counts P1=10/44, P2=32/44, P3=31/44, P4=42/44, P5=34/44; बाकी कारण अलग report में हैं। P1 में32 previous-form mismatches हैं। P4 में2 cached pages reuse हुईं। इसे सभी अंक सही होने का दावा न समझें।
- अंतिम APK का Gemini3.8 live scan: P4 के01:00 के18 actual boxes,1 request,0 cache,7.251s,errors0;2 temperatures अनुमान। Evidence: photo-suite/final-gemini-erp/report.json।
- अंतिम Daily test में P2 के3 पुराने OpenRouter pages reuse हुए:0 नई API calls,32 accepted/44;9 internal-dash decimal suggestions अब review में दिखीं। शेष2 order/decimal और1 previous-required। चार कोने manually मिलाए गए। Evidence: photo-suite/final-daily-separator/report.json।
- अंतिम phone approval test: real saved ERP142/160 →153/160, केवल explicit accept के बाद; नया OCR नहीं। Manual correction सुरक्षित,111 approval annotations persisted,180 companion-phase estimates अलग। सात बिना सुझाव के अंक नहीं बनाए गए। Test के बाद पुरानी scan restored; सभी business-record hashes unchanged।

### अंतिम implementation

नई handwritten Offline numeric scan हटाई; local printed-header/grid detection और पुराने Offline records की review/manual correction बनी है। केवल नए provider विकल्प Gemini/OpenRouter/Groq हैं। इसी वजह से native plugin/legacy compatibility files रखी गईं।

Gemini पर automatic all-key countTokens probes हटे। Model requests serialize/deduplicate; overload पर अधिकतम एक छोटी backoff retry, फिर cooldown और अधूरे page का provider fallback। वास्तविक quota-reset hint और ऐप की अनुमानित अगली कोशिश अलग दिखाई जाती हैं। Google server capacity/free quota बढ़ाने का दावा नहीं।

User-approved numeric ? suggestions/estimates आगे जाती हैं और source/provenance बनी है। Explicit Current/MW dash/ON/OFF/S/D/B/D/TRIP=0; unread/cropped cell या temperature/kV पर यह rule नहीं। Manual corrections प्राथमिक हैं।

Daily में known decimal count से मेल खाता internal dash केवल सुझाव बनता है; raw evidence नहीं बदलता। Previous+Present paired columns, stored previous checks, whole-hour ERP mapping और single-pass original-pixel crops बने हैं।

119 source files/346 relative imports की static जाँच में0 issues।23 targeted regression suites पास। Evidence: source-audit.json तथा final-regressions.txt। अंतिम Android build सफल और32 web assets identical। फोन पर version1.3.71/build78 स्थापित और जाँचा गया।

### प्रकाशन और delivery artifacts

APK update channel पर प्रकाशित है; public download का hash स्थानीय APK से मिला और manifest compatibility सत्यापित हुई। APK ${apk.bytes.toLocaleString('en-IN')} bytes; SHA256 \`${apk.sha256}\`। [प्रकाशित APK](${manifest.apkUrl})।

Android सहित source ZIP: \`releases/Kauriram-Codebase-v1.3.71.zip\`। Desktop delivery directory: \`C:/Users/Sandeep/Desktop/Kauriram-v1.3.71\`। Package script20MB सीमा जाँचता है; source audit में required code/tests/reports/Android/OCR env और service-role credential का बाहर रहना सत्यापित होता है। Source package और Desktop copy की वास्तविक size/hash receipts क्रमशः \`${dir}/source-package-audit.json\` और \`${dir}/desktop-delivery.json\` में हैं; archive अपने भीतर अपना hash नहीं रखता।

इस testing batch में नए ऐतिहासिक SAP records नहीं भेजे गए। पूरी तरह कटे/overwritten boxes, तारीख mismatch और provider deadline के कारण बची readings को अनुमान से certified नहीं किया गया। Reviewed suggestions और station-rule estimates वास्तविक handwritten OCR से अलग पहचाने जाते हैं।
`;
for(const [file,marker] of [
 ['RELEASE_1.3.71.md','## Pending — पाँच नई फोटो'],
 ['MOBILE_OCR_WEBGUI_CHANGE_REPORT_2026-10-13.md','### Pending — पाँच फोटो और अंतिम वितरण'],
 ['CLOUD_GRID_OCR_IMPLEMENTATION_2026-10-14.md','### Pending — पाँच फोटो और अंतिम वितरण']]){
 let s=await readFile(file,'utf8');const n=s.lastIndexOf(marker);if(n>=0)s=s.slice(0,n);else if(s.includes('## अंतिम समीक्षा —'))s=s.slice(0,s.lastIndexOf('## अंतिम समीक्षा —'));
 await writeFile(file,s.trimEnd()+'\n\n'+section,'utf8');
}
const planFile='MOBILE_OCR_IMPLEMENTATION_PLAN_2026-10-13.md';let plan=await readFile(planFile,'utf8');const marker='### Pending — पाँच फोटो का अंतिम परीक्षण और वितरण';const n=plan.lastIndexOf(marker);if(n>=0)plan=plan.slice(0,n);
await writeFile(planFile,plan.trimEnd()+`\n\n### अंतिम कार्य-योजना और सत्यापन\n\n- [x] पाँच photos की उपलब्ध Daily/ERP table जाँच; incomplete table, manual selection, provider gap और estimates अलग report।\n- [x] Whole-box सीमा, sharp source crop, paired Previous/Present और peak-hour physical mapping।\n- [x] Offline numeric scan retirement; local grid/printed detection और legacy review सुरक्षित।\n- [x] User approval/manual precedence/explicit-zero; raw evidence और estimated phases की पहचान।\n- [x] Short Gemini overload retry/cooldown, no automatic all-key probes, unfinished-page fallback।\n- [x] Daily internal-dash suggestion with known decimal places; automatic acceptance नहीं।\n- [x]119 source files static audit,23 regressions, final APK build32assets identical।\n- [x] Final phone approval and actual Gemini scan; business records unchanged and previous scan restored।\n- [x] v1.3.71 public APK/hash/manifest verification।\n- Source ZIP/Desktop delivery और phone cleanup receipts: source-package-audit.json, desktop-delivery.json और phone-cleanup.json में final verification दर्ज होगी।\n\n${section}`);
const photo='PHOTO_TEST_REVIEW_2026-10-18.md';let p=await readFile(photo,'utf8');p=p.replace('इस रिपोर्ट के समय वे अंतिम चरण लंबित हैं।','अंतिम receipts release रिपोर्ट में दर्ज हैं।');
if(!p.includes('## अंतिम APK में पुनः जाँच'))p+=`\n\n## अंतिम APK में पुनः जाँच\n\nGemini3.8 ने P4 के01:00 के18 actual boxes एक live request में7.251s में पढ़े (cache0/errors0),2 temperature estimates अलग। अंतिम Daily P2 run ने3 cached OpenRouter pages reuse करके9 internal-dash values के decimal-review suggestions दिखाए;32/44 accepted रहे।0 नए network requests, manual corners required। Final approval test ने displayed suggestions स्वीकार कीं, manual input बचाया और बाद में original scan restore की। Evidence folders: final-gemini-erp, final-daily-separator; final-approval-phone.json।\n`;
await writeFile(photo,p);
console.log('Final release, implementation plan, change report and photo evidence updated.');
