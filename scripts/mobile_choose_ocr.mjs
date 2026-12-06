import {connectMobile} from './mobile_cdp.mjs';
import {execFileSync} from 'node:child_process';
const provider=process.argv[2];if(!['gemini','openrouter','groq','offline'].includes(provider))throw Error('Choose OCR provider');
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);const c=await connectMobile();
try{console.log(await c.evaluate(`(()=>{const s=document.querySelector('select[aria-label="OCR विकल्प"]');s.value=${JSON.stringify(provider)};s.dispatchEvent(new Event('change',{bubbles:true}));return {selected:s.value,options:[...s.options].map(o=>o.text)}})()`))}finally{c.close()}
