import assert from 'node:assert/strict';
import {buildOutageEntryXml,fetchOpenOutages,parseOpenOutageList,matchOpenOutage,_setHttpForTests,_resetHttpForTests} from '../src/lib/appsavyPush.js';
const a={feederId:'unwal',feederName:'Unwal',faultType:'ufr',startTime:'17:40',endTime:'17:45',durationMins:5},b={...a,feederId:'gajpur',feederName:'Gajpur'},session={mobileNo:'test',token:'test'};
const {xml}=await buildOutageEntryXml(a,'2026-10-12',session,[a,b]);
assert.equal((xml.match(/ID="31761" VALUE="Y"/g)||[]).length,2);
await assert.rejects(buildOutageEntryXml(a,'2026-10-12',session,[a,{...a,startTime:'18:00'}]));
const missing='<RESULT><RESULTS><Rowset><DATA_ID>55555</DATA_ID><ENTRYDATE>07-11-2026 10:00:00</ENTRYDATE><FEEDER>33 KV UNWAL</FEEDER></Rowset></RESULTS></RESULT>';
const rows=parseOpenOutageList(missing);assert.equal(rows[0].eventTimeKnown,false);assert.equal(matchOpenOutage(rows,a,'2026-11-07'),null);
try{
 for(const [body,expected] of [['<html>login</html>',false],['<RESULT><RESULTS/></RESULT>',true],[missing,true],[missing.replace('</RESULTS>','<Rowset><ID>malformed</ID></Rowset></RESULTS>'),false],['{"Status":"0","Message":"Session expired"}',false]]){
  _setHttpForTests(async()=>({ok:true,status:200,text:body,headers:{}}));assert.equal((await fetchOpenOutages(session)).ok,expected,body);
 }
}finally{_resetHttpForTests()}
console.log('AppSavy grouped XML: 2 active feeders; exact matches; incomplete/login list cannot confirm a restoration.');
