import { mkdir, writeFile } from 'node:fs/promises';
import { connectMobile } from './mobile_cdp.mjs';
const cdp = await connectMobile();
try {
  console.log(await cdp.evaluate(`({buttons:[...document.querySelectorAll('button')].map(b=>b.innerText).filter(t=>t.length<110),legacyKey:!!localStorage.getItem('gemini_api_key'),legacyEqualsBundled:localStorage.getItem('gemini_api_key')===null})`));
  if (process.argv.includes('--open')) {
    const r = await cdp.evaluate(`(async()=>{
      const t=Date.now();
      try {const value=await Promise.race([
        window.Capacitor.nativePromise('InAppBrowser','openWebView',{url:'https://dashboard.upptcl.org:8041/sap/bc/gui/sap/its/webgui?sap-client=300&sap-language=EN',toolbarType:'navigation',isPresentAfterPageLoad:false,ignoreUntrustedSSLError:true}),
        new Promise((_,rej)=>setTimeout(()=>rej(Error('openWebView 12s timeout')),12000))]);return {ok:true,ms:Date.now()-t,value}}
      catch(e){return {ok:false,ms:Date.now()-t,error:e.message}}
    })()`,15000);
    console.log(r);
    await new Promise(r=>setTimeout(r,4000));
    const targets=await(await fetch('http://127.0.0.1:9223/json')).json();
    console.log(targets.map(t=>({title:t.title,url:t.url})));
    const sap=targets.find(t=>t.url.includes('dashboard.upptcl.org'));
    if(sap) {
      const s = await connectMobile({match:'https://dashboard.upptcl.org'});
      try {
        console.log(await s.evaluate(`({title:document.title,body:document.body.innerText.slice(0,1200)})`));
        const img=await s.send('Page.captureScreenshot');
        await mkdir('verification/mobile-2026-10-13',{recursive:true});
        await writeFile('verification/mobile-2026-10-13/webgui-before.png',Buffer.from(img.data,'base64'));
      }finally{s.close()}
    }
  }
}finally{cdp.close()}
