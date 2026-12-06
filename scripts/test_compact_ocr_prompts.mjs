import assert from 'node:assert/strict';
import {writeFileSync,mkdirSync} from 'node:fs';
import {compactGridPrompt,compactDailyGridPrompt,compactDailyPrompt,compactErpPrompt,compactRemarksPrompt} from '../src/lib/ocrCompactPrompts.js';
import {buildPrompt} from '../src/lib/ocr.js';
import {buildErpPrompt} from '../src/lib/erpOcr.js';
import {buildRemarksPrompt,normalizeRemarkEvents,feederCheatSheet} from '../src/lib/remarksParser.js';
import {DEFAULT_FEEDERS} from '../src/config/feeders.js';
import {SUPPLY_FEEDERS} from '../src/config/supplyFeeders.js';
import {ERP_CANONICAL_READINGS} from '../src/lib/erpTemplate.js';
const rows=[{id:'r2_curr',hour:2,key:'b',label:'Meter B — import',mf:2},{id:'r1_prev',hour:1,key:'a',label:'Meter A — export',mf:10}];
const p=compactDailyGridPrompt(rows,{a:{dp:3,previous:'10.125'},b:{dp:1,previous:'9.2'}});
assert.match(p,/r2=Meter B — import,MF=2,dp=1,yesterday=9.2/);
assert.match(p,/r1=Meter A — export,MF=10,dp=3,yesterday=10.125/);
assert(!p.includes('undefined'));assert(p.includes('never copy history'));
assert(p.includes('HANDWRITING:'));assert(p.includes('7/2/3'));assert(p.includes('8/3/0'));
const dual=compactDailyGridPrompt([rows[0]],{b:{dp:1,previous:'9.2',formPrevious:'9.3'}},{dualView:true});
assert(dual.includes('formPrevious=9.3'));assert(dual.includes('SAME ID'));assert(!dual.includes('_prev'));
const unknown=compactDailyGridPrompt(rows,{});assert.match(unknown,/dp=\?,yesterday=\?/);
const feeder=DEFAULT_FEEDERS[0],key=feeder.id+'::'+feeder.lines[0].dir;
assert(compactDailyPrompt([feeder],{[key]:{prev:10,curr:11}},{}).includes('SKIP'));
assert(compactDailyPrompt([feeder],{[key]:{prev:10,curr:''}},{}).includes('READ curr only'));
const grid=compactGridPrompt([{id:'h13_c15',key:'CUR_TF1'},{id:'h13_c16',key:'OIL_TF1'}]);
assert(grid.includes('h13_c15=CUR_TF1,h13_c16=OIL_TF1'));assert(grid.includes('never copy a neighbouring box'));
assert(grid.includes('HANDWRITING:'));assert(compactGridPrompt([{id:'x',key:'y'}],{dualView:true}).includes('SAME ID'));
assert(compactRemarksPrompt('test').includes('Hindi/English handwriting'));assert(compactRemarksPrompt('test').includes('do not duplicate'));
// Compact event envelope feeds the existing normalizer, including multi-feeder
// identity and restoration logic (no separate new interpretation layer).
const event={feederId:'gajpur',faultType:'oc',restorationEnd:'dist',startTime:'08:03',endTime:'08:13',durationMins:10,remark:'tried O/C held',isCapBank:false};
assert.equal(normalizeRemarkEvents({events:[event]}).events[0].durationMins,10);
const map=feederCheatSheet();
const pairs={daily:[buildPrompt(DEFAULT_FEEDERS,{}),compactDailyPrompt(DEFAULT_FEEDERS,{},{})],erp:[buildErpPrompt([13]),compactErpPrompt([13],ERP_CANONICAL_READINGS)],supply:[buildRemarksPrompt(),compactRemarksPrompt(map)]};
const metrics=Object.fromEntries(Object.entries(pairs).map(([key,[old,newText]])=>{
 assert(newText.length<old.length,`${key} must be smaller`);
 return [key,{previousChars:old.length,compactChars:newText.length,reductionPercent:Math.round(100*(1-newText.length/old.length))}];
}));
mkdirSync('verification/mobile-keys-1.3.60',{recursive:true});
writeFileSync('verification/mobile-keys-1.3.60/prompt-size-audit.json',JSON.stringify({metric:'characters, not exact token count',metrics},null,2));
console.log('PASS: station identity follows meter keys when rows reorder; unknown history stays unknown; SKIP/partial fields; ERP IDs; compact remarks normalization.',metrics);
