import {sourceCellPreview} from './erpGridReview.js';
import {dailyGridFields,dailyFieldsForRow,checkDailyMeterPairs,requireDailyPrevious} from './meterReadingRules.js';
import {checkDailyMeterContext} from './dailyOcrContext.js';
import {cloudVision} from './cloudVision.js';
import {diagnoseDailyPattern} from './dailyReadingPattern.js';

export const DAILY_CORRECTION_LIMIT=6;
const number=v=>typeof v==='string'&&/^\d{1,12}(?:\.\d{1,6})?$/.test(v);
export function correctionTargets(cal,rows,previous,targetIds){
 const fields=dailyGridFields(cal),requested=targetIds&&new Set(targetIds);
 return rows.flatMap((row,i)=>dailyFieldsForRow(cal,row.key).filter(f=>f!=='diff').map(field=>({id:`r${i+1}_${field}`,hour:i+1,key:row.key,label:row.label,field,col:fields.indexOf(field)})))
  .filter(j=>{const r=previous?.readings?.find(r=>r.key===j.key&&r.field===j.field);return r&&r.status!=='edited'&&!r.correctionApproval&&(requested?requested.has(j.id):r.value===''||r.correctionNeeded);}).slice(0,DAILY_CORRECTION_LIMIT);
}
// Keep the original sheet continuous: never trace an arrow across reassembled
// digit tiles. Neighboring rows and spare columns remain context, not meters.
export function dailyCorrectionRegion(cal,targets){
 const source=cal?.alignment?.originalCanvas;
 if(!source?.width||!source?.height)throw Error('तीर/सुधार देखने के लिए मूल फोटो फिर चुनकर ग्रिड मिलाएँ।');
 const wanted=new Set(targets.flatMap(t=>[t.hour-2,t.hour-1,t.hour]).filter(r=>r>=0&&r<cal.ys.length-1));
 const outlines=[];
 for(const row of wanted)for(let col=0;col<2;col++){
  const p=sourceCellPreview(cal,col,row,{context:0});if(!p)throw Error('मूल फोटो के बॉक्स नहीं मिल रहे; ग्रिड फिर मिलाएँ।');outlines.push(p);
 }
 const points=outlines.flatMap(p=>p.polygon),xs=points.map(p=>p.x),ys=points.map(p=>p.y);
 const averageWidth=outlines.reduce((n,p)=>n+p.bounds.width,0)/outlines.length;
 const averageHeight=outlines.reduce((n,p)=>n+p.bounds.height,0)/outlines.length;
 const x=Math.max(0,Math.floor(Math.min(...xs)-averageWidth*1.5)),y=Math.max(0,Math.floor(Math.min(...ys)-averageHeight*.5));
 const right=Math.min(source.width,Math.ceil(Math.max(...xs)+averageWidth*1.5)),bottom=Math.min(source.height,Math.ceil(Math.max(...ys)+averageHeight*.5));
 return {x,y,width:right-x,height:bottom-y,targets:targets.map(t=>({...t,polygon:sourceCellPreview(cal,t.col,t.hour-1,{context:0}).polygon})),sourceWidth:source.width,sourceHeight:source.height};
}
export function renderDailyCorrectionContext(cal,targets){
 const region=dailyCorrectionRegion(cal,targets),source=cal.alignment.originalCanvas;
 // The detailed panel keeps camera pixels at 1:1. Only the separate full-page
 // overview is reduced; digit/arrow evidence is never blurred by that resize.
 const scale=1,margin=112,top=36;
 const w=Math.ceil(region.width*scale),h=Math.ceil(region.height*scale);
 const overviewScale=Math.min(1,1000/source.width,650/source.height);
 const overviewW=Math.ceil(source.width*overviewScale),overviewH=Math.ceil(source.height*overviewScale);
 const canvas=document.createElement('canvas');canvas.width=Math.max(w+margin*2,overviewW);canvas.height=top+h+40+overviewH;
 const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#111';ctx.font='bold 17px sans-serif';ctx.fillText('CONTINUOUS ORIGINAL: green = requested destination; no row reassignment without an explicit mark',8,24);
 ctx.drawImage(source,region.x,region.y,region.width,region.height,margin,top,w,h);
 const mapped=region.targets.map(t=>{
  const pts=t.polygon.map(p=>({x:margin+(p.x-region.x)*scale,y:top+(p.y-region.y)*scale}));
  ctx.strokeStyle='#00a060';ctx.lineWidth=1.5;ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.stroke();
  const cy=pts.reduce((n,p)=>n+p.y,0)/pts.length,left=t.field==='prev';ctx.fillStyle='#005c38';ctx.font='bold 13px monospace';ctx.fillText(t.id,left?4:margin+w+5,cy);return {...t,polygon:undefined};
 });
 ctx.fillStyle='#111';ctx.font='bold 16px sans-serif';ctx.fillText('FULL ORIGINAL overview — if source/endpoints are unreadable, return unclear',8,top+h+27);
 ctx.drawImage(source,0,top+h+40,overviewW,overviewH);
 return {canvas,region:{...region,targets:mapped},contextPhoto:canvas.toDataURL('image/jpeg',.97)};
}
export function dailyCorrectionPrompt(targets){
 return `KAURIRAM DAILY CORRECTION/1. Top image is continuous original context; green boxes are requested DESTINATIONS. Bottom is full original overview. Resolve only visible corrections: crossed-out reading rewritten in adjacent spare box, or explicit arrow from written value to intended box. Trace both arrow endpoints; proximity, row sequence, history, duplicate values are NEVER proof. Ignore cancelled digits. Do not read Diff/MF as energy. Preserve digits/decimal; Hindi digits to0-9. If multiple candidates, unclear arrow direction, cut/unreadable source or destination, return null/unclear. Otherwise return a REVIEW proposal; never fabricate. Output JSON {"corrections":[{"id":"${targets[0].id}","raw":"123.45" or null,"kind":"arrow|adjacent-rewrite|in-box|unclear","confidence":0.95,"sourceBox":[x0,y0,x1,y1],"note":"short visible source-to-destination evidence"}]}. sourceBox coordinates are 0..1 of TOP CONTEXT PHOTO ONLY (excluding margins/labels); include the replacement digits, not crossed digits. One item per requested ID; no other IDs. Requested destinations: ${targets.map(t=>`${t.id}=${t.label} ${t.field}`).join('; ')}.`;
}
export function parseDailyCorrectionAnswer(answer,targets){
 if(!Array.isArray(answer?.corrections))throw Error('सुधार जाँच का उत्तर स्पष्ट नहीं मिला।');
 const groups=new Map();for(const item of answer.corrections){if(targets.some(t=>t.id===item?.id)){const list=groups.get(item.id)||[];list.push(item);groups.set(item.id,list)}}
 return {corrections:targets.map(t=>{
  const items=groups.get(t.id)||[],a=items[0],box=a?.sourceBox;
  const valid=items.length===1&&['arrow','adjacent-rewrite','in-box'].includes(a?.kind)&&number(a?.raw)&&typeof a.confidence==='number'&&Number.isFinite(a.confidence)&&a.confidence>=.75&&a.confidence<=1&&typeof a.note==='string'&&a.note.trim()&&Array.isArray(box)&&box.length===4&&box.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&box[2]>box[0]&&box[3]>box[1];
  return {id:t.id,raw:valid?a.raw:null,kind:valid?a.kind:'unclear',sourceBox:valid?box:null,note:typeof a?.note==='string'?a.note.slice(0,240):'Source/arrow अस्पष्ट है।',confidence:valid?a.confidence:0};
 })};
}
export function applyDailyCorrectionProposals(previous,targets,answer,{photo,model,provider,region}={}){
 const byId=new Map(answer.corrections.map(c=>[c.id,c]));
 const readings=previous.readings.map(r=>{
  const target=targets.find(t=>t.key===r.key&&t.field===r.field);if(!target||r.status==='edited'||r.correctionApproval)return r;
  const proposal=byId.get(target.id);if(!proposal)return r;
  return {...r,value:'',suggested:proposal.raw||'',status:'correction-review',reason:proposal.raw?'काटा/तीर वाला सुधार: मूल फोटो से स्रोत और सही मीटर मिलाकर स्वीकार करें।':'तीर या सुधार का स्रोत निश्चित नहीं मिला। बड़ा फोटो देखकर सही अंक भरें।',correctionNeeded:true,
   correction:{...proposal,model,provider,priorValue:r.value,priorSuggested:r.suggested,region,patternReview:diagnoseDailyPattern(proposal.raw,r.field,r.key,previous.meterContext,previous.readings)},
   evidence:[...(r.evidence||[]).filter(e=>!e.correctionContext),{id:target.id,text:proposal.raw||'',model,provider,confidence:proposal.confidence,photo,correctionContext:true,correction:proposal}]};
 });
 return {...previous,readings,readingsComplete:false,coverage:previous.coverage?{...previous.coverage,acceptedReadings:readings.filter(r=>r.value!=='').length,reviewReadings:readings.filter(r=>r.value==='').length}:undefined};
}
export function acceptDailyCorrection(result,index,{at=Date.now(),previousKeys=[]}={}){
 const chosen=result.readings[index];if(!chosen?.correction||chosen.status==='edited'||chosen.correctionApproval||!number(chosen.suggested))return result;
 const proposed=result.readings.map((r,i)=>i===index?{...r,value:r.suggested,status:'correction-approved',reason:'',correctionNeeded:false,correctionApproval:{at,value:r.suggested,source:r.correction}}:r);
 // Approving one correction must not revalidate and erase other meters. In
 // this meter, previously edited/approved values remain the operator's values;
 // they still participate in checks of the newly accepted proposal.
 const pair=proposed.filter(r=>r.key===chosen.key);
 const protectedRows=new Map(result.readings.filter((r,i)=>i!==index&&r.key===chosen.key&&(r.status==='edited'||r.correctionApproval||r.operatorApproval)).map(r=>[r.field,r]));
 const preserve=checked=>checked.map(r=>protectedRows.get(r.field)||r);
 let checked=preserve(checkDailyMeterPairs(pair));
 checked=preserve(checkDailyMeterContext(checked,result.meterContext,{literal:true}));
 checked=preserve(requireDailyPrevious(checked,previousKeys));
 const readings=proposed.map(r=>r.key===chosen.key?checked.find(c=>c.field===r.field)||r:r);
 return {...result,readings,readingsComplete:readings.every(r=>r.value!==''),coverage:result.coverage?{...result.coverage,acceptedReadings:readings.filter(r=>r.value!=='').length,reviewReadings:readings.filter(r=>r.value==='').length}:undefined};
}
export async function readDailyCorrections(cal,rows,{previous,provider,signal,onProgress=()=>{},targetIds,request,render=renderDailyCorrectionContext,timeoutMs=65000}={}){
 if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
 if(!previous?.readings?.length)throw Error('पहले reading scan करें।');
 const targets=correctionTargets(cal,rows,previous,targetIds);if(!targets.length)throw Error('सुधार जाँच के लिए कोई बाकी बॉक्स नहीं है। हाथ से भरे अंक सुरक्षित रखे गए हैं।');
 const {canvas,contextPhoto,region}=render(cal,targets),prompt=dailyCorrectionPrompt(targets);
 onProgress(0,targets.length,'तीर और पास के सुधार का मूल फोटो देख रहे हैं');
 // This bounded JSON needs no hidden reasoning allocation: a free provider
 // consumed its output budget on reasoning and truncated a one-cell reply.
 const options={provider,prompt,signal,timeoutMs:Math.max(1,Math.min(65000,timeoutMs)),maxTokens:3072,reasoningEffort:'none',extract:a=>parseDailyCorrectionAnswer(a,targets),cachePage:false};
 const reply=await(request||cloudVision)(canvas.toDataURL('image/jpeg',.97).split(',')[1],options);
 if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
 const parsed=parseDailyCorrectionAnswer(reply,targets);
 const next=applyDailyCorrectionProposals(previous,targets,parsed,{photo:contextPhoto,region,provider:reply.__source||provider,model:reply.__model||provider});
 onProgress(targets.length,targets.length,'सुधार के सुझाव तैयार; फोटो से जाँचकर स्वीकार करें');
 return {...next,correctionPasses:(previous.correctionPasses||0)+1};
}
