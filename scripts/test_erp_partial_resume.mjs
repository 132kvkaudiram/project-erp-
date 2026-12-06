import assert from 'node:assert/strict';
import {readCloudErpGrid,erpGridManifest} from '../src/lib/cloudGridOcr.js';
// Real partial-result/recheck path, with no network calls.
// v83+ dual-view pipeline के pixel-APIs (getImageData/assertPhotoPixels) mock में ज़रूरी।
const pixelData=(w=1,h=1)=>{const d=new Uint8ClampedArray(w*h*4);for(let p=0;p<d.length;p+=4){d[p]=208;d[p+1]=224;d[p+2]=238;d[p+3]=255}return d};
const photo={};let crops=0,thumbnailEncodes=0;
globalThis.document={createElement:()=>({width:200,height:100,toDataURL:(_type,quality)=>{
 if(quality===.9)thumbnailEncodes++;
 return 'data:image/jpeg;base64,dGlsZQ==';
},getContext:()=>({fillRect(){},drawImage(source){if(source===photo)crops++},fillText(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},measureText:s=>({width:s.length*6}),getImageData:(x,y,w=1,h=1)=>({data:pixelData(w,h),width:w,height:h}),createImageData:(w=1,h=1)=>({data:pixelData(w,h),width:w,height:h}),putImageData(){},setTransform(){},save(){},restore(){},clearRect(){},arc(){},fill(){},clip(){},quadraticCurveTo(){},closePath(){},ellipse(){}})})};
const cal={w:640,h:280,xs:Array.from({length:65},(_,i)=>i*10),ys:Array.from({length:29},(_,i)=>i*10),manualGrid:true,canvas:{el:photo}};
const hours=[7,8,9,10,11,12,13,14],options={provider:'groq',phaseMode:'reference',preferredPhase:'B',temperatureAnchor:'oil',original:true};
const requested=[];
const answer=o=>{
 const map=[...o.prompt.matchAll(/(h\d+_c\d+)=([A-Z0-9_]+)/g)];requested.push(map.map(m=>m[1]));
 const value=key=>key==='V132'?'135':key.startsWith('V33')?'33':key==='OIL_TF1'?'50':key==='OIL_TF2'?'52':key==='CUR_TF1'?'60':key==='CUR_TF2'?'30':key==='LOAD_TF1'?'12.0':key==='LOAD_TF2'?'6.0':key==='MVA_TF1'?'14.8':key==='MVA_TF2'?'7.4':key==='CUR_GOEL'?'20':key==='DCV'?'60':'40';
 return o.extract({cells:map.map(m=>[m[1],value(m[2]),.99])});
};
let calls=0,firstRequestCrops;
const checkpoints=[];
const partial=await readCloudErpGrid(cal,hours,{...options,onCheckpoint:record=>checkpoints.push(record),request:async(_i,o)=>{
 if(++calls===2)throw Object.assign(Error('Simulated terminal connection loss'),{terminal:true});
 firstRequestCrops=crops;
 return answer(o);
}});
assert.equal(firstRequestCrops,requested[0].length,'Only the first page must need sampling before the provider receives it');
assert.equal(thumbnailEncodes,erpGridManifest(hours).length,'Each review box is JPEG encoded only once across checkpoints and final result');
assert.equal(checkpoints.length,2);
for(const result of [...checkpoints,partial])assert(result.readings.flatMap(r=>r.evidence).every(e=>e.photo==='data:image/jpeg;base64,dGlsZQ=='),'Even an interrupted scan retains its review thumbnails');
assert(partial.partial);assert.equal(partial.completedPages,1);assert(partial.readings.some(r=>r.value!==''));assert(partial.readings.some(r=>r.value===''));
const good=partial.readings.filter(r=>r.value!==''),originalSamples=Object.keys(partial.samples);
requested.length=0;
const resumed=await readCloudErpGrid(cal,hours,{...options,previous:partial,request:async(_i,o)=>{assert(o.bypassCache);return answer(o)}});
assert(!resumed.partial);assert.deepEqual(resumed.hours,hours);
for(const previous of good)assert.deepEqual(resumed.readings.find(r=>r.hour===previous.hour&&r.key===previous.key),previous);
const ids=requested.flat();assert(ids.length>0);assert(ids.every(id=>!originalSamples.includes(id)),'Already-read source boxes must not be requested again');
assert(resumed.readings.filter(r=>r.value!=='').length>good.length);
console.log(`PASS interrupted eight-hour scan:1 page kept;${good.length} values preserved;${ids.length} remaining boxes requested;no completed box reread.`);
