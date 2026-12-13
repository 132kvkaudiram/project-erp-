import assert from 'node:assert/strict';
import {erpGridManifest,leadingDigitCandidates,suspectCurrentJobs,assembleCloudReadings,mergeCurrentRecheckSamples,resolveLeadingDigitRechecks,chooseDisputedTriplet,applyDisputedTripletAnswer,suggestCorroboratedPhaseReference,readCloudErpGrid} from '../src/lib/cloudGridOcr.js';
import {approveErpReadings} from '../src/lib/erpReadingApproval.js';

// Saved VIVO OCR from the 04-Dec-2026 photo, hours 20,21,22. The Y box of
// 10 MVA II at 22:00 actually contains 38 A; the first OCR returned 8 (.84).
const oldSamples={h20_c56:{raw:'59',confidence:.91},h21_c56:{raw:'61',confidence:.94},h22_c56:{raw:'8',confidence:.84}};
const jobs=erpGridManifest([20,21,22]).filter(j=>j.key==='CUR_TFII').map(j=>({...j,box:{toDataURL:()=>''}}));
const target=jobs.filter(j=>j.hour===22);
assert.deepEqual([...leadingDigitCandidates(jobs,oldSamples)],['h22_c56']);
assert.deepEqual(suspectCurrentJobs(jobs,oldSamples).map(j=>j.id).sort(),target.map(j=>j.id).sort());
const reading=(samples,hour=22)=>assembleCloudReadings(jobs,samples).find(r=>r.hour===hour&&r.key==='CUR_TFII');
assert.equal(reading(oldSamples).status,'current-leading-digit-review');
assert.equal(reading(oldSamples).value,'');
assert.equal(reading(oldSamples).suggested,'8');
assert.equal(leadingDigitCandidates(jobs,oldSamples,[{hour:22,key:'CUR_TFII',status:'edited',value:'8'}]).size,0);
const stable={h20_c56:{raw:'7',confidence:.98},h21_c56:{raw:'9',confidence:.97},h22_c56:{raw:'8',confidence:.95}};
assert.equal(suspectCurrentJobs(jobs,stable).length,0);
assert.equal(reading(stable).value,'8');

const cal={w:640,h:280,xs:Array.from({length:65},(_,i)=>i*10),ys:Array.from({length:29},(_,i)=>i*10),manualGrid:true};
const solo=target.find(j=>j.id==='h22_c56');
const risky={...cal,alignment:{mesh:{weakLines:[],uncertainSegments:[{axis:'xs',index:56,from:cal.ys[solo.row],to:cal.ys[solo.row+1]}]}}};
assert.equal(leadingDigitCandidates(target,{h22_c56:oldSamples.h22_c56},[],risky).size,1);
assert.equal(leadingDigitCandidates(target,{h22_c56:{raw:'8',confidence:.96}},[],risky).size,1);
assert.equal(leadingDigitCandidates(target,{h22_c56:oldSamples.h22_c56},[],cal).size,1,'A single-hour transformer value remains suspect even after geometry improves');
assert.equal(leadingDigitCandidates(jobs,{...stable,h22_c56:oldSamples.h22_c56},[],cal).size,0,'Two genuinely low nearby currents do not need a redundant recheck');
const goel=erpGridManifest([22]).filter(j=>j.key==='CUR_GOEL');
assert.equal(leadingDigitCandidates(goel,{h22_c32:{raw:'8',confidence:.84}},[],cal).size,0,'Goel may normally have low current');

function rechecked(r,y,b,confidence=.97){
 const samples=structuredClone(oldSamples);
 for(const [id,raw] of [['h22_c55',r],['h22_c56',y],['h22_c57',b]]){
  const old=samples[id]||{};
  const first={...old,currentRecheck:true,phasePending:true,...(id==='h22_c56'?{leadingDigitOriginal:old.raw}:{})};
  samples[id]=mergeCurrentRecheckSamples(first,{raw,confidence});
 }
 resolveLeadingDigitRechecks(jobs,samples);
 return samples;
}
const resolved=rechecked('37','38','38');
assert.equal(reading(resolved).value,'38');
assert.deepEqual(reading(resolved).phaseValues,{55:'37',56:'38',57:'38'});
assert.equal(resolved.h22_c56.previousRaw,'8');
assert.equal(resolved.h22_c56.latestRaw,'38');
assert.equal(resolved.h22_c56.leadingDigitCorrected,true);
for(const s of [rechecked('37','39','39'),rechecked('37','38','9'),rechecked('37','38',null),rechecked('37','38','38',.88)])assert.equal(reading(s).value,'');
const genuineDrop=rechecked('8','8','8');assert.equal(reading(genuineDrop).value,'8');

// Peak OCR from VIVO: the clipped first digit can be read as another digit,
// not disappear; both 78->38 and 54->59 have the same number of digits.
const highSamples={...oldSamples,h22_c56:{raw:'78',confidence:.90}};
assert.deepEqual([...leadingDigitCandidates(jobs,highSamples)],['h22_c56']);
assert.equal(reading(highSamples).value,'');
const mainMarginal=erpGridManifest([20]).filter(j=>j.key==='CUR_TFI').map(j=>({...j,box:{toDataURL:()=>''}}));
const marginalSamples={h20_c53:{raw:'54',confidence:.85}};
assert.deepEqual([...leadingDigitCandidates(mainMarginal,marginalSamples)],['h20_c53']);
assert.equal(leadingDigitCandidates(mainMarginal,{h20_c53:{raw:'54',confidence:.88}}).size,0);
assert.equal(leadingDigitCandidates(goel,{h22_c32:{raw:'12',confidence:.85}},[],cal).size,0);
const plateauJobs=erpGridManifest([18,19,20,21,22]).filter(j=>j.key==='CUR_GAJPUR').map(j=>({...j,box:{toDataURL:()=>''}}));
const plateauSamples=Object.fromEntries([46,44,40,25,25].map((v,i)=>[`h${18+i}_c47`,{raw:String(v),confidence:.90}]));
assert.deepEqual([...leadingDigitCandidates(plateauJobs,plateauSamples)],['h21_c47']);
assert.deepEqual(suspectCurrentJobs(plateauJobs,plateauSamples).map(j=>j.id).sort(),['h21_c46','h21_c47','h21_c48']);
const noPlateau={...plateauSamples,h22_c47:{raw:'26',confidence:.90}};
assert.equal(leadingDigitCandidates(plateauJobs,noPlateau).size,0);
function verifySubstitution(jobs,source,hour,key,cols,triplet,expected,confidence=.97){
 const samples=structuredClone(source);
 for(let i=0;i<3;i++){
  const id=`h${hour}_c${cols[i]}`,old=samples[id]||{};
  samples[id]=mergeCurrentRecheckSamples({...old,currentRecheck:true,phasePending:true,...(i===1?{leadingDigitOriginal:old.raw}:{})},{raw:triplet[i],confidence});
 }
 resolveLeadingDigitRechecks(jobs,samples);
 const r=assembleCloudReadings(jobs,samples).find(r=>r.hour===hour&&r.key===key);
 assert.equal(r.value,expected);
 if(expected&&triplet[1]!==source[`h${hour}_c${cols[1]}`].raw){
  const evidence=r.evidence.find(e=>e.col===cols[1]);
  assert.equal(evidence.previousRaw,source[`h${hour}_c${cols[1]}`].raw);
  assert.equal(evidence.latestRaw,triplet[1]);
  assert.equal(evidence.correctionKind,'digit-substitution');
 }
}
verifySubstitution(jobs,highSamples,22,'CUR_TFII',[55,56,57],['37','38','38'],'38');
verifySubstitution(mainMarginal,marginalSamples,20,'CUR_TFI',[52,53,54],['58','59','59'],'59');
verifySubstitution(plateauJobs,plateauSamples,21,'CUR_GAJPUR',[46,47,48],['34','35','35'],'35');
verifySubstitution(jobs,highSamples,22,'CUR_TFII',[55,56,57],['77','78','78'],'78');
verifySubstitution(plateauJobs,plateauSamples,21,'CUR_GAJPUR',[46,47,48],['25','25','26'],'25');
verifySubstitution(jobs,highSamples,22,'CUR_TFII',[55,56,57],['38','39','39'],''); // two different digits
verifySubstitution(jobs,highSamples,22,'CUR_TFII',[55,56,57],['37','38','40'],''); // phase spread
verifySubstitution(jobs,highSamples,22,'CUR_TFII',[55,56,57],['37','38','38'],'',.89);
verifySubstitution(jobs,highSamples,22,'CUR_TFII',[55,56,57],['37','38',null],'');
// Actual second mobile reader saw 37 / 78 / 78. An apparent majority
// cannot suppress the conflicting R clue. The final photo-context call can
// only accept independently observed, physically consistent literal digits.
function disputedFixture(initial='78'){
 const samples={...oldSamples,h22_c56:{raw:initial,confidence:.90}};
 for(const [id,raw,confidence] of [['h22_c55','37',.97],['h22_c56','78',.95],['h22_c57','78',.96]]){
  const old=samples[id]||{};
  samples[id]=mergeCurrentRecheckSamples({...old,currentRecheck:true,phasePending:true,...(id==='h22_c56'?{leadingDigitOriginal:old.raw}:{})},{raw,confidence,model:'first-triplet'});
 }
 return samples;
}
function finalTriplet(initial,values,accepted,confidence=.97){
 const samples=disputedFixture(initial);
 assert.equal(reading(samples).value,'','A repeated wrong majority cannot approve');
 const selected=chooseDisputedTriplet(jobs,samples);
 assert.deepEqual(selected.map(j=>j.id).sort(),target.map(j=>j.id).sort());
 const reply={cells:values.map((raw,i)=>({id:`h22_c${55+i}`,raw,confidence}))};
 const result=applyDisputedTripletAnswer(selected,samples,reply,'other-provider','photo-context-reader');
 assert.equal(result,accepted);
 const row=reading(samples);
 assert.equal(row.value,accepted?'38':'');
 assert.equal(chooseDisputedTriplet(jobs,samples).length,0,'Never retry the disputed group again automatically');
 if(accepted){
  const y=row.evidence.find(e=>e.col===56);
  assert.equal(y.previousRaw,initial);
  assert.equal(y.latestRaw,'38');
  assert.equal(y.phaseDisambiguationPreviousRaw,'78');
  assert.equal(y.phaseDisambiguationRaw,'38');
  assert.equal(y.phaseDisambiguationModel,'photo-context-reader');
  assert.equal(y.correctionKind,'digit-context-reread');
  assert.deepEqual(row.phaseValues,{55:'37',56:'38',57:'38'});
 }
}
finalTriplet('78',['37','38','38'],true);
finalTriplet('18',['37','38','38'],true);
finalTriplet('78',['37','78','78'],false);
finalTriplet('78',['38','38','38'],false); // no unchanged independent phase observation
finalTriplet('78',['37','38','38'],false,.89);
finalTriplet('78',['37','38',null],false);

// Normal scan entry point: one suspicious Y value must ask the same R/Y/B
// row once and save all source values before the operator can transfer.
const pixels=(w=1,h=1)=>new Uint8ClampedArray(w*h*4).fill(255);
const photo={};
globalThis.document={createElement:()=>({width:200,height:100,toDataURL:()=> 'data:image/jpeg;base64,dGlsZQ==',getContext:()=>({fillRect(){},drawImage(){},fillText(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},getImageData:(x,y,w=1,h=1)=>({data:pixels(w,h),width:w,height:h}),createImageData:(w=1,h=1)=>({data:pixels(w,h),width:w,height:h}),putImageData(){},clearRect(){}})})};
const attempts=[];
const result=await readCloudErpGrid({...cal,canvas:{el:photo}},[20,21,22],{provider:'groq',phaseMode:'reference',preferredPhase:'Y',temperatureAnchor:'oil',original:true,request:async(_image,o)=>{
 const cells=[...o.prompt.matchAll(/(h\d+_c\d+)=([A-Z0-9_]+)/g)],focused=o.prompt.includes('Original triplet strip');
 attempts.push({focused,ids:cells.map(m=>m[1])});
 const value=(id,key)=>key==='CUR_TFII'?(id==='h20_c56'?'59':id==='h21_c56'?'61':focused?(id==='h22_c55'?'37':'38'):'8'):key==='V132'?'135':key.startsWith('V33')?'33':key==='OIL_TF1'?'50':key==='OIL_TF2'?'52':key==='CUR_TF1'?'60':key==='CUR_TF2'?'30':key==='LOAD_TF1'?'12.0':key==='LOAD_TF2'?'6.0':key==='MVA_TF1'?'14.8':key==='MVA_TF2'?'7.4':key==='CUR_GOEL'?'8':'40';
 return o.extract({cells:cells.map(m=>[m[1],value(m[1],m[2]),!focused&&m[1]==='h22_c56'?.84:.98])});
}});
const reread=attempts.filter(a=>a.focused).flatMap(a=>a.ids);
assert.deepEqual(reread.sort(),target.map(j=>j.id).sort());
assert.equal(result.readings.find(r=>r.hour===22&&r.key==='CUR_TFII').value,'38');
assert.equal(result.currentRecheckBoxes,3);
for(const [initialProvider,finalProvider,secondProvider] of [['groq','gemini'],['gemini','groq'],['coarena','gemini','groq']]){
const calls=[];
const integratedFinal=await readCloudErpGrid({...cal,canvas:{el:photo}},[20,21,22],{provider:initialProvider,phaseMode:'reference',preferredPhase:'Y',temperatureAnchor:'oil',original:true,request:async(_image,o)=>{
 const cells=[...o.prompt.matchAll(/(h\d+_c\d+)=([A-Z0-9_]+)/g)],focused=o.prompt.includes('Original triplet strip'),alternate=o.prompt.includes('paired crops show the SAME three boxes'),disambiguate=o.prompt.includes('SHAPE CONTEXT ONLY:')||alternate;
 calls.push({focused,disambiguate,provider:o.provider,excluded:o.excludeProviders,ids:cells.map(m=>m[1])});
 const value=(id,key)=>key==='CUR_TFII'?(id==='h20_c56'?'59':id==='h21_c56'?'61':id==='h22_c55'?'37':disambiguate&&(!secondProvider||alternate)?'38':'78'):key==='V132'?'135':key.startsWith('V33')?'33':key==='OIL_TF1'?'50':key==='OIL_TF2'?'52':key==='CUR_TF1'?'60':key==='CUR_TF2'?'30':key==='LOAD_TF1'?'12.0':key==='LOAD_TF2'?'6.0':key==='MVA_TF1'?'14.8':key==='MVA_TF2'?'7.4':key==='CUR_GOEL'?'8':'40';
 return o.extract({cells:cells.map(m=>[m[1],value(m[1],m[2]),.98])});
}});
assert.equal(integratedFinal.disambiguationBoxes,secondProvider?6:3);
const finalRow=integratedFinal.readings.find(r=>r.hour===22&&r.key==='CUR_TFII');
assert.equal(finalRow.value,'38');assert.equal(finalRow.anchorCol,56);assert.deepEqual(finalRow.phaseValues,{55:'37',56:'38',57:'38'});
assert.deepEqual(calls.filter(a=>a.disambiguate).map(a=>a.ids.sort()),Array.from({length:secondProvider?2:1},()=>target.map(j=>j.id).sort()));
assert(calls.some(a=>a.focused&&!a.disambiguate));
assert(calls.filter(a=>!a.disambiguate).every(a=>a.provider===initialProvider),'Normal OCR and R/Y/B retry retain selected provider');
assert.deepEqual(calls.filter(a=>a.disambiguate).map(a=>a.provider),[finalProvider,...(secondProvider?[secondProvider]:[])],'Final context retry prefers other provider');
assert.deepEqual(calls.filter(a=>a.disambiguate).map(a=>a.excluded),[finalProvider==='gemini'?['openrouter','groq','tokenharbor','euron','coarena']:[initialProvider],...(secondProvider?[[initialProvider,finalProvider]]:[])]);
assert.equal(integratedFinal.samples.h22_c56.phaseDisambiguationHistory.length,secondProvider?2:1);
}
console.log('PASS real 8-vs-38 / 78-vs-38 / 54-vs-59 / 25-vs-35 replay, selected triplet retry, corroborated literal corrections, no fabricated companion, disagreement hold, stable low-current and reviewed edit protection. No API calls.');
// Real multi-hour response: an earlier 25/26 discrepancy must not displace
// the far larger 37/78/78 contradiction just because it had a leading flag.
const priorityJobs=erpGridManifest([21,22]).filter(j=>(j.hour===21&&j.key==='CUR_GAJPUR')||(j.hour===22&&j.key==='CUR_TFII'));
const prioritySamples={...disputedFixture('18')};
for(const [id,raw] of [['h21_c46','37'],['h21_c47','26'],['h21_c48','34']])prioritySamples[id]={raw,confidence:.96,currentRecheck:true,phasePending:false,phaseRecheckRaw:raw,phaseRecheckConfidence:.96,phaseRecheckProblem:'',...(id==='h21_c47'?{leadingDigitOriginal:'25',problem:'recheck-conflict',previousRaw:'25'}:{})};
for(const id of ['h22_c55','h22_c56','h22_c57'])delete prioritySamples[id].leadingDigitOriginal;
assert.deepEqual(chooseDisputedTriplet(priorityJobs,prioritySamples).map(j=>j.id),['h22_c55','h22_c56','h22_c57']);
console.log('PASS largest actual phase contradiction receives the bounded context retry.');
// A confidently repeated wrong Y digit may disagree with BOTH other phases
// without a previousRaw conflict object. It still deserves the same final check.
const stableWrong={};for(const [id,raw] of [['h22_c55','37'],['h22_c56','18'],['h22_c57','38']])stableWrong[id]={raw,confidence:.95,currentRecheck:true,phasePending:false,phaseRecheckRaw:raw,phaseRecheckConfidence:.95,phaseRecheckProblem:''};
// Two glyph conflicts can have the same absolute gap. Prefer the proportionally
// larger 37/18/38 conflict over the earlier 59/78/58 conflict.
const glyphPrioritySamples=structuredClone(stableWrong);
for(const [id,raw] of [['h21_c55','59'],['h21_c56','78'],['h21_c57','58']])glyphPrioritySamples[id]={raw,confidence:.95,currentRecheck:true,phasePending:false,phaseRecheckRaw:raw,phaseRecheckConfidence:.95,phaseRecheckProblem:''};
assert.deepEqual(chooseDisputedTriplet(jobs,glyphPrioritySamples).map(j=>j.id),['h22_c55','h22_c56','h22_c57'],'Larger proportional glyph conflict wins a tied absolute gap');
const stableSelected=chooseDisputedTriplet(target,stableWrong);assert.equal(stableSelected.length,3);assert.equal(applyDisputedTripletAnswer(stableSelected,stableWrong,{cells:['37','38','38'].map((raw,i)=>({id:`h22_c${55+i}`,raw,confidence:.97}))},'test','photo-context-reader'),true);assert.equal(reading(stableWrong).value,'38');
console.log('PASS repeated 18 against literal R/B 37/38 triggers contextual reread.');
// Actual VIVO Gemini recheck returned all 3 correct values without a
// pre-existing leadingDigitOriginal tag: 37 / 38 / 38 at .95. An earlier
// 78 must not prevent the 3 independently observed compatible readings.
const literalActual={};for(const [id,raw] of [['h22_c55','37'],['h22_c56','38'],['h22_c57','38']]){literalActual[id]={raw,confidence:.95,currentRecheck:true,phasePending:false,phaseRecheckRaw:raw,phaseRecheckConfidence:.95,phaseRecheckProblem:''};if(id==='h22_c56')Object.assign(literalActual[id],{raw:null,confidence:0,problem:'recheck-conflict',previousRaw:'78',latestRaw:'38'})};
resolveLeadingDigitRechecks(target,literalActual);assert.equal(reading(literalActual).value,'38');assert.deepEqual(reading(literalActual).phaseValues,{55:'37',56:'38',57:'38'});assert.equal(literalActual.h22_c56.previousRaw,'78');assert.equal(literalActual.h22_c56.correctionKind,'digit-substitution');
console.log('PASS genuine phone R37/Y38/B38 recheck resolves a single-digit conflict without a temporal tag.');
const faintY=structuredClone(literalActual);
Object.assign(faintY.h22_c56,{raw:null,confidence:0,problem:'recheck-conflict',leadingDigitCorrected:false,previousRaw:'18',previousProvider:'gemini',phaseRecheckProvider:'euron',phaseRecheckConfidence:.88});
faintY.h22_c55.phaseRecheckConfidence=.97;
faintY.h22_c57.phaseRecheckConfidence=.95;
const sameProvider=structuredClone(faintY);sameProvider.h22_c56.previousProvider='euron';
resolveLeadingDigitRechecks(target,sameProvider);assert.equal(reading(sameProvider).value,'');
resolveLeadingDigitRechecks(target,faintY);assert.equal(reading(faintY).value,'38');assert.deepEqual(reading(faintY).phaseValues,{55:'37',56:'38',57:'38'});
// A coherent but wrong 98/98/98 recheck on 40MVA for an original 28A
// appeared in another row of the actual photo; a huge same-length change
// cannot be automatically approved merely because 3 OCR outputs agree.
const huge={};for(const [id,raw] of [['h22_c55','98'],['h22_c56','98'],['h22_c57','98']]){huge[id]={raw,confidence:.96,currentRecheck:true,phasePending:false,phaseRecheckRaw:raw,phaseRecheckConfidence:.96,phaseRecheckProblem:''};if(id==='h22_c56')Object.assign(huge[id],{raw:null,confidence:0,problem:'recheck-conflict',previousRaw:'28',latestRaw:'98'})};resolveLeadingDigitRechecks(target,huge);assert.equal(reading(huge).value,'');
// An ambiguous original glyph may be moderate confidence; only the OUTPUT
// of the last visual pass must clear .90. Low confidence is reason to check.
const priorModerate=structuredClone(stableWrong);for(const id of ['h22_c55','h22_c56','h22_c57']){delete priorModerate[id].phaseDisambiguationAttempted;priorModerate[id].phaseRecheckRaw=id==='h22_c56'?'18':id==='h22_c55'?'37':'38';priorModerate[id].phaseRecheckConfidence=id==='h22_c56'?.87:.95}assert.equal(chooseDisputedTriplet(target,priorModerate).length,3);
// Actual Groq selected-hour response had Y78 .95 and no companions.
// No temporal baseline exists; this vulnerable glyph must not auto-fill.
for(const raw of ['78','18','8']){const isolated={h22_c56:{raw,confidence:.95}};assert.deepEqual([...leadingDigitCandidates(target,isolated)],['h22_c56']);assert.equal(reading(isolated).value,'');assert.equal(suspectCurrentJobs(target,isolated).length,3)}
assert.equal(leadingDigitCandidates(target,{h22_c56:{raw:'87',confidence:.95}}).size,0);
console.log('PASS actual high-confidence isolated 78/18/8 requires photographed phase recheck.');
for(const [prior,last,shouldCheck] of [['59','8',true],['59','18',true],['59','78',true],['77','78',false],['9','8',false]]){
 const partial={h21_c56:{raw:prior,confidence:.97},h22_c56:{raw:last,confidence:.97}};
 assert.equal(leadingDigitCandidates(jobs,partial).has('h22_c56'),shouldCheck,'Two-hour scan '+prior+' / '+last);
}
assert(leadingDigitCandidates(jobs,{h20_c56:{raw:'40',confidence:.97},h21_c56:{raw:'45',confidence:.97},h22_c56:{raw:'78',confidence:.95}}).has('h22_c56'));
console.log('PASS partial scan without a supporting neighbour preserves triplet retry, stable readings stay fast.');
// Actual two-reader browser response: R/B both have independently repeated
// literal 37/38; Y 18 vs 78 is contradictory. Suggest the observed B value,
// never silently accept the unconfirmed Y. The operator may accept an estimate.
const fallbackEvidence={};
for(const [i,id] of ['h22_c55','h22_c56','h22_c57'].entries())fallbackEvidence[id]={
 raw:['37','18','38'][i],confidence:[.94,.91,.88][i],currentRecheck:true,phasePending:false,phaseRecheckRaw:['37','18','38'][i],
 phaseRecheckConfidence:[.94,.91,.88][i],phaseRecheckProblem:'',phaseRecheckProvider:'coarena',phaseDisambiguationAttempted:true,
 phaseDisambiguationHistory:[{provider:'groq',raw:['37','78','38'][i],confidence:.90,accepted:false}]
};
const fallbackRow=reading(fallbackEvidence);
const suggest=s=>suggestCorroboratedPhaseReference([reading(s)],target,s)[0];
const proposed=suggest(fallbackEvidence);assert.equal(proposed.value,'');assert.equal(proposed.suggested,'38');assert.equal(proposed.anchorCol,57);
assert.deepEqual(proposed.phaseValues,{55:'37',57:'38'});assert.deepEqual(proposed.phaseReferenceCandidate.conflictingY,['18','78']);
const approved=approveErpReadings([proposed],{indices:[0]})[0];assert.equal(approved.value,'38');assert.deepEqual(approved.phaseValues,{55:'37',56:'38',57:'38'});assert.deepEqual(approved.estimatedCols,[56]);assert(approved.operatorApproval);
for(const change of [s=>s.h22_c57.phaseDisambiguationHistory[0].raw='78',s=>s.h22_c56.phaseDisambiguationHistory[0].confidence=.89,s=>s.h22_c56.phaseDisambiguationHistory[0].provider='coarena']){
 const altered=structuredClone(fallbackEvidence);change(altered);assert.equal(suggest(altered).phaseReferenceCandidate,undefined);assert.equal(suggest(altered).value,'');
}
assert.equal(fallbackRow.value,'');
const correctedB=structuredClone(fallbackEvidence);
Object.assign(correctedB.h22_c57,{raw:'78',phaseRecheckRaw:'78',confidence:.94,phaseRecheckConfidence:.94});
assert.equal(suggest(correctedB).suggested,'38');assert.equal(suggest(correctedB).value,'');assert.equal(suggest(correctedB).phaseReferenceCandidate.corroboratedB,false);
const appendedR=structuredClone(fallbackEvidence);
appendedR.h22_c55.phaseDisambiguationHistory[0].raw='377';
assert.equal(suggest(appendedR).suggested,'38');assert.equal(suggest(appendedR).phaseReferenceCandidate.observedR,'37');
const repeatedAmbiguous=structuredClone(fallbackEvidence);
repeatedAmbiguous.h22_c56.phaseDisambiguationHistory[0].raw='18';
assert.equal(suggest(repeatedAmbiguous).suggested,'38');assert.equal(suggest(repeatedAmbiguous).phaseReferenceCandidate.conflictingY[0],'18');
console.log('PASS independent literal B38 reference suggestion, explicit estimated-Y operator approval, and no silent replacement.');
