import {assertOcrScanProvider} from './ocrProviderSelection.js';
import {needsNumericZeroReview} from './numericZeroReview.js';
import {renderPairedDailyPage} from './dailyGridPage.js';
import {runGridPages,gridCoverage,incompleteGridResponse,GRID_SCAN_TIMEOUT_MS} from './ocrGridRecovery.js';
import {compactDailyGridPrompt} from './ocrCompactPrompts.js';
// Meter grids use their own long-number parser. ERP Amp/temperature digit
// limits must never reject a six- or seven-digit energy meter reading.
import {cropCloudGridBox} from './offlineGrid.js';
import {parseCloudGridAnswer,mergeCloudSamples} from './cloudGridOcr.js';
import {cloudVision} from './cloudVision.js';
import {OCR_LABELS} from './ocrProviderPolicy.js';
import {checkDailyMeterContext} from './dailyOcrContext.js';
import {dailyDecimalSeparatorSuggestion} from './dailyDecimalSeparator.js';
import {readDailyCorrections} from './dailyCorrectionOcr.js';
import {planDailyAccuracyReview,renderDailyAccuracyPage} from './dailyAccuracyReview.js';
import {checkDailyMeterPairs,dailyGridFields,dailyFieldsForRow,requireDailyPrevious} from './meterReadingRules.js';
export {checkDailyMeterPairs} from './meterReadingRules.js';
export function dailyMeterSample(cell,hint){
 if(!cell)return {value:'',suggested:'',status:'not-attempted',reason:'इस बॉक्स की पढ़ाई अभी बाकी है।'};
 if(cell.correctionNeeded)return {value:'',suggested:'',status:'correction-needed',correctionNeeded:true,reason:'काटा अंक / तीर मिला है; पास के मूल फोटो से सही बॉक्स की जाँच चाहिए।'};
 if(cell?.problem==='recheck-conflict')return {value:'',suggested:cell.latestRaw??'',status:'recheck-conflict',reason:`दो पढ़ाइयों में अंतर: ${cell.previousRaw??'?'} / ${cell.latestRaw??'?'}। फोटो से सही अंक तय करें।`};
 if(cell?.retryProblem)return {value:'',suggested:cell.raw??'',status:'recheck-unread',reason:'दोबारा जाँच में साफ उत्तर नहीं मिला। पुराना अंक केवल तुलना के लिए है; फोटो से पुष्टि करें।'};
 const raw=typeof cell?.raw==='string'?cell.raw.trim().replace(/[०-९]/g,d=>'०१२३४५६७८९'.indexOf(d)):'';
 const numeric=/^\d{1,12}(?:[.,]\d{1,6})?$/.test(raw),value=numeric?raw.replace(',','.'):'';
 const separator=!cell?.problem&&!numeric?dailyDecimalSeparatorSuggestion(raw,hint):null;
 if(separator)return {value:'',...separator};
 if(!cell.problem&&numeric&&needsNumericZeroReview(cell))return {value:'',suggested:value,status:'numeric-zero-review',reason:'अंक 0 मिला है। साधारण अंडाकार 0 और दो हिस्सों वाले 8 को मूल फोटो से मिलाएँ।'};
 const safe=!cell?.problem&&numeric&&cell.confidence>=.9;
 return {value:safe?value:'',suggested:safe?'':value,status:safe?'single':cell?.problem||(numeric?'weak':'unread')};
}
export function makeDailyGridJobs(cal,rows){
 if(![2,3,4].includes(cal.xs.length)||cal.ys.length!==rows.length+1)throw Error('वर्तमान reading का कॉलम और सभी feeder पंक्तियाँ चाहिए।');
 const fields=dailyGridFields(cal);
 return rows.flatMap((row,i)=>dailyFieldsForRow(cal,row.key).map(field=>{const col=fields.indexOf(field);return {id:`r${i+1}_${field}`,hour:i+1,key:row.key,label:row.label,mf:row.mf,field,col,box:cropCloudGridBox(cal,col,i,{width:420,height:'auto'})}}));
}
export function dailyGridPages(jobs,{focused=false}={}){
 const pages=[];
 const rowLimit=focused?4:8;
 if(jobs.every(j=>Number.isFinite(j.hour))){let page=[],rows=new Set();for(const job of jobs){if(!rows.has(job.hour)&&rows.size===rowLimit){pages.push(page);page=[];rows=new Set()}page.push(job);rows.add(job.hour)}if(page.length)pages.push(page);return pages}
 const size=rowLimit*(new Set(jobs.map(j=>j.col)).size||2);for(let i=0;i<jobs.length;i+=size)pages.push(jobs.slice(i,i+size));return pages;
}
export function renderDailyGridPage(jobs,options={}){
 return options.calibration&&jobs.every(j=>j.field==='curr')?renderDailyAccuracyPage(options.calibration,jobs,options):renderPairedDailyPage(jobs,options);
}
export function parseDailyGridAnswer(answer,jobs){
 const parsed=parseCloudGridAnswer(answer,jobs);
 const marked=new Set((answer.cells||[]).filter(c=>['correction','arrow','crossed-out','rewrite'].includes(Array.isArray(c)?c[3]:c.mark)).map(c=>Array.isArray(c)?c[0]:c.id));
 return {...parsed,cells:parsed.cells.map(c=>marked.has(c.id)?{...c,correctionNeeded:true,problem:c.problem||'correction-needed'}:c)};
}
export function mergeDailySamples(first,second){const merged=mergeCloudSamples(first,second);return first?.correctionNeeded||second?.correctionNeeded?{...merged,correctionNeeded:true}:merged;}
export function dailyPageWithContext(page,jobs){
 const requested=new Set(page.map(j=>j.id)),rows=new Set(page.map(j=>j.hour));
 return jobs.filter(j=>rows.has(j.hour)).map(j=>({...j,contextOnly:!requested.has(j.id)}));
}
function checkedDailyReadings(jobs,samples,previous,meterContext,cal){
 const paired=checkDailyMeterPairs(jobs.map(j=>previous?.readings?.find(r=>r.key===j.key&&r.field===j.field&&r.value!=='')||({hour:j.hour,key:j.key,label:j.label,field:j.field,...dailyMeterSample(samples[j.id],meterContext[j.key]),evidence:[{id:j.id,text:samples[j.id]?.problem==='recheck-conflict'?`${samples[j.id].previousRaw} / ${samples[j.id].latestRaw}`:samples[j.id]?.raw||'',previousRaw:samples[j.id]?.previousRaw,latestRaw:samples[j.id]?.latestRaw,model:samples[j.id]?.model,previousModel:samples[j.id]?.previousModel,latestModel:samples[j.id]?.latestModel,retryRaw:samples[j.id]?.retryRaw,retryModel:samples[j.id]?.retryModel,retryProblem:samples[j.id]?.retryProblem,confidence:samples[j.id]?.confidence||0,accuracyChecked:!!samples[j.id]?.accuracyChecked,photo:j.box.toDataURL('image/jpeg',.9)}]})));
 return requireDailyPrevious(checkDailyMeterContext(paired,meterContext,{literal:true}),cal.dailyReadPrevious===false?[]:cal.dailyPreviousKeys);
}
export async function readCloudDailyGrid(cal,rows,{provider,signal,onProgress=()=>{},onCheckpoint,contrast=20,original=false,request,previous=null,meterContext={}}={}){
 assertOcrScanProvider(provider);
 if(previous?.offline)throw Error('Cloud से दोबारा जाँच के लिए पहले cloud scan खोलें।');
 const jobs=makeDailyGridJobs(cal,rows),samples={...previous?.samples};
 const pending=previous?jobs.filter(j=>!previous.readings?.some(r=>r.key===j.key&&r.field===j.field&&r.value!=='')):jobs;
 const start=Date.now(),ctrl=new AbortController();
 const snapshot=async pass=>{
  if(!onCheckpoint)return;
  const readings=checkedDailyReadings(jobs,samples,previous,meterContext,cal),coverage=gridCoverage(jobs,samples,readings,pass),{attemptedIds,...summary}=pass;
  await onCheckpoint({...summary,readings,samples:{...samples},meterContext,coverage,readingsComplete:false,provider,offline:false,checkpoint:true,partial:true,totalMs:Date.now()-start});
 };
 if(!pending.length)return previous;
 const abort=()=>ctrl.abort();if(signal?.aborted)throw new DOMException('Cancelled','AbortError');signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,GRID_SCAN_TIMEOUT_MS);let pass;
 try{
  pass=await runGridPages({jobs:pending,pages:dailyGridPages(pending,{focused:!!previous}),recoveryPageCells:4,samples,signal:ctrl.signal,onProgress,onCheckpoint:snapshot,previousModels:previous?.models||[],merge:mergeDailySamples,
   send:async(page,{recovery})=>{
    const focused=!!previous||recovery;
    const visible=dailyPageWithContext(page,jobs),contextJobs=visible.filter(j=>j.contextOnly);
    const dualView=visible.every(j=>j.field==='curr');
    const prompt=compactDailyGridPrompt(page,meterContext,{contextJobs,focused,dualView});
    const image=renderDailyGridPage(visible,{calibration:cal,contrast,original:recovery?!original:original}).toDataURL('image/jpeg',.97).split(',')[1];
    const options={prompt,extract:answer=>parseDailyGridAnswer(answer,page),reasoningEffort:focused?'low':'none',signal:ctrl.signal,timeoutMs:Math.min(65000,Math.max(1,GRID_SCAN_TIMEOUT_MS-(Date.now()-start))),cachePage:true,bypassCache:focused};
    const reply=request?await request(image,options):await cloudVision(image,{...options,provider,maxTokens:4096,onProviderStall:(p,b)=>onProgress(0,pending.length,`${OCR_LABELS[p]||p} से जवाब नहीं आ रहा — ${OCR_LABELS[b]||b} भी वही हिस्सा पढ़ रहा है`),onProviderChange:p=>onProgress(0,pending.length,`${p} backup से मीटर पढ़ रहे हैं`),onProviderWait:(p,ms)=>onProgress(0,pending.length,`${p} की मिनट-सीमा; ${Math.ceil(ms/1000)} सेकंड बाद फिर कोशिश`)});
    return {...reply,__source:reply.__source||provider,__model:reply.__model||provider};
   }});
  pass.accuracyPages=0;pass.accuracyBoxes=0;
  if(!previous&&!pass.errors.length&&!ctrl.signal.aborted){
   const initial=checkedDailyReadings(jobs,samples,null,meterContext,cal);
   const plan=planDailyAccuracyReview(jobs,initial,samples,{maxPages:2-pass.recoveryPages});
   for(const page of plan.pages){
    const remaining=GRID_SCAN_TIMEOUT_MS-(Date.now()-start);if(remaining<12000||ctrl.signal.aborted)break;
    onProgress(pending.length,pending.length,`संदिग्ध ${page.length} बॉक्स · मूल फोटो से दोबारा मिलान`);
    const prompt=compactDailyGridPrompt(page,meterContext,{focused:true,dualView:true});
    const options={prompt,extract:a=>parseDailyGridAnswer(a,page),reasoningEffort:'low',signal:ctrl.signal,timeoutMs:Math.min(65000,remaining),cachePage:false,bypassCache:true};
    try{
     const image=renderDailyAccuracyPage(cal,page,{contrast}).toDataURL('image/jpeg',.98).split(',')[1];
     const reply=request?await request(image,options):await cloudVision(image,{...options,provider,maxTokens:2048,onProviderChange:p=>onProgress(pending.length,pending.length,`${p} से संदिग्ध बॉक्स जाँच रहे हैं`)});
     for(const cell of reply.cells){samples[cell.id]={...mergeDailySamples(samples[cell.id],{...cell,provider:reply.__source||provider,model:reply.__model||provider}),accuracyChecked:true};}
     pass.accuracyPages++;pass.accuracyBoxes+=page.length;pass.attemptedPages++;pass.completedPages++;
     pass.models=[...new Set([...pass.models,reply.__model||provider])];
     try{await snapshot(pass)}catch(e){onProgress(pending.length,pending.length,'Checkpoint नहीं सहेजा: '+e.message)}
    }catch(e){pass.errors.push(`संदिग्ध बॉक्स की जाँच: ${e.name==='AbortError'?'समय-सीमा पूरी हुई या scan रुकी।':e.message}`);break;}
   }
  }
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
 if(!pass.completedPages&&!previous)throw Error(pass.errors.join('\n')||'किसी meter box की OCR नहीं मिली।');
 const readings=checkedDailyReadings(jobs,samples,previous,meterContext,cal);
 const coverage=gridCoverage(jobs,samples,readings,pass),{attemptedIds,...summary}=pass;
 let result={...summary,readings,samples,meterContext,coverage,readingsComplete:coverage.reviewReadings===0,provider,offline:false,partial:incompleteGridResponse(coverage,pass.errors),totalMs:Date.now()-start,preprocessing:original?'original':`grayscale + ${contrast}% contrast`};
 const marked=jobs.filter(j=>samples[j.id]?.correctionNeeded).map(j=>j.id),remaining=GRID_SCAN_TIMEOUT_MS-(Date.now()-start);
 // Only visible correction marks trigger one bounded extra context pass.
 // Ordinary missing/low-confidence cells do not multiply whole-photo calls.
 if(!previous&&marked.length&&remaining>10000&&cal.alignment?.originalCanvas&&!signal?.aborted){
  try{result=await readDailyCorrections(cal,rows,{previous:result,provider,signal,onProgress,targetIds:marked,request,timeoutMs:Math.min(65000,remaining)})}
  catch(e){result={...result,errors:[...result.errors,'तीर/सुधार जाँच: '+e.message]};}
 }
 return {...result,partial:result.partial||!!result.errors?.length,totalMs:Date.now()-start};
}
