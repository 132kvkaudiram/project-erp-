// Bounded comparison through the phone APK; no business records changed.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}/vision-comparison`;await mkdir(out,{recursive:true});
const env=await readFile('.env','utf8'),key=env.match(/^OPENROUTER_API_KEY=(.*)$/m)?.[1]?.trim();assert(key);
const catalog=JSON.parse(await readFile(`verification/mobile-keys-${version}/openrouter-model-catalog.json`,'utf8'));
const requestedModel=process.argv.find(a=>a.startsWith('--model='))?.slice(8);
const models=requestedModel?[requestedModel]:['dots-studio/dots-3-note-preview:free','nvidia/nemotron-3.5-super-vl:free','google/gemma-4-31b-it:free'];
for(const id of models){const m=catalog.find(m=>m.id===id);assert(m&&m.architecture.input_modalities.includes('image')&&Number(m.pricing.prompt)===0&&Number(m.pricing.completion)===0);}
// Visually checked against the saved original-source preview, not sent to AI.
const expected={h7_c14:'72',h8_c14:'76',h9_c14:'57',h10_c5:'84',h11_c5:'80',h12_c5:'73',h7_c5:'108',h9_c5:'86',h7_c8:'137',h9_c8:'138',h9_c17:'11.8',h11_c17:'10.8'};
const bundle=await build({stdin:{contents:`import {makeCloudGridJobs,prepareCloudBox} from './src/lib/cloudGridOcr.js';
globalThis.__makeVisionCompare=ids=>{const p=document.querySelector('[data-offline-ocr="erp"]');let f=p[Object.keys(p).find(k=>k.startsWith('__reactFiber'))];while(f&&typeof f.type!=='function')f=f.return;let cal;for(let h=f.memoizedState;h;h=h.next){if(h.memoizedState?.xs?.length===65){cal=h.memoizedState;break}}if(!cal)throw Error('Confirmed ERP calibration is required');const all=makeCloudGridJobs(cal,[7,8,9,10,11,12,13,14]),jobs=ids.map(id=>all.find(j=>j.id===id));const canvas=document.createElement('canvas');canvas.width=900;canvas.height=182*Math.ceil(jobs.length/3);const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);jobs.forEach((j,i)=>{const x=i%3*300,y=Math.floor(i/3)*182;ctx.strokeStyle='#bbb';ctx.strokeRect(x+.5,y+.5,299,181);ctx.fillStyle='#111';ctx.font='bold 18px monospace';ctx.fillText(j.id,x+8,y+23);ctx.drawImage(prepareCloudBox(j.box,{contrast:20}),x+30,y+30)});return canvas.toDataURL('image/jpeg',.97)};`,resolveDir:process.cwd()},bundle:true,format:'iife',platform:'browser',write:false,define:{'import.meta.env':'{}'},logLevel:'silent'});
const c=await connectMobile();let report={at:new Date().toISOString(),version,route:'APK CapacitorHttp',expected,requests:[],businessDataChanged:false};
if(requestedModel)try{report=JSON.parse(await readFile(`${out}/results.json`,'utf8'))}catch{}
const scrub=s=>String(s||'').replaceAll(key,'[REDACTED]').replace(/sk-[a-zA-Z0-9_-]+/g,'[REDACTED]');
try{
 await c.evaluate(bundle.outputFiles[0].text);const image=await c.evaluate(`__makeVisionCompare(${JSON.stringify(Object.keys(expected))})`,30000);await writeFile(`${out}/test-boxes.jpg`,Buffer.from(image.split(',')[1],'base64'));
 const prompt=`Transcribe handwritten numbers in these labelled boxes. IDs are labels, not values. Examine the strokes of 7/2/9 and 8/3/0 carefully; preserve photographed decimal dots. No calculations or expected readings. JSON only {"cells":[["ID","literal number" or null]]}. One result per ID: ${Object.keys(expected).join(',')}.`;
 for(const model of models){
  const body={model,messages:[{role:'user',content:[{type:'text',text:prompt},{type:'image_url',image_url:{url:image}}]}],temperature:0,max_tokens:3072,reasoning:{effort:'low',exclude:true},provider:{max_price:{prompt:0,completion:0}}};
  const r=await c.evaluate(`(async()=>{const start=Date.now();try{const r=await window.Capacitor.nativePromise('CapacitorHttp','request',{url:'https://openrouter.ai/api/v1/chat/completions',method:'POST',headers:{'Content-Type':'application/json',Authorization:${JSON.stringify('Bearer '+key)},'X-Title':'Kauriram OCR vision comparison'},data:${JSON.stringify(body)},connectTimeout:8000,readTimeout:40000,responseType:'text'});return {status:r.status,ms:Date.now()-start,data:typeof r.data==='string'?JSON.parse(r.data):r.data}}catch(e){return {ms:Date.now()-start,error:e.message}}})()`,50000).catch(e=>({ms:50000,error:e.message}));
  const choice=r.data?.choices?.[0],content=choice?.message?.content;let cells=[];try{cells=JSON.parse(content.replace(/^\s*\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60\s*$/g,'')).cells||[]}catch{}
  const unique=cells.filter((c,i,a)=>a.filter(d=>d[0]===c[0]).length===1),got=Object.fromEntries(unique);
  const result={model,status:r.status,ms:r.ms,finish:choice?.finish_reason,returnedModel:r.data?.model,cells,exact:choice?.finish_reason==='stop'?Object.entries(expected).filter(([id,v])=>String(got[id])===v).length:null,total:Object.keys(expected).length,usage:r.data?.usage,error:scrub(r.error||r.data?.error?.message),raw:content};
  report.requests.push(result);await writeFile(`${out}/results.json`,JSON.stringify(report,null,2));console.log({...result,raw:undefined,cells:undefined,usage:undefined});
  if(r.status===429&&/free-models-per-day|free.*per.day|daily/i.test(result.error))break;
 }
}finally{await c.evaluate('delete globalThis.__makeVisionCompare').catch(()=>{});c.close()}
