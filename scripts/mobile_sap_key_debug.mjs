import {connectMobile} from './mobile_cdp.mjs';
const app=await connectMobile(),sap=await connectMobile({match:'https://dashboard.upptcl.org'});
try{
 console.log('app',await app.evaluate(`({keyLogs:document.body.innerText.split(String.fromCharCode(10)).filter(t=>/NATIVE_KEY|TCODE|T-Code|keyboard|Enter|F4|menu-item/.test(t)).slice(0,30)})`));
 console.log('sap',await sap.evaluate(`({title:document.title,code:document.getElementById('ToolbarOkCode')?.value,active:document.activeElement?.id,inputs:[...document.querySelectorAll('input')].filter(e=>e.type!=='hidden').map(e=>({id:e.id,title:e.title,value:e.id==='ToolbarOkCode'?e.value:''})),guard:window.__KAURIRAM_AUTO__})`));
 // Only focus and send Enter in the navigation field; never execute upload.
 if(!process.argv.includes('--set-native'))await sap.evaluate(`(()=>{const i=document.getElementById('ToolbarOkCode');i.value='/nZPM_MEASPOINT_COUNT';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));i.focus()})()`);
 console.log('native',await app.evaluate(`window.Capacitor.nativePromise('InAppBrowser','sendSapKey',${JSON.stringify(process.argv.includes('--set-native')?{key:'Enter',fieldId:'ToolbarOkCode',value:'/nZPM_MEASPOINT_COUNT'}:{key:'Enter'})})`));
 await new Promise(r=>setTimeout(r,2000));console.log('after',await sap.evaluate(`({title:document.title,active:document.activeElement?.id,code:document.getElementById('ToolbarOkCode')?.value})`));
}finally{app.close();sap.close()}
