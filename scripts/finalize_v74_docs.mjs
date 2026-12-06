import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
const version='1.3.74',dir=`verification/mobile-keys-${version}`;
const read=async name=>JSON.parse(await readFile(`${dir}/${name}`,'utf8'));
const [apk,published,phone,scan]=await Promise.all(['apk-verification.json','published-manifest.json','deepseek-fallback/report.json','deepseek-fallback/erp-scan/report.json'].map(read));
assert.equal(apk.sha256,published.sha256);assert(phone.passed&&phone.businessRecordsUnchanged);
assert.equal(scan.info.version,version);assert.equal(scan.info.build,'81');
assert(phone.calls.some(c=>c.model==='mimo-v2.6-flash:free'&&c.synthetic&&c.status===503));
assert(phone.calls.some(c=>c.model==='deepseek-v4.1-flash:free'&&!c.synthetic&&c.status===200));
assert(scan.previousScanRestored&&scan.businessRecordsUnchanged);
const marker='## 20 अक्टूबर 2026 — v1.3.74 / code81: TokenHarbor में DeepSeek Free fallback';
const section=`${marker}

### लागू बदलाव और क्रम

TokenHarbor के मौजूदा key/env पर दो image-capable free models की निश्चित allowlist है:

1. mimo-v2.6-flash:free — प्राथमिक।
2. deepseek-v4.1-flash:free — MiMo की model-specific quota/capacity, overload, unavailable model, timeout या अधूरे JSON response पर उसी image/prompt का fallback।

Daily Energy, Upload to ERP और Supply Position साझा cloudVision reader इस्तेमाल करते हैं; इसलिए यह model fallback तीनों में उपलब्ध है। अलग DeepSeek key या नया provider चुनना जरूरी नहीं। UI में TokenHarbor/MiMo वाला विकल्प ही चुनें। सफल result में वास्तविक model का नाम रहता है। यह v1.3.73 के single-model TokenHarbor विवरण को आगे बढ़ाता है।

कुल request deadline अधिकतम65सेकंड है; MiMo को अधिकतम30सेकंड देते हुए DeepSeek के लिए समय बचता है। असफल model कम-से-कम30सेकंड, या provider के बताये Retry-After तक, cooldown में रहता है; तब अगला pending page उसे दोबारा नहीं भेजता। अवधि बीतने पर फिर कोशिश हो सकती है। पहले पूरे पढ़े page दोबारा नहीं भेजते। Prompts/photo crops और station reading rules नहीं बदले, नए history tokens नहीं जोड़े।

स्पष्ट shared account/IP quota+reset या invalid/unauthorized key दोनों models को प्रभावित करते हैं; ऐसी स्थिति में उसी key से दूसरा model नहीं मारते, बाहर का मौजूदा Groq/Gemini/OpenRouter provider fallback काम सँभालता है। Paid model ID allowlist के बाहर है; अपने-आप paid endpoint/model इस्तेमाल नहीं होता। अस्पष्ट अंक का गलत होना सिर्फ model बदलने से निश्चित रूप से हल होने का दावा नहीं है; review और station validation बने हैं।

### वास्तविक APK परीक्षण

- Vivo V2219, package com.kauriram.energy; installed v${version}/code81।
- फोटो IMG_20260919_154914.jpg, date19सितम्बर2026, केवल14:00 ERP row; auto-selection लगभग${scan.alignmentMs}ms, selection के लिए cloud request0।
- Test ने केवल पहली MiMo request पर नियंत्रित503 busy दिया। **वास्तविक MiMo quota खत्म होना इस test का कारण नहीं था।** उसके बाद फोन के native network से DeepSeek की असली image request हुई और HTTP200 मिला।
- OCR ${scan.scanMs}ms में पूरा; ${scan.counts.filled}/${scan.counts.total} fields भरे। इनमें18 photo-extracted values और2 मौजूदा station-rule temperature estimates हैं। Field count को स्वतंत्र handwritten digit-accuracy प्रमाण न मानें।
- स्रोत और पूरी details: ${dir}/deepseek-fallback/report.json; nested erp-scan/report.json और grid/request-preview/result images।
- कोई SAP Push, register Apply या Save नहीं; business record hashes समान और पिछला saved scan restored।

### बदली फाइलें और सत्यापन

| फाइल | परिवर्तन |
|---|---|
| src/lib/tokenHarborOcr.js | Free-only model allowlist, injected reader factory, same-photo fallback, reserved deadline, model cooldown और shared-account guard |
| scripts/test_tokenharbor_ocr.mjs | MiMo503/429/timeout → DeepSeek, same image, cooldown expiry, paid ID rejection, auth/account stop, cancel और बचा deadline |
| scripts/mobile_tokenharbor_fallback_verify.mjs | फोन के actual APK में controlled MiMo busy + real DeepSeek photo scan; no business mutation checks |
| scripts/verify_source_zip.mjs | Phone fallback test delivery archive में अनिवार्य |
| scripts/finalize_v74_docs.mjs | Evidence/hash assertions के बाद यह detailed release record और plan/report update |
| package.json/package-lock.json, src/lib/ocr.js, android/app/build.gradle | v${version}/code81 |

TokenHarbor model tests, cross-provider fallback और omission/grid recovery tests पास। Provider test में completed pages, known-reset cooldown, cancellation और same-page backup भी पास। Source audit127files/373relative imports,0issues। v1.3.73 के17 suites और तीन Supply dates के actual phone proofs पिछले खंड में हैं।

### Build, चैनल और delivery

APK ${apk.bytes}bytes; ${apk.assetsCompared} web assets build से hash-identical। SHA256: ${apk.sha256}। [प्रकाशित v${version} APK](${published.apkUrl})। Public APK download और update manifest का hash जाँचा गया। App update channel पर v${version} उपलब्ध है।

Android सहित source: releases/Kauriram-Codebase-v${version}.zip; Desktop C:/Users/Sandeep/Desktop/Kauriram-v${version}। Final exact ZIP size/hash और10OCRenv checks source-package-audit.json, Desktop copied hashes desktop-delivery.json, phone setting restoration phone-cleanup.json में हैं; receipts ${dir} में हैं। Service-role JWT source/APK में नहीं जोड़ा; वह केवल publication process में इस्तेमाल हुआ।

संदर्भ: [DeepSeek Free model/image input](https://tokenharbor.ai/models/deepseek-v4.1-flash:free), [MiMo Free model](https://tokenharbor.ai/models/mimo-v2.6-flash:free), [TokenHarbor limits](https://tokenharbor.ai/docs/api/rate-limits)। Free availability/account limits provider के अनुसार हैं; fallback shared quota को unlimited नहीं बनाता।
`;
for(const file of ['MOBILE_OCR_WEBGUI_CHANGE_REPORT_2026-10-13.md','MOBILE_OCR_IMPLEMENTATION_PLAN_2026-10-13.md','CLOUD_GRID_OCR_IMPLEMENTATION_2026-10-14.md']){
 let body=await readFile(file,'utf8');const at=body.indexOf(marker);if(at>=0)body=body.slice(0,at);
 await writeFile(file,body.trimEnd()+'\n\n'+section);
}
await writeFile(`RELEASE_${version}.md`,`# Kauriram Daily Energy v${version}\n\n${section}`);
console.log({version,reports:4,realPhoneDeepSeek:true,publishedHashVerified:true});
