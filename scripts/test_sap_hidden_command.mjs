// Regression for the real mobile SAP toolbar: input exists but its wrapper
// has display:none. Native Enter must not be sent until the field is visible.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {buildDriverCode} from '../src/lib/sapWebguiAuto.js';
let now=20000,tick;const events=[],style=()=>({display:'none',setProperty(k,v){this[k]=v}}),wrapper={style:style()},outer={style:style()};
const field={id:'ToolbarOkCode',parentElement:wrapper,value:'',dispatchEvent(){},focus(){},getBoundingClientRect(){return {width:wrapper.style.display==='inline-flex'&&outer.style.display==='inline-flex'?150:0,height:26}}};
const els={ToolbarOkCode:field,'ToolbarOkCode-tr':outer};
const doc={title:'SAP Easy Access',getElementById:id=>els[id]||null,querySelector:()=>null,querySelectorAll:()=>[],createElement:()=>({style:{},appendChild(){}}),body:{innerText:'SAP Easy Access',appendChild(){}},documentElement:{appendChild(){}}};
const storage={getItem:()=>null,setItem(){}},win={mobileApp:{postMessage:m=>events.push(m.detail)},sessionStorage:storage,location:{href:'https://dashboard.upptcl.org:8041/sap/bc/gui/sap/its/webgui'}};
const code=buildDriverCode({filename:'reviewed.txt',text:'header',user:'',pass:'',runId:'hidden-test',navtcode:'ZPM_MEASPOINT_COUNT',nativeKeys:true,sessionReset:false});
vm.runInNewContext(code,{window:win,document:doc,location:win.location,sessionStorage:storage,Date:{now:()=>now},setInterval:fn=>(tick=fn,1),clearInterval(){},setTimeout(){},clearTimeout(){},Event:class{},MouseEvent:class{}});
now+=9000;tick();
assert.equal(wrapper.style.display,'inline-flex');assert.equal(field.value,'/nZPM_MEASPOINT_COUNT');
assert.equal(outer.style.display,'inline-flex');
const key=events.find(e=>e.stage==='NATIVE_KEY');assert.equal(key.detail.fieldId,'ToolbarOkCode');assert.equal(key.detail.value,'/nZPM_MEASPOINT_COUNT');assert(!events.some(e=>e.stage==='EXEC'));
console.log('Hidden mobile SAP command revealed before native Enter; navigation never presses upload Execute.');
