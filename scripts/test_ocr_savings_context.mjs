import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {buildDailyMeterContext,checkDailyMeterContext,dailyContextPrompt,withDailyFormContext} from '../src/lib/dailyOcrContext.js';
import {createOcrPageCache} from '../src/lib/ocrPageCache.js';
import {parseCloudGridAnswer} from '../src/lib/cloudGridOcr.js';
const context=buildDailyMeterContext([{key:'tf'},{key:'f'},{key:'new'}],[{date:'11-10-2026',rows:{tf:{prev:'932.190',curr:932.2},f:{prev:123.4,curr:124.5}}}], '11-10-2026',{f:2});
assert.equal(context.tf.dp,3);assert.equal(context.f.dp,2);assert.equal(context.new.dp,null);assert.equal(context.tf.previous,'932.2');
let r=checkDailyMeterContext([{key:'tf',field:'prev',value:'932.200'},{key:'tf',field:'curr',value:'932944'}],context);
assert.equal(r[0].value,'932.200');assert.equal(r[1].value,'');assert.equal(r[1].suggested,'932944');
r=checkDailyMeterContext([{key:'tf',field:'prev',value:'932.193'},{key:'tf',field:'curr',value:'932.944'}],context);assert(r.every(v=>v.value===''&&v.status==='previous-day-mismatch'));
assert.match(dailyContextPrompt([{key:'tf'}],context),/decimal places=3/);
assert.equal(checkDailyMeterContext([{key:'tf',field:'curr',value:'964.6'}],context,{literal:true})[0].value,'');
assert.equal(checkDailyMeterContext([{key:'tf',field:'curr',value:'964.600'}],context,{literal:true})[0].value,'964.600');
assert.equal(checkDailyMeterContext([{key:'tf',field:'curr',value:'964.6'}],context)[0].value,'964.6');
// Precision comes from independent historical days. A high-precision typo,
// duplicate synchronization record, or selected/future day's OCR cannot train
// the current scan's expected decimals.
const meter=[{key:'a'}],record=(date,prev,curr)=>({date,rows:{a:{prev,curr}}});
const history=[
 record('29-09-2026','932.193','933.343'),
 record('28-09-2026','931.483','932.193'),
 record('27-09-2026','930.483','931.483000'),
 record('27-09-2026','930.483000','931.483000'),
 record('30-09-2026','933.343000','934.193000'),
 record('01-10-2026','934.193000','935.343000'),
 record('31-02-2026','930.123456','931.123456')
];
const snapshot=JSON.stringify(history),stable=buildDailyMeterContext(meter,history,'29-09-2026');
assert.equal(stable.a.dp,3,'One anomalous day cannot outweigh two supporting days');
assert.equal(stable.a.previous,'933.343');
assert.equal(stable.a.observations,8,'Selected/future/invalid dates excluded');
assert.equal(JSON.stringify(history),snapshot,'History never rewritten');
assert.equal(checkDailyMeterContext([{key:'a',field:'curr',value:'934.193'}],stable,{literal:true})[0].value,'934.193');
const absentDot=checkDailyMeterContext([{key:'a',field:'curr',value:'934193'}],stable,{literal:true})[0];
assert.equal(absentDot.value,'');assert.equal(absentDot.suggested,'934193','No invented decimal');
const supportedHigh=buildDailyMeterContext(meter,[
 record('29-09-2026','12.300',12.4),record('28-09-2026','12.200',12.3),
 record('27-09-2026','12.10','12.20'),record('26-09-2026','12.00','12.10')
],'29-09-2026');
assert.equal(supportedHigh.a.dp,3,'Highest precision supported on two days wins');
const oneDay=buildDailyMeterContext(meter,[record('29-09-2026','12.300',12.4),record('29-09-2026',12.3,12.4)],'29-09-2026');
assert.equal(oneDay.a.dp,3,'Single-day fallback preserves explicit trailing zeros');
const disagreement=buildDailyMeterContext(meter,[record('29-09-2026','12.30',12.4),record('28-09-2026','12.200',12.3)],'29-09-2026');
assert.equal(disagreement.a.dp,null,'Two unsupported precision choices remain unknown');
const gap=buildDailyMeterContext(meter,[record('01-09-2026',0,0),record('20-08-2026',0,'0')],'29-09-2026');
assert.equal(gap.a.dp,0);assert.equal(gap.a.previous,null);assert.equal(gap.a.pattern,null,'Gaps do not invent a previous value or growth pattern');
for(const records of [[],[record('30-09-2026','1.234','2.345')],[record('29-09-2026','','?')]]){
 const unknown=buildDailyMeterContext(meter,records,'29-09-2026').a;
 assert.equal(unknown.dp,null);assert.equal(unknown.previous,null);assert.equal(unknown.source,'unknown');
}
assert.equal(buildDailyMeterContext(meter,history,'invalid-date').a.dp,null);
assert.equal(buildDailyMeterContext(meter,history,'29-09-2026',{a:0}).a.dp,0,'Explicit integer setting wins');
assert.equal(buildDailyMeterContext(meter,[],'29-09-2026',{a:'6'}).a.dp,6,'Operator works without history');
assert.equal(buildDailyMeterContext(meter,history,'29-09-2026',{a:7}).a.dp,3,'Invalid override ignored');
const formContext=withDailyFormContext(stable,meter,{a:{prev:'934.343'}});
const formPrompt=dailyContextPrompt(meter,formContext);
assert.match(formPrompt,/form previous=934\.343/);assert(!formPrompt.includes('933.343'),'Prompt uses the same baseline as validation');
assert.match(dailyContextPrompt(meter,withDailyFormContext({},meter,{a:{prev:0}})),/form previous=0/);
const parsed=parseCloudGridAnswer({cells:[['x','49',.97],['y',null,0]]},[{id:'x'},{id:'y'}]);assert.equal(parsed.cells[0].raw,'49');assert.equal(parsed.cells[1].raw,null);
const mem=new Map(),storage={getItem:key=>mem.get(key),setItem:(key,v)=>mem.set(key,v)};let now=1000;
let cache=createOcrPageCache({storage,crypto:webcrypto,now:()=>now});const options={provider:'groq',prompt:'exact cells v1'};
const key=await cache.key('image',options);cache.set(key,{cells:[{id:'x',raw:'49'}],__source:'groq'});assert.equal(cache.get(key).cells[0].raw,'49');
const copy=cache.get(key);copy.cells[0].raw='wrong';assert.equal(cache.get(key).cells[0].raw,'49');
assert.equal(cache.get(await cache.key('changed pixels',options)),null);assert.equal(cache.get(await cache.key('image',{...options,prompt:'new decimal context'})),null);
assert.equal(cache.get(await cache.key('image',{...options,provider:'gemini'})),null);
cache=createOcrPageCache({storage,crypto:webcrypto,now:()=>now});assert(cache.get(key));now+=31*86400000;assert.equal(cache.get(key),null);
assert(![...mem.values()].join('').includes('changed pixels'));
console.log('PASS: prior-day decimal consensus, high-dp/duplicate/future guards, trailing zeros, unknown/gap/zero/override handling, consistent form baseline, previous-day mismatch review, exact photo/prompt/provider cache, persistence, clone safety and expiry.');
