// A successful HTTP response is not necessarily a complete transcription.
// Recovery is deliberately bounded and only revisits absent/invalid output,
// never a plausible reading held by a station or meter consistency rule.
export const GRID_RECOVERY_MAX_PAGES = 2;
export const GRID_RECOVERY_PAGE_CELLS = 16;
export const GRID_SCAN_TIMEOUT_MS = 210000;
// A page whose answer was unusable is asked again once, after the other pages.
export const GRID_FAILED_PAGE_RETRIES = 2;

export function normalizeGridRaw(value) {
  if (typeof value === 'string') return {raw:value.trim(),rawType:'string'};
  if (value === null) return {raw:null,rawType:'null'};
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0
      && (!Number.isInteger(value) || Number.isSafeInteger(value))
      && /^\d+(?:\.\d+)?$/.test(String(value))) {
    // JSON numbers are already parsed: trailing zeros cannot be recovered.
    // Keep the type so Daily's literal decimal-place check can still flag it.
    return {raw:String(value),rawType:'number'};
  }
  return {raw:null,rawType:value === undefined ? 'missing' : typeof value,problem:'invalid-format'};
}

export function isMissingGridSample(sample) {
  if (!sample) return false; // A page never attempted is not a model omission.
  if (sample.correctionNeeded || ['duplicate-id','recheck-conflict'].includes(sample.problem)) return false;
  if (['missing-id','invalid-format'].includes(sample.problem)) return true;
  return sample.raw === null || sample.raw === '';
}

export function planMissingGridRecovery(jobs,samples,{attemptedIds,maxPages=GRID_RECOVERY_MAX_PAGES,pageCells=GRID_RECOVERY_PAGE_CELLS}={}) {
  const pending=jobs.filter(j=>(!attemptedIds||attemptedIds.has(j.id))&&isMissingGridSample(samples[j.id]));
  const pages=[];
  for(let offset=0;offset<pending.length&&pages.length<maxPages;offset+=pageCells)pages.push(pending.slice(offset,offset+pageCells));
  return {pages,pendingCount:pending.length};
}

export function gridCoverage(jobs,samples,readings,{attemptedIds=new Set(),recoveryPages=0,recoveredBoxes=0}={}) {
  const coverage={requestedBoxes:jobs.length,attemptedBoxes:0,respondedBoxes:0,missingResponseBoxes:0,
    unattemptedBoxes:0,unreadBoxes:0,formatIssueBoxes:0,numericJsonBoxes:0,
    totalReadings:readings.length,acceptedReadings:0,reviewReadings:0,estimatedReadings:0,
    recoveryPages,recoveredBoxes,automaticRecoveryRemainingBoxes:0};
  for(const job of jobs){
    const sample=samples[job.id];
    if(!attemptedIds.has(job.id)&&!sample){coverage.unattemptedBoxes++;continue;}
    coverage.attemptedBoxes++;
    if(!sample||sample.problem==='missing-id')coverage.missingResponseBoxes++;
    else{
      coverage.respondedBoxes++;
      if(['invalid-format','duplicate-id'].includes(sample.problem))coverage.formatIssueBoxes++;
      else if(sample.raw===null||sample.raw==='')coverage.unreadBoxes++;
    }
    if(sample?.rawType==='number')coverage.numericJsonBoxes++;
    if(isMissingGridSample(sample))coverage.automaticRecoveryRemainingBoxes++;
  }
  for(const reading of readings){
    if(reading.value!==''&&reading.value!==null&&reading.value!==undefined)coverage.acceptedReadings++;
    else coverage.reviewReadings++;
    if(reading.temperatureEstimate||reading.estimated===true)coverage.estimatedReadings++;
  }
  return coverage;
}

export function incompleteGridResponse(coverage,errors=[]) {
  return !!(errors.length||coverage.unattemptedBoxes||coverage.missingResponseBoxes||coverage.formatIssueBoxes);
}

// One initial pass, then at most two small recovery requests. Provider quota
// fallback belongs to cloudVision; do not multiply it with a second retry loop.
export async function runGridPages({jobs,pages,samples,send,merge,onProgress=()=>{},onCheckpoint,signal,previousModels=[],recoveryPageCells=GRID_RECOVERY_PAGE_CELLS,recoverMissing=()=>true}){
 const attemptedIds=new Set(),errors=[],models=new Set(previousModels);
 let completedPages=0,cachedPages=0,attemptedPages=0,recoveryPages=0,recoveredBoxes=0,done=0,stopped=false,retriedPages=0;
 const failedPages=[];
 const run=async(page,recovery,retry=false)=>{
  if(signal?.aborted)return false;
  for(const j of page)attemptedIds.add(j.id);
  attemptedPages++;
  try{
   const reply=await send(page,{recovery,index:attemptedPages});
   for(const cell of reply.cells){const old=samples[cell.id],next={...cell,provider:reply.__source,model:reply.__model};samples[cell.id]=merge(old,next);if(recovery&&isMissingGridSample(old)&&!isMissingGridSample(samples[cell.id]))recoveredBoxes++;}
   if(reply.__model)models.add(reply.__model);if(reply.__cacheHit)cachedPages++;
   completedPages++;if(recovery)recoveryPages++;
   return true;
  }catch(e){
   const message=e.name==='AbortError'?'Scan रद्द हुई या समय-सीमा पूरी हुई।':String(e.message);
   errors.push(message);
   // Cancelled, or no provider left: later pages would fail the same way.
   // Any other failure belongs to this page only — the sheet goes on.
   if(e.name==='AbortError'||e.terminal||signal?.aborted)stopped=true;
   else if(!recovery&&!retry)failedPages.push({page,message});
   return false;
  }finally{
   if(onCheckpoint)try{await onCheckpoint({attemptedIds:new Set(attemptedIds),errors:[...errors],models:[...models],completedPages,cachedPages,attemptedPages,recoveryPages,recoveredBoxes,retriedPages});}
   catch(e){onProgress(done,jobs.length,'Scan मिली, लेकिन सुरक्षित checkpoint नहीं बना: '+e.message);}
  }
 };
 for(const [i,page] of pages.entries()){
  onProgress(done,jobs.length,`भाग ${i+1}/${pages.length}`);
  if(await run(page,false)){done+=page.length;onProgress(done,jobs.length);}
  else if(stopped||signal?.aborted)break;
 }
 for(const [i,item] of failedPages.slice(0,GRID_FAILED_PAGE_RETRIES).entries()){
  if(stopped||signal?.aborted)break;
  onProgress(done,jobs.length,`अधूरा भाग दोबारा · ${i+1}/${Math.min(failedPages.length,GRID_FAILED_PAGE_RETRIES)}`);
  const at=errors.indexOf(item.message);if(at>=0)errors.splice(at,1);
  retriedPages++;
  if(await run(item.page,false,true)){done+=item.page.length;onProgress(done,jobs.length);}
 }
 if(!errors.length&&!signal?.aborted){
  const recovery=planMissingGridRecovery(jobs.filter(recoverMissing),samples,{attemptedIds,pageCells:recoveryPageCells});
  for(const [i,page] of recovery.pages.entries()){
   onProgress(done,jobs.length,`छूटे ${page.length} बॉक्स दोबारा · ${i+1}/${recovery.pages.length}`);
   if(!await run(page,true))break;
  }
 }
 if(signal?.aborted&&!errors.length)errors.push('Scan रद्द हुई या कुल समय-सीमा पूरी हुई।');
 return {attemptedIds,errors,models:[...models],completedPages,cachedPages,attemptedPages,recoveryPages,recoveredBoxes,retriedPages};
}
