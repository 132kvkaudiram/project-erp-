import {connectMobile} from './mobile_cdp.mjs';
import {writeFile} from 'node:fs/promises';
const c=await connectMobile({match:'https://dashboard.upptcl.org'});
try{
 const state=await c.evaluate(`({title:document.title,body:document.body.innerText,radios:[...document.querySelectorAll('[role=radio],input[type=radio]')].map(e=>({id:e.id,label:e.innerText||e.title,checked:e.checked,aria:e.getAttribute('aria-checked')})),inputs:[...document.querySelectorAll('input[name=InputField]')].map(e=>({id:e.id,title:e.title,value:e.value})),driver:window.__kr_webgui_auto||null})`);
 await writeFile('verification/mobile-keys-1.3.48/sap-final-inspect.json',JSON.stringify(state,null,2));
 console.log(JSON.stringify({...state,body:state.body.slice(0,2500),driver:state.driver?Object.keys(state.driver):null},null,2));
}finally{c.close()}
