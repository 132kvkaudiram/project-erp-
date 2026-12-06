import {renderHandwritingBoxes} from './handwritingViews.js';

// Share the existing two-call repair budget with missing-cell recovery. Read
// only uncertain destinations, never repeat a full page or approve a conflict.
export function planDailyAccuracyReview(jobs,readings,samples,{maxPages=2}={}){
 const eligible=new Set(['numeric-zero-review','weak','meter-decimal-review','check-decimal-or-order','previous-form-mismatch','previous-day-mismatch','decimal-separator-review']);
 const pageLimit=Math.max(0,Math.min(2,Math.floor(Number(maxPages)||0)));
 const readingFor=j=>readings.find(r=>r.key===j.key&&r.field===j.field);
 const priority=j=>{
  const r=readingFor(j);
  if(r?.status==='numeric-zero-review')return 4;
  if(['check-decimal-or-order','previous-form-mismatch','previous-day-mismatch'].includes(r?.status))return 3;
  if(['meter-decimal-review','decimal-separator-review'].includes(r?.status))return 2;
  if(['outside-pattern','other-meter-match'].includes(r?.patternReview?.status))return 1;
  return 0;
 };
 const selected=jobs.filter(j=>{
  const r=readingFor(j),s=samples[j.id];
  return r&&!r.operatorApproval&&!r.correctionApproval&&!r.correctionNeeded&&!s?.correctionNeeded&&s&&!s.accuracyChecked&&!s.problem&&
   (eligible.has(r.status)||r.value!==''&&['outside-pattern','other-meter-match'].includes(r.patternReview?.status));
 }).sort((a,b)=>priority(b)-priority(a));
 const pages=[];for(let i=0;i<selected.length&&pages.length<pageLimit;i+=4)pages.push(selected.slice(i,i+4));
 return {pages,candidates:selected.length};
}

// Raw camera crop and gently enhanced rectified crop, each directly from the
// source. No enlargement of an already-resized tile and no synthetic strokes.
export function renderDailyAccuracyPage(cal,jobs,{contrast=20}={}){
 return renderHandwritingBoxes(cal,jobs,{contrast,width:520,height:'auto'});
}
