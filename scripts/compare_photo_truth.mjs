// Read-only comparison against manually checked station photo values.
// Usage: node scripts/compare_photo_truth.mjs reference.json clean|peak scan-report.json [out.json]
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {referenceColumn} from '../src/lib/offlineGrid.js';

const [,,referenceFile,caseName,reportFile,out]=process.argv;
const truth=JSON.parse(await readFile(referenceFile,'utf8'))[caseName];
const report=JSON.parse(await readFile(reportFile,'utf8'));
assert(truth&&Array.isArray(report.result?.readings),'A labelled photo and completed scan are required');
const results=[];
for(const [hour,fields] of Object.entries(truth.hours))for(const [key,expected] of Object.entries(fields)){
 const reading=report.result.readings.find(r=>String(r.hour)===hour&&r.key===key);
 const col=referenceColumn(key,'Y');
 const literal=reading?.evidence?.find(e=>e.col===col&&e.text!==''&&!e.problem);
 const estimate=!!(reading?.temperatureEstimate||reading?.mvaEstimate||reading?.powerEstimate||reading?.estimatedCols?.includes(col));
 const value=reading?.value===''?'':reading?.phaseValues?.[col]??reading?.value;
 const actual=value===undefined||value===''?null:Number(value);
 const state=actual===null?'review':estimate?'estimated':actual===expected?'exact':'mismatch';
 const withinPhaseTolerance=state==='mismatch'&&(/^CUR_/.test(key)||key==='V132')&&Math.abs(actual-expected)<=1;
 results.push({hour:Number(hour),key,expected,actual,state,withinPhaseTolerance,status:reading?.status??'missing',evidence:literal?.text??'',anchor:reading?.anchorCol});
}
const counts=results.reduce((n,r)=>(n[r.state]=(n[r.state]||0)+1,n),{});
const target=truth.target?report.result.readings.find(r=>r.hour===truth.target.hour&&r.key===truth.target.key):undefined;
const summary={caseName,checks:results.length,counts,mismatches:results.filter(r=>r.state==='mismatch'),held:results.filter(r=>r.state==='review'),target:target&&{hour:target.hour,key:target.key,value:target.value,phaseValues:target.phaseValues,estimatedCols:target.estimatedCols,status:target.status,evidence:target.evidence?.map(({col,text,confidence,problem,previousRaw,latestRaw})=>({col,text,confidence,problem,previousRaw,latestRaw}))},comparison:results};
if(out)await writeFile(out,JSON.stringify(summary,null,2));
console.log(JSON.stringify({...summary,comparison:undefined},null,2));
