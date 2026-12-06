import {connectMobile} from './mobile_cdp.mjs';
import {execFileSync} from 'node:child_process';
import {writeFile} from 'node:fs/promises';
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();
execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile();
try {
 const state=await c.evaluate(`(()=>{
  const snap=JSON.parse(localStorage.getItem('erp_last_scan_snap')||'null');
  const log=JSON.parse(localStorage.getItem('kauriram_scan_log')||'[]')[0];
  return {snap,log,buttons:[...document.querySelectorAll('button')].map(b=>({text:b.innerText,disabled:b.disabled})).filter(b=>/Auto-Upload|दोबारा|Date|तारी|जाँच/.test(b.text)),alerts:document.body.innerText.split(String.fromCharCode(10)).filter(t=>/तारी|sheet|फोटो|OCR|date mismatch/.test(t)).slice(0,15),availability:JSON.parse(localStorage.getItem('kauriram_gemini_availability_v1')||'[]')};
 })()`);
 await writeFile('verification/mobile-keys-1.3.48/erp-state.json',JSON.stringify(state,null,2));
 console.log(JSON.stringify({date:state.snap?.date,hours:state.snap?.hours,filledHours:Object.entries(state.snap?.grid||{}).filter(([,row])=>Object.values(row).some(c=>c?.v!==''&&c?.v!==null)).map(([h])=>h),log:state.log,buttons:state.buttons,alerts:state.alerts,availability:state.availability},null,2));
 if(process.argv.includes('--retry')){
  console.log(await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes('दोबारा पढ़ें')&&!b.disabled);if(!b)throw Error('missing retry');b.click();return {started:true,label:b.innerText}})()`));
 }
}finally{c.close()}
