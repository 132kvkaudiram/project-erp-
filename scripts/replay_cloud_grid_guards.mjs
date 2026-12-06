// Re-evaluate captured real phone transcriptions with final conservative guards.
// This is not a fresh model call and does not measure ground-truth accuracy.
import {readFile,writeFile} from 'node:fs/promises';
import {erpGridManifest,assembleCloudReadings} from '../src/lib/cloudGridOcr.js';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;
const results=[];
for(const provider of ['gemini','openrouter']){
 const input=`${out}/candidate-a/cloud-grid-${provider}-phone.json`;
 const record=JSON.parse(await readFile(input,'utf8')),r=record.result;
 const photos=Object.fromEntries(r.readings.flatMap(c=>c.evidence.map(e=>[e.id,e.photo])));
 const jobs=erpGridManifest(r.hours).map(j=>({...j,box:{toDataURL:()=>photos[j.id]||''}}));
 const readings=assembleCloudReadings(jobs,r.samples).map(({evidence,...c})=>({...c,raw:evidence.map(e=>e.text)}));
 results.push({provider,input,freshApiCall:false,filled:readings.filter(c=>c.value!=='').length,total:readings.length,readings});
}
await writeFile(`${out}/cloud-grid-guard-replay.json`,JSON.stringify(results,null,2));
console.log(results.map(({readings,...r})=>({...r,review:readings.filter(c=>c.value==='').map(c=>({key:c.key,status:c.status,raw:c.raw})),v132:readings.find(c=>c.key==='V132').value})));
