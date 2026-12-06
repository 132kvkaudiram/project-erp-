// Conditional experiment only. No app calibration, OCR readings or SAP writes.
// Image processing AND the bounded Gemini request run inside the actual APK.
import {build} from 'esbuild';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version;
const retry=process.argv.includes('--retry-primary');
const runTag=process.argv.find(a=>a.startsWith('--run-tag='))?.slice('--run-tag='.length)||'';
if(runTag&&!/^[a-z0-9-]{1,40}$/.test(runTag))throw Error('Invalid evaluation run tag');
const out=`verification/mobile-keys-${version}/gemini-selection${runTag?'-'+runTag:retry?'-retry':''}`;await mkdir(out,{recursive:true});
const photo=process.argv.slice(2).find(a=>!a.startsWith('--'))||'C:/Users/Sandeep/Downloads/IMG20261014161816.jpg';
const reusedPath=process.argv.find(a=>a.startsWith('--reuse-report='))?.slice('--reuse-report='.length);
const reused=reusedPath?JSON.parse(await readFile(reusedPath,'utf8')):null;
if(reused&&(!runTag||reused.photo!==photo||reused.version!==version||!reused.proposal))throw Error('Reuse requires a separate run tag and matching image/version proposal');
const env=await readFile('.env','utf8');
const keys=(retry?['GEMINI_PRIMARY_KEY']:['GEMINI_PRIMARY_KEY','GEMINI_SECONDARY_KEY']).map(name=>({slot:name,key:env.match(new RegExp('^'+name+'=(.*)$','m'))?.[1]?.trim()})).filter(k=>k.key);
if(!keys.length)throw Error('No configured Gemini keys');
const prompt='Locate only the reading-table body: TIME at left, capacitor B at right, 01:00 first row and 24:00 last row, including half-hour rows. Exclude headings and remarks. JSON only; coordinates 0..1000 relative to this image: {"quad":[TL,TR,BR,BL],"anchors":[{"time":"01:00","xy":[x,y]},{"time":"07:00","xy":[x,y]},{"time":"14:00","xy":[x,y]},{"time":"24:00","xy":[x,y]}]}. Each corner is [x,y]. Anchors are centres of visibly readable TIME labels. Use null when uncertain. Do not read measurements or invent borders.';
const bundle=await build({stdin:{contents:`
import {makeCanvas,toGray,binarise} from './src/lib/erpStripScan.js';
import {detectErpTableQuad} from './src/lib/erpTableDetection.js';
import {rectifyGridCanvas,validGridQuad} from './src/lib/erpGridAlignment.js';
import {calibrateOfflineGrid} from './src/lib/offlineGrid.js';
import {detectGridMesh,rectifyMeshCanvas,validGridMesh,validCurvedGridMesh} from './src/lib/erpGridMesh.js';
import {assessGridReview} from './src/lib/erpGridReview.js';
globalThis.__geminiGridExperiment={};
globalThis.__geminiGridPrepare=async uri=>{
 const original=await makeCanvas(uri,4096);let el=original.el;
 if(original.h>original.w){el=document.createElement('canvas');el.width=original.h;el.height=original.w;const ctx=el.getContext('2d');ctx.translate(0,el.height);ctx.rotate(-Math.PI/2);ctx.drawImage(original.el,0,0)}
 const small=document.createElement('canvas'),s=Math.min(1,1600/el.width);small.width=Math.round(el.width*s);small.height=Math.round(el.height*s);const ctx=small.getContext('2d',{willReadFrequently:true});ctx.drawImage(el,0,0,small.width,small.height);
 const detection=detectErpTableQuad(binarise(toGray(ctx.getImageData(0,0,small.width,small.height).data,small.width,small.height),small.width,small.height),small.width,small.height);
 Object.assign(__geminiGridExperiment,{el,small,detection});
 return {source:[el.width,el.height],requestImage:[small.width,small.height],detection};
};
globalThis.__geminiGridBuild=async (quad,fractions=null)=>{
 const start=Date.now(),{el}=__geminiGridExperiment;
 if(!validGridQuad(quad,el.width,el.height))return {ok:false,reason:'Invalid bounded ordered quadrilateral'};
 const flat=await rectifyGridCanvas(el,quad),cal=await calibrateOfflineGrid(flat.toDataURL('image/png'));
 if(fractions)cal.ys=fractions.map((f,i)=>i===28?cal.h:i===0?0:f*cal.h);
 const mesh=await detectGridMesh(cal),corrected=await rectifyMeshCanvas(cal.canvas.el,mesh,{originalSource:el,sourceQuad:quad});
 const aligned={...cal,alignment:{mesh,weakLines:mesh.weakLines,uncertainSegments:mesh.uncertainSegments}};
 const review=assessGridReview(aligned,{rowIndices:[6,7,8,9,10,11,12,13]});
 const overlay=document.createElement('canvas');overlay.width=cal.w;overlay.height=cal.h;const ctx=overlay.getContext('2d');ctx.drawImage(cal.canvas.el,0,0);
 for(const line of [...mesh.columns,...mesh.rows]){ctx.beginPath();line.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.strokeStyle=line.weak?'#ff9700':'#00aa00';ctx.lineWidth=1;ctx.stroke()}
 return {ok:true,ms:Date.now()-start,quad,size:[cal.w,cal.h],xs:cal.xs,ys:cal.ys,validMesh:validGridMesh(mesh),validCurves:validCurvedGridMesh(mesh),weakLines:mesh.weakLines,uncertainSegments:mesh.uncertainSegments,confidence:[...mesh.columns,...mesh.rows].map(l=>l.confidence),coverage:[...mesh.columns,...mesh.rows].map(l=>l.coverage),review,flat:corrected.toDataURL('image/png'),overlay:overlay.toDataURL('image/jpeg',.95)};
};`,resolveDir:process.cwd()},bundle:true,format:'iife',platform:'browser',write:false,define:{'import.meta.env':'{}'},logLevel:'silent'});
const c=await connectMobile();
const scrub=v=>{let s=JSON.stringify(v,null,2);for(const k of keys)s=s.split(k.key).join('[REDACTED]');return s.replace(/AQ\.[A-Za-z0-9_-]+|sk-[A-Za-z0-9_-]+/g,'[REDACTED]')};
const saveImages=async(name,r)=>{for(const field of ['flat','overlay'])if(r[field]){await writeFile(`${out}/${name}-${field}.${field==='flat'?'png':'jpg'}`,Buffer.from(r[field].split(',')[1],'base64'));delete r[field]}return r};
const report={at:new Date().toISOString(),version,photo,model:'gemini-3.8-flash',route:'actual APK CapacitorHttp',prompt,requests:[],appChanged:false,calibrationChanged:false,sapUpload:false};
try{
 const before=await c.evaluate(`Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('erp_uploaded_')||k==='erp_last_scan_snap').sort().map(k=>[k,localStorage.getItem(k)]))`);
 report.app=await c.evaluate(`window.Capacitor.nativePromise('App','getInfo',{})`);
 await c.evaluate(bundle.outputFiles[0].text);
 const data=await readFile(photo);report.preparation=await c.evaluate(`__geminiGridPrepare('data:image/jpeg;base64,${data.toString('base64')}')`,30000);
 const d=report.preparation.detection,[w,h]=report.preparation.source,[sw,sh]=report.preparation.requestImage;
 if(d.ok){const q=d.quad.map(p=>({x:p.x*w/sw,y:p.y*h/sh}));report.baseline=await saveImages('auto',await c.evaluate(`__geminiGridBuild(${JSON.stringify(q)},${JSON.stringify(d.rowFractions)})`,45000));}
 console.log({stage:'baseline',detected:d.ok,weak:report.baseline?.weakLines.length,selectedIssues:report.baseline?.review.issues.length});
 if(reused){report.proposal=reused.proposal;report.reusedFrom=reusedPath;console.log({stage:'reuse',providerRequests:0});}
 for(const {slot,key} of reused?[]:keys){
  // At most primary + secondary; no automatic model/provider substitution.
  const r=await c.evaluate(`(async()=>{const start=Date.now();try{const response=await window.Capacitor.nativePromise('CapacitorHttp','request',{url:'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':${JSON.stringify(key)}},data:{contents:[{parts:[{text:${JSON.stringify(prompt)}},{inline_data:{mime_type:'image/jpeg',data:__geminiGridExperiment.small.toDataURL('image/jpeg',.94).split(',')[1]}}]}],generationConfig:{temperature:0,maxOutputTokens:1536,responseMimeType:'application/json',thinkingConfig:{thinkingLevel:'low'}}},connectTimeout:8000,readTimeout:40000,responseType:'text'});return {status:response.status,ms:Date.now()-start,data:typeof response.data==='string'?JSON.parse(response.data):response.data}}catch(e){return {ms:Date.now()-start,error:e.message}}})()`,50000);
  report.requests.push({slot,...r});console.log({stage:'Gemini',slot,status:r.status,ms:r.ms,error:r.data?.error?.message||r.error,usage:r.data?.usageMetadata});
  if(r.status===200){const answer=r.data.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text||'').join('');try{report.proposal=JSON.parse(answer.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g,''))}catch{report.proposalParseError='No valid JSON geometry'}break;}
  if(![429,503].includes(r.status))break;
 }
 const q=report.proposal?.quad;
 if(Array.isArray(q)&&q.length===4&&q.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1000))){
  const scaled=q.map(([x,y])=>({x:x*w/1000,y:y*h/1000}));
  try{report.candidate=await saveImages('gemini',await c.evaluate(`__geminiGridBuild(${JSON.stringify(scaled)})`,45000))}catch(e){report.candidate={ok:false,reason:e.message}}
  if(d.ok)try{report.candidateSameRowPrior=await saveImages('gemini-same-rows',await c.evaluate(`__geminiGridBuild(${JSON.stringify(scaled)},${JSON.stringify(d.rowFractions)})`,45000))}catch(e){report.candidateSameRowPrior={ok:false,reason:e.message}}
 }
 const after=await c.evaluate(`Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('erp_uploaded_')||k==='erp_last_scan_snap').sort().map(k=>[k,localStorage.getItem(k)]))`);
 report.changedTrackedKeys=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>before[k]!==after[k]);
 report.businessRecordsUnchanged=report.changedTrackedKeys.length===0;
 report.decision=report.candidate?.ok||report.candidateSameRowPrior?.ok?'Candidate requires original-image anchor/cell review; not adopted.':'No usable Gemini candidate; keep local automatic selection.';
 await writeFile(`${out}/comparison.json`,scrub(report));console.log({stage:'finished',decision:report.decision,businessRecordsUnchanged:report.businessRecordsUnchanged,candidate:report.candidate&&{ok:report.candidate.ok,reason:report.candidate.reason,weak:report.candidate.weakLines?.length,issues:report.candidate.review?.issues.length}});
}finally{await c.evaluate(`delete globalThis.__geminiGridExperiment;delete globalThis.__geminiGridPrepare;delete globalThis.__geminiGridBuild`).catch(()=>{});c.close();}
