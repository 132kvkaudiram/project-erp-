// Drive the installed Android APK's real React handlers and native plugins.
// The PC only supplies the user's image bytes; image processing and API calls
// take place inside the phone WebView, with its existing keys/network.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { connectMobile } from './mobile_cdp.mjs';
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();
if(!pid)throw Error('Start the installed APK first');
execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const action=process.argv[2]||'snapshot';
const version=JSON.parse(await readFile('package.json','utf8')).version;
const outDir=`verification/mobile-keys-${version}`;
await mkdir(outDir,{recursive:true});
const c=await connectMobile();
const evalApp=expr=>c.evaluate(expr,60000);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const buttons=()=>evalApp(`({buttons:[...document.querySelectorAll('button')].map(b=>({text:b.innerText,disabled:b.disabled})).filter(b=>b.text.length<150),files:[...document.querySelectorAll('input[type=file]')].map(i=>({accept:i.accept})),body:document.body.innerText.slice(0,600)})`);
const click=async(text)=>evalApp(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(text)}));if(!b)throw Error('Missing button: '+${JSON.stringify(text)});if(b.disabled)throw Error('Disabled button');b.click();return b.innerText})()`);
async function navigate(tab) {
  await evalApp(`window.Capacitor.nativePromise('InAppBrowser','close',{}).catch(()=>null)`);
  await click('☰');await pause(100);
  await click(tab);await pause(500);
}
async function screenshot(name, conn=c) {
  const r=await conn.send('Page.captureScreenshot');
  await writeFile(`${outDir}/${name}.png`,Buffer.from(r.data,'base64'));
}
try {
  if(action==='snapshot')console.log(await buttons());
  else if(action==='webgui') {
    await navigate('Upload to ERP');
    console.log({screen:'Upload to ERP'});
    const started=Date.now();
    await click('WebGUI खोलें');
    let sap;
    for(let i=0;i<20;i++) {
      const targets=await(await fetch('http://127.0.0.1:9223/json')).json();
      sap=targets.find(t=>t.url.includes('dashboard.upptcl.org'));
      if(sap)break;await pause(500);
    }
    if(!sap)throw Error('WebGUI button did not create a SAP WebView');
    const s=await connectMobile({match:'https://dashboard.upptcl.org'});
    try {
      let state;
      for(let i=0;i<60;i++) {
        try { state=await s.evaluate(`({title:document.title,url:location.href,login:!!document.getElementById('sap-user'),body:document.body?.innerText.slice(0,250)||''})`); }
        catch { state={login:false}; }
        if(state.login||/SAP Easy Access|Program for Measuring|Display logs/i.test(state.title||''))break;await pause(500);
      }
      const r={...state,ms:Date.now()-started};
      await writeFile(`${outDir}/webgui-result.json`,JSON.stringify(r,null,2));
      await screenshot('webgui-after',s);console.log(r);
      if(!state.login&&!/SAP Easy Access|Program for Measuring|Display logs/i.test(state.title||''))process.exitCode=1;
    }finally{s.close()}
  } else if(['erp','daily','supply'].includes(action)) {
    await navigate({erp:'Upload to ERP',daily:'Daily Energy',supply:'Supply Position'}[action]);
    const image=await readFile('C:/Users/Sandeep/Downloads/IMG_20261013_174816_1.jpg');
    const before=await evalApp(`JSON.parse(localStorage.getItem('kauriram_ocr_issues')||'[]').length`);
    // Populate the APK's own image input and dispatch its real onChange.
    await evalApp(`(()=>{
      const input=[...document.querySelectorAll('input[type=file]')].find(i=>i.accept.includes('image'));
      if(!input)throw Error('image input missing');
      const bytes=Uint8Array.from(atob(${JSON.stringify(image.toString('base64'))}),c=>c.charCodeAt(0));
      const dt=new DataTransfer();dt.items.add(new File([bytes],'IMG_20261013_174816_1.jpg',{type:'image/jpeg'}));
      input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true;
    })()`);
    let ready=false;
    for(let i=0;i<90;i++) {
      ready=await evalApp(`!![...document.querySelectorAll('button')].find(b=>b.innerText.includes('Use Cropped')&&!b.disabled)`);
      if(ready)break;await pause(500);
    }
    if(!ready)throw Error('crop did not become ready');
    await click('Full Photo');await pause(100);
    const start=Date.now();await click('Use Cropped');
    let state;
    for(let i=0;i<600;i++) {
      state=await evalApp(`(()=>{const text=document.body.innerText;return {tail:text.slice(-6500),busy:!!document.querySelector('.animate-spin'),issues:JSON.parse(localStorage.getItem('kauriram_ocr_issues')||'[]').slice(0,3),hasLoading:/तस्वीर पढ़|पहला भाग आमतौर|key-workers|OCR Trip.*पढ़ रहे/.test(text)}})()`);
      if(state.issues.length>before || state.issues.some(e=>new Date(e.at||e.timestamp||0).getTime()>=start))break;
      if(i>4&&!state.busy&&!state.hasLoading&&/Apply|लागू करें/.test(state.tail))break;
      // Read the newest telemetry entry even if the ring already has >3 entries.
      const newIssue=await evalApp(`JSON.parse(localStorage.getItem('kauriram_ocr_issues')||'[]').some(e=>new Date(e.at||0).getTime()>=${start})`);
      if(newIssue)break;await pause(500);
    }
    await pause(500);
    const result={action,ms:Date.now()-start,...await evalApp(`({body:document.body.innerText.slice(-8500),busy:!!document.querySelector('.animate-spin'),issues:JSON.parse(localStorage.getItem('kauriram_ocr_issues')||'[]').slice(0,3)})`)};
    await writeFile(`${outDir}/${action}-scan.json`,JSON.stringify(result,null,2));
    await screenshot(`${action}-scan`);
    console.log(JSON.stringify({action:result.action,ms:result.ms,busy:result.busy,issues:result.issues.map(e=>({stage:e.stage,message:e.message,appVersion:e.appVersion,at:e.at}))},null,2));
  } else throw Error('Unknown action');
}finally{c.close()}
