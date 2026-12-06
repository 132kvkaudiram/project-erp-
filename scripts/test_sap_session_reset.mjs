import assert from 'node:assert/strict';
import vm from 'node:vm';
import {buildDriverCode} from '../src/lib/sapWebguiAuto.js';
let now=20000;const map=new Map(),events=[];
const storage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
const code=buildDriverCode({filename:'reviewed.txt',text:'header',user:'',pass:'',runId:'reset-test',nativeKeys:true,sessionReset:true});
function page(body='SAP Easy Access',hasCommand=true){
 let tick;const field={id:'ToolbarOkCode',value:'',focus(){this.value=''},getBoundingClientRect(){return {width:150,height:26}}};
 const location={href:'https://dashboard.upptcl.org:8041/sap/bc/gui/sap/its/webgui'};
 const doc={title:body,getElementById:id=>id==='ToolbarOkCode'&&hasCommand?field:null,querySelector:()=>null,querySelectorAll:()=>[],createElement:()=>({style:{},appendChild(){}}),body:{innerText:body,appendChild(){}},documentElement:{appendChild(){}}};
 const win={mobileApp:{postMessage:m=>events.push(m.detail)},sessionStorage:storage,location};
 vm.runInNewContext(code,{window:win,document:doc,location,sessionStorage:storage,Date:{now:()=>now},setInterval:fn=>(tick=fn,1),clearInterval(){},setTimeout(){},clearTimeout(){},Event:class{},MouseEvent:class{}});
 return {tick,field,location,doc};
}
let p=page();p.tick();assert.equal(p.field.value,'/nex');assert(map.has('kr_reset_pending_reset-test'));assert(!map.has('kr_reset_reset-test'));
assert.equal(events.filter(e=>e.stage==='NATIVE_KEY').length,1);now+=5000;p.tick();assert.equal(events.filter(e=>e.stage==='NATIVE_KEY').length,1);
p=page('You have been logged off',false);p.tick();assert.equal(map.get('kr_reset_reset-test'),'1');assert(!map.has('kr_reset_pending_reset-test'));assert(events.some(e=>e.stage==='SESSION_RESET_DONE'));assert.equal(map.get('kr_backed_reset-test'),'1');assert(p.location.href.includes('kr_restart='),'same URL logout response must trigger a new GET');assert.equal(map.get('kr_reset_ack_reset-test'),'You have been logged off');assert(!events.some(e=>e.stage==='EXEC'));
map.clear();events.length=0;p=page();p.tick();now+=26000;p=page('SAP Easy Access');p.tick();assert(events.some(e=>e.stage==='SESSION_RESET_FAILED'));assert(!map.has('kr_reset_reset-test'));assert(!events.some(e=>e.stage==='EXEC'));assert.equal(events.filter(e=>e.stage==='NATIVE_KEY').length,1,'pending reset survives reload without resending logout');
console.log('PASS /nex sent once with focus-clearing toolbar; acknowledgement required; reload resumes; timeout blocks; no Execute before verified logout.');
