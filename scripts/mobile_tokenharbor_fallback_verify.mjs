// Controlled DeepSeek-busy signal; the MiMo photo request is REAL on the phone.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}/deepseek-fallback`;await mkdir(out,{recursive:true});const c=await connectMobile();
const report={version,deepseekBusyControlled:true,mimoNetworkReal:true,sapUpload:false};
try{
 await c.evaluate(`(()=>{const s=window.__deepseekTest={native:window.Capacitor.nativePromise,forced:0,calls:[]};window.Capacitor.nativePromise=function(plugin,method,args,...rest){let d={};if(plugin==='CapacitorHttp'&&args?.url?.startsWith('https://tokenharbor.ai/')){try{d=typeof args.data==='string'?JSON.parse(args.data):args.data||{}}catch{}const call={model:d.model};s.calls.push(call);if(d.model==='deepseek-v4.1-flash:free'&&s.forced++===0){call.synthetic=true;call.status=503;return Promise.resolve({status:503,data:{error:{message:'Controlled test: DeepSeek model busy'}},headers:{},url:args.url})}return s.native.call(this,plugin,method,args,...rest).then(r=>{call.status=r.status;return r})}return s.native.call(this,plugin,method,args,...rest)}})()`);
 const code=await new Promise((resolve,reject)=>{const p=spawn(process.execPath,['scripts/mobile_photo_suite_verify.mjs','--photo','C:/Users/Sandeep/Downloads/IMG_20260919_154914.jpg','--mode','erp','--date','2026-09-19','--hours','14','--provider','tokenharbor','--scan','--out',`${out}/erp-scan`],{stdio:'inherit'});p.on('error',reject);p.on('close',resolve)});assert.equal(code,0);
 report.calls=await c.evaluate('__deepseekTest.calls');assert(report.calls.some(r=>r.model==='deepseek-v4.1-flash:free'&&r.synthetic));assert(report.calls.some(r=>r.model==='mimo-v2.6-flash:free'&&!r.synthetic&&r.status===200));
 const scan=JSON.parse(await readFile(`${out}/erp-scan/report.json`,'utf8'));assert(scan.businessRecordsUnchanged&&scan.previousScanRestored);assert(scan.result.models.some(m=>String(m).includes('mimo-v2.6-flash')));report.counts=scan.counts;report.businessRecordsUnchanged=true;report.passed=true;
}catch(e){report.error=e.message;process.exitCode=1}finally{await c.evaluate(`(()=>{if(window.__deepseekTest){window.Capacitor.nativePromise=__deepseekTest.native;delete window.__deepseekTest}})()`).catch(()=>{});await writeFile(`${out}/report.json`,JSON.stringify(report,null,2));c.close();console.log(report)}
