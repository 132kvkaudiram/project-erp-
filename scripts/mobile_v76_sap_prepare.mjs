// Real selected-phone WebGUI preparation. Execute is replaced with a hard test stop:
// no measurement document is created and no existing reading is resent.
import {connectMobile} from './mobile_cdp.mjs';
import {buildDriverCode} from '../src/lib/sapWebguiAuto.js';
import {locateSapUploadControls} from '../src/lib/sapUploadControls.js';
import {SAP_LOGIN_DEFAULTS} from '../src/lib/erpTemplate.js';
import fs from 'node:fs/promises';
const serial=process.argv[2];if(!serial)throw Error('Pass the authorized device serial (ADB forward must already target it)');
const version=JSON.parse(await fs.readFile('package.json','utf8')).version;
const out=`verification/mobile-keys-${version}/${serial}/sap-phone`;await fs.mkdir(out,{recursive:true});
const filename='LOGSHEET KAURIRAM PREPARATION ONLY.txt';
const app=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));let sap;const t0=Date.now(),report={device:serial,executeAllowed:false,measurementRecordsWritten:0,stages:[]};
try{
 const creds=await app.evaluate(`JSON.parse(localStorage.getItem('erp_sap_login')||'{}')`);
 const login={...SAP_LOGIN_DEFAULTS,...creds};
 const invalid=await app.evaluate(`window.Capacitor.nativePromise('InAppBrowser','stageSapUploadFile',{filename:'../invalid.txt',text:'test'}).then(()=>false).catch(e=>/Invalid SAP TXT file/.test(e.message))`);if(!invalid)throw Error('Native filename validation failed');report.filenameGuard=true;
 await app.evaluate(`window.Capacitor.nativePromise('InAppBrowser','stageSapUploadFile',{filename:${JSON.stringify(filename)},text:'PREPARATION ONLY - NOT FOR EXECUTION\\r\\n'})`);
 if(!process.argv.includes('--reuse'))await app.evaluate(`window.Capacitor.nativePromise('InAppBrowser','openWebView',{url:'https://dashboard.upptcl.org:8041/sap/bc/gui/sap/its/webgui?sap-client=300&sap-language=EN',toolbarType:'navigation',isPresentAfterPageLoad:false,ignoreUntrustedSSLError:true})`,15000);
 await pause(4000);sap=await connectMobile({match:'https://dashboard.upptcl.org'});await sap.send('Page.enable');
 const runId='prepare-'+Date.now();
 let code=buildDriverCode({filename,text:'PREPARATION ONLY - NOT FOR EXECUTION\r\n',user:login.user,pass:login.pass,client:'300',runId,navtcode:'ZPM_MEASPOINT_COUNT',sessionReset:true,nativeKeys:true,nativeFile:true});
 const a=code.indexOf('  function clickExecute()'),b=code.indexOf('  function tryOkCodeNav()',a);if(a<0||b<0)throw Error('Execute guard insertion failed');
 code=code.slice(0,a)+`  function clickExecute(){window.__krPrepared=true;post('TEST_READY',{});return false;}\n`+code.slice(b);
 const inject=async()=>sap.evaluate(`(()=>{if(window.__krTestSetup)return;window.__krTestSetup=true;window.__krTestMessages=[];window.mobileApp={postMessage:x=>__krTestMessages.push(x.detail)};${code};return true})()`);
 for(let n=0;n<85;n++){
  await inject().catch(()=>{});await pause(1500);
  const state=await sap.evaluate(`(()=>{const c=(${locateSapUploadControls.toString()})(document);return {title:document.title,login:!!document.querySelector('#sap-password'),variant:c.variant,ready:c.ready,prepared:!!window.__krPrepared,frameCount:document.querySelectorAll('iframe').length,mainFrameHasControls:c.ready,controls:Object.fromEntries(Object.entries(c).map(([k,v])=>[k,v?.tagName?{id:v.id,role:v.getAttribute('role'),ct:v.getAttribute('ct'),checked:v.getAttribute('aria-checked'),title:v.title}:v])),messages:(window.__krTestMessages||[]).splice(0)}})()`).catch(()=>null);
  if(!state)continue;
  for(const m of state.messages){
   if(m.stage==='NATIVE_KEY'){
    const args={key:m.detail.key,fieldId:m.detail.fieldId,value:m.detail.value};
    const result=await app.evaluate(`window.Capacitor.nativePromise('InAppBrowser','sendSapKey',${JSON.stringify(args)})`).catch(e=>({sent:false,error:e.message}));
    if(!result.sent)await sap.evaluate(`window.__KAURIRAM_NATIVE_KEY_FAILURE__?.(${JSON.stringify(args.key)},${JSON.stringify(args.fieldId)},${JSON.stringify(args.value)})`).catch(()=>{});
    report.stages.push({stage:'NATIVE_KEY',seconds:+((Date.now()-t0)/1000).toFixed(1),key:args.key,fieldId:args.fieldId,sent:result.sent,error:result.error,...(args.value==='/nex'?{logoutCommand:true}:{})});
   }else if(!m.detail?.hb)report.stages.push({stage:m.stage,seconds:+((Date.now()-t0)/1000).toFixed(1)});else report.lastHeartbeat=m.detail;
  }
  delete state.messages;report.last=state;
  if(report.stages.some(s=>s.stage==='SESSION_RESET_FAILED'))throw Error('SAP logout key could not be confirmed; no upload attempted');
  if(n%8===0)console.log({seconds:+((Date.now()-t0)/1000).toFixed(1),title:state.title,login:state.login,variant:state.variant,uploadReady:state.ready});
  if(state.title==='Open File')report.fileDialog=await sap.evaluate(`({body:document.body.innerText.slice(0,700),inputs:[...document.querySelectorAll('input')].map(e=>({id:e.id,type:e.type,files:e.files?.length})),choose:document.getElementById('UpDownDialogChoose')?.outerHTML,frames:[...document.querySelectorAll('iframe')].map(e=>({id:e.id,body:!!e.contentDocument?.body?.innerText}))})`);
  if(state.prepared){report.prepared=true;report.logoutAcknowledgement=await sap.evaluate(`sessionStorage.getItem('kr_reset_ack_'+${JSON.stringify(runId)})`);if(!report.logoutAcknowledgement)throw Error('Preparation completed without authoritative logout acknowledgement');const path=await sap.evaluate(`(${locateSapUploadControls.toString()})(document).path?.value`);if(!path?.endsWith(filename))throw Error('Server path does not match staged filename');report.serverPath=path;break;}
  if(n===25&&!state.ready){await fs.writeFile(`${out}/controls-observed.json`,JSON.stringify(await sap.evaluate(`({title:document.title,inputs:[...document.querySelectorAll('input')].map(i=>({id:i.id,type:i.type,title:i.title,name:i.name})),radios:[...document.querySelectorAll('[role=radio],[ct=RB]')].map(e=>({html:e.outerHTML.slice(0,1700)})),labels:[...document.querySelectorAll('span,label,button')].filter(e=>/^(Text|Measuring Point Reading|Background|Execute)/i.test(e.textContent?.trim()||'')).map(e=>e.outerHTML.slice(0,1700)).slice(0,30),frames:[...document.querySelectorAll('iframe')].map(f=>({id:f.id,name:f.name,body:!!f.contentDocument?.body?.innerText}))})`),null,2));}
 }
 if(!report.prepared)throw Error('Live SAP preparation did not complete; see controls observed');
 await fs.writeFile(`${out}/prepared.png`,Buffer.from((await sap.send('Page.captureScreenshot')).data,'base64'));
}catch(e){report.error=e.message;process.exitCode=1}
finally{
 // Close the test browser; its guarded driver cannot continue in the background.
 await app.evaluate(`window.Capacitor.nativePromise('InAppBrowser','close',{})`).catch(()=>{});
 await app.evaluate(`window.Capacitor.nativePromise('InAppBrowser','clearSapUploadFile',{})`).catch(()=>{});
 sap?.close();app.close();await fs.writeFile(`${out}/report.json`,JSON.stringify(report,null,2));console.log(report);
}
