import assert from 'node:assert/strict';
import {approveDailyReadings,dailyApprovalCandidate} from '../src/lib/dailyReadingApproval.js';
const readings=[
 {key:'a',field:'prev',value:'',suggested:'931.483',status:'previous-form-mismatch',reason:'old mismatch',evidence:[{text:'931.483'}]},
 {key:'a',field:'curr',value:'',suggested:'932.193',status:'correction-review',correction:{raw:'932.193',kind:'arrow'}},
 {key:'b',field:'prev',value:'0',suggested:'5',status:'single'},
 {key:'b',field:'curr',value:'8',suggested:'9',status:'edited'},
 {key:'c',field:'prev',value:'',suggested:'12',status:'edited'},
 {key:'c',field:'curr',value:'',suggested:'',status:'unread'},
 {key:'d',field:'curr',value:'',suggested:'467?',status:'weak'},
 {key:'d',field:'diff',value:'',suggested:'42',status:'weak'},
];
const original=structuredClone(readings),approved=approveDailyReadings(readings,{at:123});
assert.equal(approved[0].value,'931.483');assert.equal(approved[1].value,'932.193');assert.equal(approved[0].operatorApproval.originalStatus,'previous-form-mismatch');assert.equal(approved[1].operatorApproval.kind,'correction');
assert.strictEqual(approved[0].evidence,readings[0].evidence);assert.strictEqual(approved[1].correction,readings[1].correction);
for(let i=2;i<readings.length;i++)assert.strictEqual(approved[i],readings[i]);
assert.equal(dailyApprovalCandidate(readings[2]),'0');assert.equal(dailyApprovalCandidate(readings[4]),'');
assert.deepEqual(readings,original);assert.deepEqual(approveDailyReadings(approved,{at:999}),approved);
const one=approveDailyReadings(readings,{indices:[1],at:123});assert.strictEqual(one[0],readings[0]);assert.equal(one[1].value,'932.193');
console.log('PASS Daily explicit review: visible suggestions/correction/zero, decimal text retained, manual edits including empty preserved, no unread/difference/raw digit invention, idempotence and evidence unchanged.');
