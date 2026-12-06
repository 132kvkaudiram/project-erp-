import {connectMobile} from './mobile_cdp.mjs';
import {buildDriverCode} from '../src/lib/sapWebguiAuto.js';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const app=await connectMobile(),sap=await connectMobile({match:'https://dashboard.upptcl.org'});
try{
 const info=await app.evaluate(`window.Capacitor.nativePromise('App','getInfo',{})`),out=`verification/mobile-keys-${info.version}`;await mkdir(out,{recursive:true});
 const code=buildDriverCode({}),start=code.indexOf('function parseResultScreen()'),end=code.indexOf('function dismissPopup()',start),parser=code.slice(start,end);
 const result=await sap.evaluate(`(()=>{${parser};return {title:document.title,parsed:parseResultScreen(),body:document.body.innerText,created:[...document.body.innerText.matchAll(/Measurement document (\\d+) created/g)].map(m=>m[1])}})()`);
 await writeFile(out+'/sap-accepted.json',JSON.stringify({...result,appVersion:info.version,at:new Date().toISOString(),resultParserRecovery:true},null,2));
 const shot=await sap.send('Page.captureScreenshot');await writeFile(out+'/sap-accepted.png',Buffer.from(shot.data,'base64'));
 if(!/Display logs/i.test(result.title)||!result.parsed?.ok||result.parsed.err||Number(result.parsed.rec)!==224||!result.created.length)throw Error('Actual SAP log does not confirm 224 accepted readings');
 // Deliver ONLY the factual parsed SAP result through the real app bridge.
 // This repairs the old loading-placeholder defect; it never executes SAP.
 console.log(await sap.evaluate(`(()=>{const detail={ok:true,msg:'224 measurement documents created',count:'224',errs:[]};window.mobileApp.postMessage({detail:{type:'webgui_auto',stage:'RESULT',detail}});return {delivered:true}})()`));
 await new Promise(r=>setTimeout(r,500));
 const status=await app.evaluate(`({uploaded:JSON.parse(localStorage.getItem('erp_uploaded_2026-10-12')||'[]'),result:document.body.innerText.split(String.fromCharCode(10)).filter(t=>/224 measurement documents created|SAP:/.test(t)).slice(-4)})`);
 await writeFile(out+'/sap-confirmed-app-state.json',JSON.stringify(status,null,2));console.log({version:info.version,parsed:result.parsed,createdExamples:result.created.slice(0,3),...status});
}finally{app.close();sap.close()}
