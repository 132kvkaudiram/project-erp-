import assert from 'node:assert/strict';
import {DEFAULT_FEEDERS} from '../src/config/feeders.js';
import {dailyOfflineRows,cropCalibratedGridBox} from '../src/lib/offlineGrid.js';
import {dailyAlignmentLayout,groupDailyAlignedRows} from '../src/lib/dailyGridAlignment.js';
import {makeDailyGridJobs} from '../src/lib/dailyGridOcr.js';
const rows=dailyOfflineRows(DEFAULT_FEEDERS),layout=dailyAlignmentLayout(rows);
assert.equal(rows.length,22);assert.equal(layout.physicalRows,25);assert.equal(layout.boundaries.length,23);
assert.deepEqual(layout.columnWeights,[1,1]);
for(let i=0;i<rows.length;i++)assert.equal(layout.boundaries[i+1]-layout.boundaries[i],layout.weights[i]);
const physicalYs=Array.from({length:26},(_,i)=>i*27),photo={};
const current=groupDailyAlignedRows({xs:[0,120,240],ys:physicalYs,canvas:{el:photo},w:240,h:675,manualGrid:true},rows);
assert.equal(current.ys.length,23);assert.equal(current.ys.at(-1),675);assert(current.preserveCellEdges);
const missing=[rows[2].key,rows[18].key];
const pair=groupDailyAlignedRows({xs:[0,120,240],ys:physicalYs,canvas:{el:photo},w:240,h:675,manualGrid:true},rows,missing);
assert.deepEqual(pair.dailyPreviousKeys,missing);
let draws=[];globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},drawImage(...args){draws.push(args);}})})};
const jobs=makeDailyGridJobs(pair,rows);assert.equal(jobs.length,44);assert.equal(jobs.filter(j=>j.field==='diff').length,0);
assert.deepEqual(jobs.filter(j=>j.field==='prev').map(j=>j.key),rows.map(r=>r.key));assert(pair.dailyReadBoth);
// The next meter starts AFTER the grouped spare row, never in its blank box.
for(let i=0;i<rows.length;i++){
 draws=[];cropCalibratedGridBox(current,0,i);
 assert.deepEqual(draws[0].slice(1,5),[0,physicalYs[layout.boundaries[i]],120,27*layout.weights[i]]);
}
assert.throws(()=>groupDailyAlignedRows({...pair,ys:[0,675]},rows,missing),/printed/);
const firstSpare=layout.weights.indexOf(2),spareStart=layout.boundaries[firstSpare];
const compressedYs=physicalYs.map((y,i)=>i===spareStart+2?physicalYs[spareStart]+27*1.59:y);
const compressedCal={...current,ys:compressedYs};
assert.throws(()=>groupDailyAlignedRows(compressedCal,rows,[],{enforceAuditRules:true}),e=>e.code==='DAILY_SPARE_ROW_MISMATCH'&&e.meterKeys.includes(rows[firstSpare].key));
const groupedSpare=groupDailyAlignedRows(compressedCal,rows);
const {assessGridReview}=await import('../src/lib/erpGridReview.js');
assert(assessGridReview(groupedSpare).warnings.some(i=>i.kind==='DAILY_SPARE_ROW_MISMATCH'));
assert(assessGridReview(groupedSpare).canConfirm);
assert(assessGridReview({...groupedSpare,ys:current.ys}).warnings.every(i=>i.kind!=='DAILY_SPARE_ROW_MISMATCH'),'Manual correction clears the warning');
console.log('PASS Daily aligned rows:25 physical boxes →22 stable meter IDs; both columns; all Previous/Present; zero Difference; whole-cell edge pixels preserved.');
