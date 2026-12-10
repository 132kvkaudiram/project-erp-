import assert from 'node:assert/strict';
import {applyErpValueGate,erpValueGateWarnings,assessErpShift} from '../src/lib/erpShiftGate.js';

const feeder=applyErpValueGate([{hour:9,key:'CUR_GOEL',value:'31',status:'single'}]);
assert.equal(feeder.readings[0].value,'');
assert.equal(feeder.readings[0].status,'current-limit-review');
assert.equal(feeder.readings[0].suggested,'31');
assert.equal(feeder.issues.length,1);
assert.match(erpValueGateWarnings(feeder.issues)[0],/CUR_GOEL/);

const shifted=applyErpValueGate([
 {hour:10,key:'LOAD_TF1',value:'18.2',status:'single'},
 {hour:10,key:'MVA_TF1',value:'8.9',status:'single'},
 {hour:10,key:'LOAD_TF2',value:'8.9',status:'single'},
 {hour:10,key:'MVA_TF2',value:'8.9',status:'single'},
]);
assert.equal(shifted.readings.find(c=>c.key==='LOAD_TF1').value,'');
assert.equal(shifted.readings.find(c=>c.key==='MVA_TF1').value,'');
assert(shifted.issues.some(c=>c.status==='transformer-power-column-review'));

const manual=applyErpValueGate([
 {hour:10,key:'LOAD_TF1',value:'18.2',status:'edited',operatorApproval:{at:1,value:'18.2'}},
 {hour:10,key:'MVA_TF1',value:'8.9',status:'edited',operatorApproval:{at:1,value:'8.9'}},
]);
assert.equal(manual.readings.every(c=>c.value!==''),true);

const row=(hour,key,value,extra={})=>({hour,key,value,...extra});
const clean=Array.from({length:2},(_,i)=>Object.entries({CUR_GOEL:'12',CUR_TEHSIL:'150',CUR_BASGAON:'180',CUR_UNVAL:'220',CUR_GAJPUR:'210',V132:'133',LOAD_TF1:'18.0',LOAD_TF2:'9.0',MVA_TF1:'19.0',MVA_TF2:'9.5'}).map(([key,value])=>row(i+8,key,value))).flat();
assert.deepEqual(assessErpShift(clean),{ok:true,errors:[],warnings:[]});
const shiftedFeeder=clean.map(c=>c.key==='CUR_GOEL'?{...c,value:'100'}:c);
assert(assessErpShift(shiftedFeeder).errors.some(i=>i.id==='feeder-block-shift'));
const oldCheckpoint=row(9,'CUR_GOEL','',{status:'current-limit-review',suggested:'31'});
assert(assessErpShift([oldCheckpoint]).errors.some(i=>i.id==='limit:9:CUR_GOEL'));
assert(assessErpShift([{...oldCheckpoint,operatorApproval:{value:'31'}}]).ok);
assert(assessErpShift([row(9,'CUR_GOEL','',{evidence:[{text:'12'},{text:'31'}]})]).errors.length===1);
assert(assessErpShift([row(9,'CUR_TFII','1,000')]).errors.some(i=>i.id==='limit:9:CUR_TFII'));
assert(assessErpShift([row(9,'V132','79')]).errors.some(i=>i.id==='v132:9'));
assert(assessErpShift([row(9,'LOAD_TF1','21.0'),row(9,'MVA_TF1','20.0')]).ok);
assert(assessErpShift([row(9,'LOAD_TF1','21.1'),row(9,'MVA_TF1','20.0')]).errors.some(i=>i.id==='mwmva:9:TF1'));
assert(assessErpShift([row(9,'MVA_TF1','32.0'),row(9,'MVA_TF2','10.0')]).warnings.some(i=>i.id==='tfdouble:9:MVA'));
assert(assessErpShift([row(9,'CUR_GOEL','',{suggested:'32',status:'mva-estimate-review',mvaEstimate:{}})]).ok);
assert(assessErpShift([row(9,'CUR_GOEL','29',{phaseValues:{32:'29',33:'999'},estimatedCols:[33]})]).ok);

console.log('ERP value gate: feeder limits, MW/MVA column shifts, and manual approvals verified.');
