import assert from 'node:assert/strict';
import {threePhasePower,transformerPowerChecks,reviewTransformerPowerFromCurrent,reviewImpossibleMwOverMva} from '../src/lib/transformerPower.js';
assert(Math.abs(threePhasePower({kv:33,amps:60}).mva-3.42946059899)<1e-8);
const hv=threePhasePower({kv:132,amps:60,pf:.9});assert(Math.abs(hv.mva-13.7178423959)<1e-8);assert.equal(hv.mw,hv.mva*.9);
for(const opts of [{kv:'',amps:60},{kv:33,amps:''},{kv:33,amps:60,pf:1.1},{kv:33,amps:60,pf:0}])assert.equal(threePhasePower(opts),null);
assert.equal(threePhasePower({kv:33,amps:0}).mva,0);assert.equal(threePhasePower({kv:33,amps:60}).mw,null);
const raw=[{hour:1,key:'CUR_TF1',value:'60',phaseValues:{13:'59',14:'60',15:'61'}},{hour:1,key:'V33_TF1',value:'33'},{hour:1,key:'V132',value:'132'},{hour:1,key:'LOAD_TF1',value:'13.4'}],before=structuredClone(raw);
const lv=transformerPowerChecks(raw)[0];assert.equal(lv.side,'33');assert.equal(lv.amps,60);assert.equal(lv.stationMw,12);assert.equal(lv.sheetMva,'');assert(lv.warning);assert.deepEqual(raw,before);
assert.equal(transformerPowerChecks(raw,{side:'132'})[0].power.mva,hv.mva);
assert.equal(transformerPowerChecks([{...raw[0],phaseValues:{13:'60',15:'60'}},...raw.slice(1)])[0].power,null);
const candidate=transformerPowerChecks([...raw.slice(0,3),{hour:1,key:'LOAD_TF1',value:'',suggested:'134'}])[0];assert.deepEqual(candidate.decimalCandidates,[{value:13.4,raw:'134'}]);assert.equal(candidate.mw,null);
const checked=reviewTransformerPowerFromCurrent([
 {hour:17,key:'CUR_TF1',value:'52',status:'single',anchorCol:15},
 {hour:17,key:'LOAD_TF1',value:'56',status:'single'},
 {hour:17,key:'MVA_TF1',value:'1.2',status:'single'},
]);
const mw=checked.find(r=>r.key==='LOAD_TF1'),mva=checked.find(r=>r.key==='MVA_TF1');
assert.equal(mw.value,'');assert.equal(mw.suggested,'10.4');assert.equal(mw.photoCandidate,'56');assert.equal(mw.status,'transformer-power-current-review');
assert.equal(mva.value,'');assert.equal(mva.suggested,'10.6');assert.equal(mva.photoCandidate,'1.2');assert.equal(mva.mvaEstimate.amps,52);
const plausible=reviewTransformerPowerFromCurrent([{hour:17,key:'CUR_TF1',value:'52',status:'single',anchorCol:15},{hour:17,key:'LOAD_TF1',value:'11.2',status:'single'},{hour:17,key:'MVA_TF1',value:'12.2',status:'single'}]);
assert.equal(plausible[1].value,'11.2');assert.equal(plausible[2].value,'12.2');
const impossible=reviewImpossibleMwOverMva([
 {hour:9,key:'LOAD_TF1',value:'13.1',status:'single'},
 {hour:9,key:'MVA_TF1',value:'12.8',status:'single'},
]);
assert.equal(impossible[0].value,'');assert.equal(impossible[1].value,'');
assert.equal(impossible[0].suggested,'');assert.equal(impossible[0].status,'transformer-power-column-review');
assert.equal(impossible[0].photoCandidate,'13.1');assert.equal(impossible[1].photoCandidate,'12.8');
assert.match(impossible[0].reason,/MW.*MVA/);
const manualMismatch=reviewImpossibleMwOverMva([
 {hour:9,key:'LOAD_TF1',value:'13.1',status:'edited'},
 {hour:9,key:'MVA_TF1',value:'12.8',status:'single'},
]);
assert.equal(manualMismatch[0].value,'13.1');assert.equal(manualMismatch[1].value,'');
assert.equal(manualMismatch[1].status,'transformer-power-column-review');
const physicallyPlausible=reviewImpossibleMwOverMva([
 {hour:9,key:'LOAD_TF1',value:'12.1',status:'single'},
 {hour:9,key:'MVA_TF1',value:'12.8',status:'single'},
]);
assert.equal(physicallyPlausible[0].value,'12.1');assert.equal(physicallyPlausible[1].value,'12.8');
console.log('33/132 kV kept separate; MW needs measured PF; impossible MW > MVA is held for review; photo values are never silently changed.');
