// Re-evaluate saved PHONE OCR, preserving every raw sample and photo crop.
// This performs no network request and never imports or uploads business data.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {erpGridManifest,assembleCloudReadings} from '../src/lib/cloudGridOcr.js';
const out='verification/mobile-keys-1.3.57',batches=['1-2-3-4','5-6-7-8','9-10-11-12','17-18-19-20','21-22-23-24'];
await mkdir(`${out}/all-phases-first-pass`,{recursive:true});
const readings=[],samples={},sources=[];
for(const batch of batches){
 const name=`remaining-openrouter-${batch}-phone.json`,text=await readFile(`${out}/${name}`,'utf8'),r=JSON.parse(text).result;
 await writeFile(`${out}/all-phases-first-pass/${name}`,text);
 const jobs=erpGridManifest(r.hours).map(j=>({...j,box:{toDataURL:()=>r.readings.find(c=>c.hour===j.hour&&c.key===j.key)?.evidence.find(e=>e.col===j.col)?.photo||''}}));
 readings.push(...assembleCloudReadings(jobs,r.samples));Object.assign(samples,r.samples);sources.push({name,hours:r.hours,models:r.models,completedPages:r.completedPages,totalMs:r.totalMs});
}
const review={date:'2026-10-12',hours:[...new Set(readings.map(r=>r.hour))].sort((a,b)=>a-b),readings,samples,sources,uploaded:false,reviewed:false};
await writeFile(`${out}/remaining-day-source-review.json`,JSON.stringify(review,null,2));
const keys=[...new Set(readings.map(r=>r.key))];console.log(['hour',...keys].join('\t'));
for(const hour of review.hours)console.log([hour,...keys.map(key=>{const c=readings.find(c=>c.hour===hour&&c.key===key);return c.value||`?${c.suggested}`})].join('\t'));
console.log('filled',readings.filter(c=>c.value!=='').length,'/',readings.length);
console.log('Review:',readings.filter(c=>c.value==='').map(c=>({hour:c.hour,key:c.key,status:c.status,raw:c.evidence.map(e=>`${e.col}:${e.text}`).join('|')})));
