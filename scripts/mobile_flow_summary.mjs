// Read-only, compact phone diagnostics with credential/session data excluded.
import {connectMobile} from './mobile_cdp.mjs';
const c=await connectMobile();try{
 console.log(await c.evaluate(`(()=>{const log=JSON.parse(localStorage.getItem('kauriram_sap_auto_last')||'null');return {busy:[...document.querySelectorAll('button')].some(b=>b.innerText==='⏹ रोकें'),uploaded:JSON.parse(localStorage.getItem('erp_uploaded_2026-10-12')||'[]'),filename:log?.filename,events:log?.events?.filter(e=>!e.stage.includes('HEARTBEAT')&&!['EASY_ACCESS','UPLOAD_READY','RESULT_WAIT'].includes(e.stage)).slice(-22)}})()`));
 const targets=await(await fetch('http://127.0.0.1:9223/json')).json(),target=targets.find(t=>t.url.includes('dashboard.upptcl.org'));
 if(target){const s=await connectMobile({match:target.url});try{console.log(await s.evaluate(`({title:document.title,code:document.getElementById('ToolbarOkCode')?.value,active:document.activeElement?.id,body:(document.body?.innerText||'').split(String.fromCharCode(10)).filter(l=>/measurement document|Select upload file|Text.TAB|created|error/i.test(l)).slice(0,6)})`));}finally{s.close()}}
}finally{c.close()}
