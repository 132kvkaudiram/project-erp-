import {connectMobile} from './mobile_cdp.mjs';
const c=await connectMobile({match:'https://dashboard.upptcl.org'});
try{
 console.log(await c.evaluate(`({title:document.title,frameCount:document.querySelectorAll('iframe').length,okCode:!!document.getElementById('ToolbarOkCode')})`));
 await c.evaluate(`(()=>{const i=document.getElementById('ToolbarOkCode');i.value='/nZPM_MEASPOINT_COUNT';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));i.focus()})()`);
 await c.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});
 await c.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});
 await new Promise(r=>setTimeout(r,10000));
 console.log(await c.evaluate(`({title:document.title,body:document.body.innerText.slice(0,950),inputs:[...document.querySelectorAll('input')].filter(i=>i.type!=='hidden').map(i=>({id:i.id,title:i.title,name:i.name}))})`));
}finally{c.close()}
