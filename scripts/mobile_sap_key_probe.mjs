import {connectMobile} from './mobile_cdp.mjs';
import fs from 'node:fs/promises';
const app=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));let sap;
try{
 await app.evaluate(`window.Capacitor.nativePromise('InAppBrowser','openWebView',{url:'https://dashboard.upptcl.org:8041/sap/bc/gui/sap/its/webgui?sap-client=300&sap-language=EN',toolbarType:'navigation',isPresentAfterPageLoad:false,ignoreUntrustedSSLError:true})`);
 await pause(5000);sap=await connectMobile({match:'https://dashboard.upptcl.org'});
 console.log(await sap.evaluate(`(()=>{window.__keyProbe=[];['keydown','keyup','focusin','pointerdown'].forEach(t=>document.addEventListener(t,e=>__keyProbe.push({type:t,key:e.key,code:e.code,keyCode:e.keyCode,target:e.target.id,trusted:e.isTrusted}),true));return {title:document.title,active:document.activeElement?.id,path:!!document.getElementById('M0:46:::0:34'),viewport:{innerWidth,innerHeight,dpr:devicePixelRatio,visual:visualViewport&&{width:visualViewport.width,height:visualViewport.height,scale:visualViewport.scale,offsetLeft:visualViewport.offsetLeft,offsetTop:visualViewport.offsetTop}}}})()`));
 console.log(await app.evaluate(`window.Capacitor.nativePromise('InAppBrowser','sendSapKey',{key:'F4',fieldId:'M0:46:::0:34'})`));await pause(10000);
 const result=await sap.evaluate(`({title:document.title,active:document.activeElement?.id,events:window.__keyProbe,files:[...document.querySelectorAll('input[type=file]')].map(e=>e.id),text:document.body?.innerText?.slice(0,1000)})`);console.log(result);
 await fs.writeFile('verification/mobile-keys-1.3.79/005162713722563C/sap-key-probe.json',JSON.stringify(result,null,2));
}finally{sap?.close();app.close()}
