import {connectMobile} from './mobile_cdp.mjs';
import fs from 'node:fs/promises';
const app=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));let sap;
try{
 await app.evaluate(`window.Capacitor.nativePromise('InAppBrowser','openWebView',{url:'https://dashboard.upptcl.org:8041/sap/bc/gui/sap/its/webgui?sap-client=300&sap-language=EN',toolbarType:'navigation',isPresentAfterPageLoad:false,ignoreUntrustedSSLError:true})`);
 await pause(5000);sap=await connectMobile({match:'https://dashboard.upptcl.org'});
 const before=await sap.evaluate(`({title:document.title,command:!!document.getElementById('ToolbarOkCode')})`);if(!before.command)throw Error('SAP command screen not ready');
 const sent=await app.evaluate(`window.Capacitor.nativePromise('InAppBrowser','sendSapKey',{key:'Enter',fieldId:'ToolbarOkCode',value:'/nex'})`);await pause(7000);
 const after=await sap.evaluate(`({title:document.title,text:document.body.innerText.slice(0,1500),login:!!document.querySelector('#sap-password'),command:!!document.getElementById('ToolbarOkCode'),url:location.origin+location.pathname})`);
 console.log({before,sent,after});await fs.writeFile('verification/mobile-keys-1.3.80/005162713722563C/logout-probe.json',JSON.stringify({before,sent,after},null,2));
}finally{sap?.close();app.close()}
