// Run after a live photo test, while its calibrated grid remains on screen.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms)),report={};
try{
 report.before=await c.evaluate(`({grid:!!document.querySelector('[data-daily-inline-grid]'),busy:!!document.querySelector('[data-offline-ocr="daily"] [aria-label="OCR विकल्प"]')?.disabled})`);
 assert(report.before.grid&&!report.before.busy,'Requires an idle, real Daily calibration');
 await c.evaluate(`[...document.querySelector('[data-offline-ocr="daily"]').querySelectorAll('button')].find(b=>b.innerText.includes('पिछली scan खोलें')).click()`);await pause(700);
 report.after=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="daily"]'),retry=[...p.querySelectorAll('button')].find(b=>b.innerText.includes('केवल संदिग्ध बॉक्स'));return {grid:!!p.querySelector('[data-daily-inline-grid]'),restoredRows:p.querySelectorAll('tbody input').length,retryAvailable:!!retry&&!retry.disabled,thumbnailOverlayLabels:[...p.querySelectorAll('[data-zoom-thumbnail]')].filter(b=>b.innerText.trim()).length}})()`);
 assert(!report.after.grid&&report.after.restoredRows>0&&!report.after.retryAvailable);assert.equal(report.after.thumbnailOverlayLabels,0);
 report.passed=true;
}catch(e){report.error=e.message;process.exitCode=1}finally{c.close();await writeFile('verification/mobile-keys-1.3.72/restored-source-guard.json',JSON.stringify(report,null,2));console.log(report)}
