// Station review thresholds, not automatic corrections or CT conversions.
export const ERP_CURRENT_HARD_LIMIT = 400;
export const ERP_FEEDER_CURRENT_LIMITS = Object.freeze({
 CUR_GOEL:30, CUR_TEHSIL:220, CUR_UNVAL:280, CUR_BASGAON:225, CUR_GAJPUR:250,
});
export function erpCurrentLimit(key,kind){
 return ERP_FEEDER_CURRENT_LIMITS[key] ?? (kind==='cur33'?ERP_CURRENT_HARD_LIMIT:null);
}
export function erpCurrentReviewReason(key,kind,value){
 const limit=erpCurrentLimit(key,kind),n=Number(value);
 if(limit===null||value===''||value==null||!Number.isFinite(n))return '';
 return n>limit?`${key}: ${n} A, जाँच सीमा ${limit} A। इसी घंटे के R/Y/B बॉक्स दोबारा जाँचें।${n>400?' 400 A से ऊपर TXT/अपलोड बंद है।':''}`:'';
}
export function assertErpCurrentLimit(grid,points,hours=Object.keys(grid||{})){
 const failures=[];
 for(const h of hours)for(const p of points){
  if(p.kind!=='cur33')continue;
  const c=grid?.[h]?.[p.key],v=c&&typeof c==='object'?c.v:c;
  const raw=String(v??'').trim().replace(/,/g,'').replace(/[०-९]/g,d=>'०१२३४५६७८९'.indexOf(d));
  if(raw!==''&&Number(raw)>ERP_CURRENT_HARD_LIMIT)failures.push(`${h}:00 · ${p.desc} (${p.key}) = ${raw} A`);
 }
 if(failures.length){const e=new Error('400 A से ऊपर 33 kV करंट है। TXT और SAP अपलोड रोक दिया गया। पहले सुधारें:\n'+failures.slice(0,12).join('\n'));e.code='ERP_CURRENT_OVER_400';e.cells=failures;throw e;}
}
