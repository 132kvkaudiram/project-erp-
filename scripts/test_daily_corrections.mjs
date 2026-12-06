import assert from 'node:assert/strict';
import {
  DAILY_CORRECTION_LIMIT, correctionTargets, dailyCorrectionPrompt, renderDailyCorrectionContext,
  parseDailyCorrectionAnswer, applyDailyCorrectionProposals,
  acceptDailyCorrection, readDailyCorrections,
} from '../src/lib/dailyCorrectionOcr.js';
import {dailyAlignmentLayout,groupDailyAlignedRows} from '../src/lib/dailyGridAlignment.js';
import {parseDailyGridAnswer,dailyMeterSample,mergeDailySamples} from '../src/lib/dailyGridOcr.js';
import {isMissingGridSample} from '../src/lib/ocrGridRecovery.js';

const rows=[{key:'meter-a',label:'Meter A',mf:1},{key:'meter-b',label:'Meter B',mf:2}];
const cal={xs:[0,100,200],ys:[0,30,60],dailyReadBoth:true,dailyPreviousKeys:[]};
const reading=(key,field,value='',extra={})=>({key,field,value,suggested:'',status:value===''?'unread':'single',evidence:[],...extra});
const base=()=>({readings:[reading('meter-a','prev'),reading('meter-a','curr','101.25'),reading('meter-b','prev','20'),reading('meter-b','curr','21')],meterContext:{'meter-a':{dp:2,formPrevious:'100.25'}},coverage:{acceptedReadings:3,reviewReadings:1}});
const target={id:'r1_prev',hour:1,key:'meter-a',label:'Meter A',field:'prev',col:0};
const valid=(extra={})=>({id:target.id,raw:'100.25',kind:'arrow',confidence:.96,sourceBox:[.1,.2,.3,.4],note:'Arrow from uncancelled replacement to requested previous box.',...extra});
const parse=item=>parseDailyCorrectionAnswer({corrections:[item]},[target]).corrections[0];
let checks=0;
const test=async(name,fn)=>{await fn();checks++;console.log(`PASS ${name}`);};
await test('context keeps adjacent spare area and original scale on a large sheet',()=>{
 const w=2400,h=1800,xs=[0,1200,2400],ys=[0,600,1200,1800],draws=[];
 const mesh={w,h,xs,ys,nodes:ys.map(y=>xs.map(x=>({x,y}))),columns:xs.map(x=>({points:[{x,y:0},{x,y:h}]})),rows:ys.map(y=>({points:[{x:0,y},{x:w,y}]}))};
 const source={width:4000,height:3000};
 const aligned={w,h,xs,ys,manualGrid:true,preserveCellEdges:true,alignment:{mesh,sourceWidth:4000,sourceHeight:3000,originalCanvas:source,corners:[{x:800,y:500},{x:3200,y:500},{x:3200,y:2300},{x:800,y:2300}]}};
 const saved=globalThis.document;globalThis.document={createElement:()=>({toDataURL:()=> 'data:image/jpeg;base64,test',getContext:()=>({fillRect(){},fillText(){},drawImage(...args){draws.push(args)},beginPath(){},moveTo(){},lineTo(){},closePath(){},stroke(){}})})};
 try{const {region}=renderDailyCorrectionContext(aligned,[{...target,hour:2}]);assert.equal(draws.length,2);assert.equal(draws[0][3],draws[0][7]);assert.equal(draws[0][4],draws[0][8]);assert(region.width>2400&&region.height>1800,'Spare columns and neighboring rows remain visible');assert.equal(region.x,0);assert(region.y>=0&&region.y+region.height<=3000);assert(draws[1][3]<4000,'Only full-page overview is reduced');}finally{globalThis.document=saved;}
});
await test('normal pass flags crossed digits and bypasses isolated-box recovery',()=>{
 const parsed=parseDailyGridAnswer({cells:[['r1_prev','123',.99,'correction'],['r1_curr','124',.99,'none']]},[{id:'r1_prev'},{id:'r1_curr'}]);
 assert.equal(dailyMeterSample(parsed.cells[0]).value,'');assert.equal(parsed.cells[0].correctionNeeded,true);assert.equal(isMissingGridSample(parsed.cells[0]),false);assert.equal(dailyMeterSample(parsed.cells[1]).value,'124');
 const retry=mergeDailySamples({id:'r1_prev',raw:'123',confidence:.8},{id:'r1_prev',raw:null,confidence:.2,correctionNeeded:true});
 assert.equal(retry.correctionNeeded,true);assert.equal(dailyMeterSample(retry).suggested,'','Later crossed-out evidence cannot offer the cancelled first number');
});

await test('only explicit numeric arrow/adjacent/in-box proposals survive',()=>{
  for(const kind of ['arrow','adjacent-rewrite','in-box'])assert.equal(parse(valid({kind})).raw,'100.25');
  assert.equal(parse(valid({raw:'0'})).raw,'0');
  for(const raw of [null,'','-1','1e3','1/2','12.3.4','1234567890123','<script>',100.25])assert.equal(parse(valid({raw})).raw,null);
  for(const confidence of [undefined,null,NaN,Infinity,-1,.74,1.01,'0.96',true])assert.equal(parse(valid({confidence})).raw,null);
  for(const kind of [null,'unknown','unclear'])assert.equal(parse(valid({kind})).raw,null);
});
await test('missing, invalid or duplicate source evidence abstains',()=>{
  for(const sourceBox of [undefined,null,[],[0,0,1],[0,0,1,1,1],[0,0,NaN,1],[-.1,0,1,1],[0,0,1.1,1],[.3,0,.2,1],[0,.4,1,.2]])assert.equal(parse(valid({sourceBox})).raw,null);
  for(const note of [undefined,null,'','   ',123])assert.equal(parse(valid({note})).raw,null);
  assert.throws(()=>parseDailyCorrectionAnswer({},[target]),/उत्तर/);
  const duplicate=parseDailyCorrectionAnswer({corrections:[valid(),valid({raw:'99.25'})]},[target]);
  assert.equal(duplicate.corrections[0].raw,null);
  const unknown=parseDailyCorrectionAnswer({corrections:[valid({id:'r99_prev'})]},[target]);
  assert.deepEqual(unknown.corrections.map(c=>[c.id,c.raw]),[[target.id,null]]);
});
await test('proposals never autoaccept and preserve unrelated/manual readings and source evidence',()=>{
  const previous=base(),snapshot=structuredClone(previous);
  const proposal=parseDailyCorrectionAnswer({corrections:[valid()]},[target]);
  const proposed=applyDailyCorrectionProposals(previous,[target],proposal,{photo:'data:image/png;base64,dGVzdA==',model:'test-model',provider:'groq',region:{x:5,y:6}});
  assert.equal(proposed.readings[0].value,'');assert.equal(proposed.readings[0].suggested,'100.25');
  assert.equal(proposed.readings[0].status,'correction-review');assert.equal(proposed.readings[0].correctionApproval,undefined);
  assert.equal(proposed.readings[0].evidence[0].correctionContext,true);
  for(let n=1;n<previous.readings.length;n++)assert.strictEqual(proposed.readings[n],previous.readings[n]);
  assert.deepEqual(previous,snapshot);assert.equal(proposed.coverage.reviewReadings,1);
  for(const extra of [{status:'edited'},{correctionApproval:{value:'99.25'}}]){
    const manual=base();manual.readings[0]={...manual.readings[0],value:'99.25',...extra};
    assert.strictEqual(applyDailyCorrectionProposals(manual,[target],proposal).readings[0],manual.readings[0]);
  }
});
const proposed=(raw,previous=base())=>applyDailyCorrectionProposals(previous,[target],parseDailyCorrectionAnswer({corrections:[valid({raw})]},[target]),{photo:'context'});
await test('explicit acceptance records provenance and preserves zero',()=>{
  const approved=acceptDailyCorrection(proposed('100.25'),0,{at:123});
  assert.equal(approved.readings[0].value,'100.25');assert.equal(approved.readings[0].correctionApproval.at,123);
  assert.equal(approved.readings[0].status,'correction-approved');assert.equal(approved.readings[1].value,'101.25');
  const previous=base();previous.meterContext={};previous.readings[1].value='1';
  const zero=acceptDailyCorrection(proposed('0',previous),0);assert.equal(zero.readings[0].value,'0');
  assert.strictEqual(acceptDailyCorrection(previous,0),previous);
  const edited=proposed('100.25');edited.readings[0]={...edited.readings[0],value:'100.20',status:'edited'};
  assert.strictEqual(acceptDailyCorrection(edited,0),edited,'Manual edit after proposal must win over old suggested correction.');
});
await test('confirmation still runs decimal, saved-history, ordering and missing-previous guards',()=>{
  let result=acceptDailyCorrection(proposed('100.2'),0);
  assert.equal(result.readings[0].value,'');assert.equal(result.readings[0].status,'meter-decimal-review');
  result=acceptDailyCorrection(proposed('99.25'),0);
  assert.equal(result.readings[0].value,'');assert.equal(result.readings[0].status,'previous-form-mismatch');assert.equal(result.readings[1].value,'');
  const previous=base();previous.meterContext={};
  result=acceptDailyCorrection(proposed('102.25',previous),0);
  assert.equal(result.readings[0].status,'check-decimal-or-order');assert.equal(result.readings[1].value,'');
  const curr={...target,id:'r1_curr',field:'curr',col:1};
  const missing=base();missing.meterContext={};missing.readings[1].value='';
  const currProposal=applyDailyCorrectionProposals(missing,[curr],parseDailyCorrectionAnswer({corrections:[valid({id:curr.id,raw:'101.25'})]},[curr]));
  result=acceptDailyCorrection(currProposal,1,{previousKeys:['meter-a']});
  assert.equal(result.readings[1].value,'');assert.equal(result.readings[1].status,'previous-required');
});
await test('accepting one correction preserves unrelated and previously approved operator readings',()=>{
  const previous=base();
  previous.meterContext['meter-b']={dp:0,formPrevious:'20'};
  previous.readings[2]={...previous.readings[2],value:'25',status:'edited'};
  previous.readings[3]={...previous.readings[3],value:'26',status:'correction-approved',correctionApproval:{at:1,value:'26'}};
  const pending=proposed('100.25',previous),snapshot=structuredClone(pending);
  const accepted=acceptDailyCorrection(pending,0);
  assert.equal(accepted.readings[0].value,'100.25');
  assert.strictEqual(accepted.readings[2],pending.readings[2],'Unrelated manual value must not be held by saved-history mismatch.');
  assert.strictEqual(accepted.readings[3],pending.readings[3],'Unrelated approved value/provenance must remain unchanged.');
  assert.deepEqual(pending,snapshot);
  for(const extra of [{status:'edited'},{status:'correction-approved',correctionApproval:{at:2,value:'99.25'}},{operatorApproval:{at:3,value:'99.25'}}]){
    const same=proposed('100.25');same.meterContext={};
    same.readings[1]={...same.readings[1],value:'99.25',...extra};
    const held=acceptDailyCorrection(same,0);
    assert.strictEqual(held.readings[1],same.readings[1],'Existing operator choice in the same pair must remain intact.');
    assert.equal(held.readings[0].value,'','New correction still fails ordering against the protected value.');
    assert.equal(held.readings[0].status,'check-decimal-or-order');
  }
  for(const extra of [{status:'edited'},{correctionApproval:{at:4,value:'100.20'}}]){
    const chosen=proposed('100.25');chosen.readings[0]={...chosen.readings[0],value:'100.20',...extra};
    assert.strictEqual(acceptDailyCorrection(chosen,0),chosen,'Do not replace an already edited or approved chosen reading.');
  }
});
await test('target cap is six fields; spare physical rows retain meter identities',()=>{
  const many=Array.from({length:8},(_,i)=>({key:`meter-${i}`,label:`Meter ${i}`}));
  const previous={readings:many.flatMap(r=>['prev','curr'].map(f=>reading(r.key,f)))};
  const targets=correctionTargets({...cal,ys:Array.from({length:9},(_,i)=>i*30)},many,previous);
  assert.equal(DAILY_CORRECTION_LIMIT,6);assert.equal(targets.length,6);
  assert.deepEqual(targets.map(t=>t.id),['r1_prev','r1_curr','r2_prev','r2_curr','r3_prev','r3_curr']);
  previous.readings[0].status='edited';previous.readings[1].correctionApproval={value:'1'};
  assert.equal(correctionTargets(cal,many,previous,['r1_prev','r1_curr','r4_prev']).map(t=>t.id).join(','),'r4_prev');
  const spareRows=[{key:'f_33_jackbus1::imp'},{key:'f_33_bansgaon_tehsil::imp'},{key:'f_33_unwal::imp'},{key:'ordinary::imp'}];
  const layout=dailyAlignmentLayout(spareRows);assert.deepEqual(layout.boundaries,[0,2,4,6,7]);
  const grouped=groupDailyAlignedRows({...cal,ys:Array.from({length:8},(_,i)=>i*10)},spareRows);
  const before=structuredClone(grouped);
  const spareTargets=correctionTargets(grouped,spareRows,{readings:spareRows.flatMap(r=>['prev','curr'].map(f=>reading(r.key,f)))},['r3_prev']);
  assert.equal(spareTargets[0].key,'f_33_unwal::imp');assert.equal(spareTargets[0].hour,3);assert.deepEqual(grouped,before);
});
await test('context prompt requires explicit mapping rather than nearest/history assignment',()=>{
  const prompt=dailyCorrectionPrompt([target]);
  assert.match(prompt,/both arrow endpoints/i);assert.match(prompt,/history.*NEVER proof/i);assert.match(prompt,/Do not read Diff\/MF/i);assert.match(prompt,/REVIEW/);
});
const mockRender=()=>({canvas:{toDataURL:()=> 'data:image/jpeg;base64,dGVzdA=='},contextPhoto:'data:image/jpeg;base64,dGVzdA==',region:{x:0,y:0,width:100,height:60}});
await test('one bounded request carries selected target, source evidence and provider provenance',async()=>{
  let calls=0,renderCalls=0;const progress=[];
  const previous=base(),before=structuredClone(previous);
  const result=await readDailyCorrections(cal,rows,{previous,provider:'groq',targetIds:['r1_prev'],render:(...args)=>{renderCalls++;assert.equal(args[1].length,1);return mockRender();},onProgress:(...args)=>progress.push(args),request:async(image,options)=>{
    calls++;assert.equal(image,'dGVzdA==');assert.equal(options.timeoutMs,65000);assert.equal(options.cachePage,false);assert.equal(options.reasoningEffort,'none');assert.equal(options.provider,'groq');
    return {...options.extract({corrections:[valid()]}),__source:'gemini',__model:'mock-vision'};
  }});
  assert.equal(calls,1);assert.equal(renderCalls,1);assert.equal(progress.length,2);assert.equal(result.correctionPasses,1);
  assert.equal(result.readings[0].value,'');assert.equal(result.readings[0].correction.provider,'gemini');assert.equal(result.readings[0].correction.model,'mock-vision');assert.deepEqual(previous,before);
});
await test('abort after response prevents applying correction proposals',async()=>{
  const ctrl=new AbortController(),previous=base(),before=structuredClone(previous);
  await assert.rejects(readDailyCorrections(cal,rows,{previous,provider:'groq',signal:ctrl.signal,render:mockRender,request:async()=>{ctrl.abort();return {corrections:[valid()]};}}),e=>e.name==='AbortError');
  assert.deepEqual(previous,before);
});
await test('already-aborted correction never renders or sends an API request',async()=>{
  const ctrl=new AbortController();ctrl.abort();let calls=0,renders=0;
  await assert.rejects(readDailyCorrections(cal,rows,{previous:base(),provider:'groq',signal:ctrl.signal,render:()=>{renders++;return mockRender();},request:async()=>{calls++;return {corrections:[valid()]};}}),e=>e.name==='AbortError');
  assert.equal(renders,0);assert.equal(calls,0);
});
console.log(`PASS Daily corrections: ${checks} groups; no external API or business writes.`);
