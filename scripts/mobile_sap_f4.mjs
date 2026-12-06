import {connectMobile} from './mobile_cdp.mjs';
import {writeFile} from 'node:fs/promises';
const c=await connectMobile({match:'https://dashboard.upptcl.org'});
try{
 console.log(await c.evaluate(`({title:document.title,inputs:[...document.querySelectorAll('input')].map(i=>({id:i.id,type:i.type,title:i.title,name:i.name})).filter(i=>i.type!=='hidden').slice(0,12),files:document.querySelectorAll('input[type=file]').length})`));
 await c.evaluate(`(()=>{const i=document.querySelector('input[name="InputField"][title*="Local file"]')||[...document.querySelectorAll('input[name="InputField"]')].find(i=>/file|local/i.test(i.title));if(!i)throw Error('File path field missing');i.focus();return i.id})()`);
 await c.send('Input.dispatchKeyEvent',{type:'keyDown',key:'F4',code:'F4',windowsVirtualKeyCode:115,nativeVirtualKeyCode:115});
 await c.send('Input.dispatchKeyEvent',{type:'keyUp',key:'F4',code:'F4',windowsVirtualKeyCode:115,nativeVirtualKeyCode:115});
 await new Promise(r=>setTimeout(r,3000));
 const state=await c.evaluate(`({title:document.title,files:document.querySelectorAll('input[type=file]').length,body:document.body.innerText.slice(0,4000)})`);
 await writeFile('verification/mobile-keys-1.3.48/sap-f4.json',JSON.stringify(state,null,2));console.log(state);
}finally{c.close()}
