import {build} from 'esbuild';import fs from 'node:fs/promises';import assert from 'node:assert/strict';import {connectMobile} from './mobile_cdp.mjs';
const out='verification/audit-fixes-1.3.90';
const c=await connectMobile(),report={device:'10BD4K01930007X',screens:[],serverTestWrites:0};
try{
report.app=await c.evaluate("window.Capacitor.nativePromise('App','getInfo',{})");assert.equal(report.app.version,'1.3.90');
await c.send('Runtime.enable');
for(const label of ['Daily Energy','Supply Position','Upload to ERP','Max/Min & Tripping','Monthly Energy','Settings']){
 await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.innerText==='☰');b?.click()})()`);
 await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.innerText.startsWith(${JSON.stringify(label)}));if(!b)throw Error('Missing navigation');b.click();})()`);
 await new Promise(r=>setTimeout(r,900));
 const details=await c.evaluate(`({text:document.body.innerText.slice(0,250),buttons:[...document.querySelectorAll('button')].map(x=>x.innerText).filter(Boolean),width:innerWidth,scrollWidth:document.documentElement.scrollWidth})`);
 assert(details.text.length>50);report.screens.push({label,...details});
 await fs.writeFile(`${out}/phone-${label.replaceAll(/[^a-zA-Z]/g,'-')}.png`,Buffer.from((await c.send('Page.captureScreenshot')).data,'base64'));
}
const bundle=await build({stdin:{contents:`
import {buildBrandedDailyDoc,buildBrandedMonthlyDoc} from './src/lib/pdf.js';import {DEFAULT_FEEDERS,DEFAULT_STATION,rowKey} from './src/config/feeders.js';import {getErpUploadState,recordErpSapReceipt} from './src/lib/erpUploadReceipts.js';import {buildErpText} from './src/lib/erpTemplate.js';
window.__v90Audit=async()=>{
 const mem=new Map(),store={getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v)};store.setItem('erp_uploaded_test','[7]');
 const falseReceipt=recordErpSapReceipt('test',[7],{ok:true},store),legacy=getErpUploadState('test',store);const sapReceipt=recordErpSapReceipt('test',[7],{ok:true,sapConfirmed:true,readingCount:56},store);
 const temp=buildErpText('2026-10-12',{7:{P24:'467',P25:'48',P26:'68',P27:'64'}},{hours:[7]});
 const rows=Object.fromEntries(DEFAULT_FEEDERS.flatMap(f=>f.lines.map(l=>[rowKey(f.id,l.dir),{prev:931.483,curr:932.193,mf:l.mf}])));
 const daily=await buildBrandedDailyDoc({rec:{date:'12-10-2026',rows,remarks:'परीक्षण — उनवल फीडर 17:40 से 17:45 तक UFR पर ट्रिप। कैपेसिटर बैंक 00:00 से 05:00 तक चला।'},feeders:DEFAULT_FEEDERS,station:DEFAULT_STATION});
 const monthly=await buildBrandedMonthlyDoc({openDate:'01-09-2026',closeDate:'01-10-2026',openRec:{date:'01-09-2026',rows},closeRec:{date:'01-10-2026',rows},feeders:DEFAULT_FEEDERS,station:DEFAULT_STATION});
 const data=daily.output('datauristring').split(',')[1];await window.Capacitor.nativePromise('Filesystem','writeFile',{path:'audit-v90-test/phone-hindi.pdf',directory:'CACHE',data,recursive:true});
 const stat=await window.Capacitor.nativePromise('Filesystem','stat',{path:'audit-v90-test/phone-hindi.pdf',directory:'CACHE'});
 return {falseReceipt,legacy,sapReceipt,temperatureFixes:temp.tempFixes,dailyPages:daily.getNumberOfPages(),monthlyPages:monthly.getNumberOfPages(),nativePdfBytes:stat.size,dailyPdf:data,monthlyPdf:monthly.output('datauristring').split(',')[1]};
};`,resolveDir:process.cwd(),loader:'jsx'},plugins:[{name:'unused-jpg-export',setup(b){b.onResolve({filter:/pdfToJpg\.js$/},()=>({path:'unused-jpg',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},()=>({contents:'export const exportDocAsJpg=()=>{throw Error("Not part of this PDF test")};'}));}}],bundle:true,write:false,format:'iife',platform:'browser',external:['node:crypto'],define:{'import.meta.env':'{}','process.env.NODE_ENV':'"production"'},logLevel:'silent'});
await c.evaluate(bundle.outputFiles[0].text);const result=await c.evaluate('__v90Audit()',90000);
for(const name of ['daily','monthly']){await fs.writeFile(`${out}/phone-${name}.pdf`,Buffer.from(result[name+'Pdf'],'base64'));delete result[name+'Pdf'];}
assert.equal(result.falseReceipt,false);assert.equal(result.sapReceipt,true);assert.deepEqual(result.legacy.legacy,[7]);assert.equal(result.dailyPages,1);assert.equal(result.monthlyPages,1);assert(result.nativePdfBytes>10000);assert.equal(result.temperatureFixes[0].key,'P24');report.checks=result;
report.runtimeExceptions=c.events.filter(x=>x.method==='Runtime.exceptionThrown').map(x=>x.params.exceptionDetails.text);
await c.evaluate("delete window.__v90Audit");await fs.writeFile(out+'/phone-verification.json',JSON.stringify(report,null,2));console.log(JSON.stringify({app:report.app,screens:report.screens.map(s=>s.label),checks:report.checks,runtimeExceptions:report.runtimeExceptions}));
}finally{c.close()}
