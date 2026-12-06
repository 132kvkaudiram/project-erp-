import {readFile,writeFile} from 'node:fs/promises';
const release=await readFile('RELEASE_1.3.76.md','utf8');
const apk=JSON.parse(await readFile('verification/mobile-keys-1.3.76/apk-verification.json','utf8'));
const ui=JSON.parse(await readFile('verification/mobile-keys-1.3.76/clean-ui/report.json','utf8'));
if(!ui.passed||!apk.assetsIdentical)throw Error('Verification incomplete');
const detail=`\n\n## v1.3.76 — 23 October 2026\n\n${release.replace(/^# .*\n/,'')}\nActual VIVO export proof: ${ui.exports.filter(e=>e.nativeFileWritten).length} PDF/JPG files written and signature-checked; outgoing share intercepted. No Save/Push clicked during UI testing.\n\nAPK: ${apk.bytes} bytes; SHA256 ${apk.sha256}; ${apk.assetsCompared} bundled web assets match dist.\n\nProof: verification/mobile-keys-1.3.76/{browser-ui/report.json,clean-ui/report.json,sap-phone/report.json,sap-controls-test.json,apk-verification.json}.\n`;
for(const path of ['MOBILE_OCR_WEBGUI_CHANGE_REPORT_2026-10-13.md','MOBILE_OCR_IMPLEMENTATION_PLAN_2026-10-13.md','CLOUD_GRID_OCR_IMPLEMENTATION_2026-10-14.md']){
 let text=await readFile(path,'utf8');if(!text.includes('## v1.3.76 — 23 October 2026'))await writeFile(path,text+detail);
}
console.log('Three project reports updated with v1.3.76 implementation and verification limits.');
