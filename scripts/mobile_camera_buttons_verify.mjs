import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version;
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const click=text=>c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(text)}));if(!b||b.disabled)throw Error('Missing '+${JSON.stringify(text)});b.click()})()`);
const evidence=[];
try{
 for(const section of ['Daily Energy','Supply Position','Upload to ERP']){
  await click('☰');await pause(100);await click(section);await pause(400);
  for(const source of ['camera','gallery']){
   await click('📷 फोटो चुनें');await pause(900);
   await c.evaluate(`document.querySelector('[data-photo-source="${source}"]').click()`);await pause(1400);
   const focus=execFileSync('adb',['shell','dumpsys','activity','activities'],{encoding:'utf8',maxBuffer:8*1024*1024}).split('\n').filter(l=>/mResumedActivity|topResumedActivity/.test(l)).join('\n');
   assert(!focus.includes('com.kauriram.energy/.MainActivity'),`${section} ${source} did not open`);
   assert(/camera|photopicker|picker|photo|documentsui/i.test(focus),focus);
   evidence.push({section,source,opened:true,focus:focus.trim()});
   execFileSync('adb',['shell','input','keyevent','4']);await pause(600);
  }
 }
 await writeFile(`verification/mobile-keys-${version}/camera-buttons-phone.json`,JSON.stringify({version,evidence,capturedPhoto:false,uploaded:false},null,2));console.log(evidence);
}finally{c.close()}
