import assert from 'node:assert/strict';
import {hasRecordedRestoration,pendingOutageFields,recordRestorationTime,filterAppSavyJobs} from '../src/lib/appsavyOutagePolicy.js';
import {pushEventDual,pushRestorationOnly,buildRestorationXml,_setHttpForTests,_resetHttpForTests} from '../src/lib/appsavyPush.js';
import {_setCacheForTests} from '../src/lib/appsavySessionVault.js';
import {addPending,getPending,setPendingRestorationTime,_clearForTests} from '../src/lib/appsavyPendingStore.js';
const memory=new Map();globalThis.localStorage={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k)};
const open={feederId:'unwal',feederName:'Unwal',faultType:'sd',startTime:'10:18',endTime:'24:00',endAssumedDayEnd:true,durationMins:822};
for(const ev of [open,{...open,endAssumedDayEnd:false},{...open,endTime:null},{...open,endTime:'25:00'}])assert(!hasRecordedRestoration(ev));
assert(hasRecordedRestoration({endTime:'11:15'}));assert(hasRecordedRestoration(recordRestorationTime(open,'00:00')));
assert.equal(pendingOutageFields(open).endTime,null);assert.equal(pendingOutageFields(open).accountingDurationMins,822);
const job={kind:'event',ev:open,scanDate:'2026-10-21'};
assert.equal(filterAppSavyJobs([job,job,{...job,ev:{isCapBank:true}},{kind:'restoration',item:{...open,id:'a'}}]).length,1);
let calls=[];
_setHttpForTests(async(method,url)=>{calls.push(url);if(/ValidateLoginDetails$/.test(url))return {ok:true,status:200,text:'{"Status":"1"}',headers:{}};
 if(/UploadSurveyDataNewA$/.test(url))return {ok:true,status:200,text:'{"Status":"1","Message":"saved"}',headers:{}};
 if(/GetRelationalDataA$/.test(url)&&!calls.some(c=>/UploadSurveyDataNewA$/.test(c)))return {ok:true,status:200,text:'<RESULT><RESULTS></RESULTS></RESULT>',headers:{}};
 if(/GetRelationalDataA$/.test(url))return {ok:true,status:200,text:'<RESULT><RESULTS><ROW><DATA_ID>480555</DATA_ID><ENTRYDATE>21-10-2026 10:18:00</ENTRYDATE><FEEDER>33 KV UNWAL</FEEDER></ROW></RESULTS></RESULT>',headers:{}};
 throw Error('Unexpected transport');});
try{
 await _setCacheForTests({mobileNo:'test-only',cookies:'test-session',token:'test-token'});
 const r=await pushEventDual(open,'2026-10-21');assert(r.outageSaved&&r.pendingRestoration&&!r.restorationSaved,JSON.stringify(r));assert.equal(calls.filter(u=>/UploadSurveyDataNewA$/.test(u)).length,1,'Only outage uploaded; no invented midnight restoration');
 calls=[];const pending=await pushRestorationOnly({...open,outageId:'480555',scanDate:'2026-10-21'});assert(pending.needsRestorationTime);assert.equal(calls.length,0);
 assert(!(await pushEventDual({isCapBank:true},'2026-10-21')).outageSaved);assert.equal(calls.length,0);
 await assert.rejects(buildRestorationXml(open,'2026-10-21',{},'480555'),/confirmed/);
 await _clearForTests();await addPending({...open,...pendingOutageFields(open),outageId:'480555',scanDate:'2026-10-21'});let item=(await getPending())[0];assert.equal(item.endTime,null);
 await setPendingRestorationTime(item.id,'11:23');item=(await getPending())[0];assert.equal(item.endTime,'11:23');assert(hasRecordedRestoration(item));assert.equal(item.accountingDurationMins,822);
 console.log('PASS open S/D sends one outage only, no restoration/wait; pending time required before network; actual time persists; capacitor and duplicate queue jobs filtered. All transport mocked, no live AppSavy write.');
}finally{_resetHttpForTests();await _clearForTests()}
