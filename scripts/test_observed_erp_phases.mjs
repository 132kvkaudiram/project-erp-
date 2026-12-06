import assert from 'node:assert/strict';
import {canonicalFromGridReadings,chooseBoxReading} from '../src/lib/offlineGrid.js';
import {expandCanonicalGrid} from '../src/lib/erpOcr.js';
import {enforceCloneRules,buildErpText,parseErpText} from '../src/lib/erpTemplate.js';
const pick=chooseBoxReading([{text:'137',confidence:.91,col:7},{text:'138',confidence:.99,col:8},{text:'137',confidence:.95,col:9}],'V132');
assert.equal(pick.value,138);assert.equal(pick.anchorCol,8);assert.equal(pick.status,'phase-tolerance');
assert.equal(chooseBoxReading([{text:'37',confidence:.99},{text:'38',confidence:.95},{text:'37',confidence:.95}],'CUR_GAJPUR').status,'phase-tolerance');
assert.equal(chooseBoxReading([{text:'37',confidence:.99},{text:'39',confidence:.95}],'CUR_GAJPUR').status,'conflict');
const readings=[
 {hour:13,key:'CUR_GOLA',value:'79',phaseValues:{6:'79',4:'80',5:'78'}},
 {hour:13,key:'V132',value:'137',phaseValues:{7:'137',8:'138',9:'136'}},
 {hour:13,key:'LOAD_TF1',value:'11.3'},{hour:13,key:'LOAD_TF2',value:'5.6'},
];
const canonical=canonicalFromGridReadings(readings);
const grid=expandCanonicalGrid(canonical,{observedPhases:true});
assert.equal(grid[13].P01.v,'79');assert.equal(grid[13].P02.v,'80');assert.equal(grid[13].P04.v,'78');
assert.equal(grid[13].P13.v,'137');assert.equal(grid[13].P61.v,'138');assert.equal(grid[13].P62.v,'136');
for(let n=0;n<10;n++)assert.deepEqual(enforceCloneRules(grid).grid,grid);
assert.equal(enforceCloneRules(grid).grid[13].P17.v,'11.3'); // no forced 2×5.6
const values=Object.fromEntries(Object.entries(grid).map(([h,row])=>[h,Object.fromEntries(Object.entries(row).map(([k,c])=>[k,c.v]))]));
const text=buildErpText('2026-10-12',values,{hours:[13],sapLegacy:true}).text;
const roundTrip=parseErpText(text);assert.equal(roundTrip.grid[13].P02,'80');assert.equal(roundTrip.grid[13].P62,'136');
const missing=canonicalFromGridReadings([{hour:13,key:'CUR_GOLA',value:'79',phaseValues:{6:'79',5:'78'}}]);
const partial=expandCanonicalGrid(missing,{observedPhases:true});assert.equal(partial[13].P02.v,'');assert.equal(enforceCloneRules(partial).grid[13].P02.v,'');
console.log('Observed R/Y/B preserved into SAP text; clearest ±2 reference, unknown phase stays blank, repeated normalization never randomizes or doubles readings.');
