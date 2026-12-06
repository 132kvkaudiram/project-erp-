import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`,c=await connectMobile();
try{
 const report=await c.evaluate(`(async()=>{const info=await window.Capacitor.nativePromise('App','getInfo',{}),panel=document.querySelector('[data-ocr-coverage]');panel?.scrollIntoView({block:'center'});return {info,coverageText:panel?.innerText,overflow:document.documentElement.scrollWidth-innerWidth,busy:document.querySelector('[data-offline-ocr] select')?.disabled,results:Object.fromEntries(['daily','erp'].map(mode=>{const r=JSON.parse(localStorage.getItem('kauriram_'+mode+'_cloud_grid_last')||'null');return [mode,{coverage:r?.coverage,models:r?.models,cachedPages:r?.cachedPages,errors:r?.errors,readingDate:r?.readingDate}]}))}})()`);
 assert.equal(report.info.version,version);assert(!report.busy);assert.equal(report.overflow,0);assert(report.coverageText?.includes('144/144'));
 for(const mode of ['daily','erp']){assert.equal(report.results[mode].coverage.missingResponseBoxes,0);assert.equal(report.results[mode].coverage.unattemptedBoxes,0);assert.equal(report.results[mode].cachedPages,3);}
 const shot=await c.send('Page.captureScreenshot');await writeFile(`${out}/final-coverage-phone.png`,Buffer.from(shot.data,'base64'));
 await writeFile(`${out}/final-phone-verification.json`,JSON.stringify(report,null,2));console.log(report);
}finally{c.close()}
