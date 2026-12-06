import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { connectMobile } from './mobile_cdp.mjs';
const env=await readFile(new URL('../.env',import.meta.url),'utf8');
const names=['GEMINI_PRIMARY_KEY','GEMINI_PREMIUM_KEY_2','GEMINI_PREMIUM_KEY_3','GEMINI_GENERAL_KEY_4','GEMINI_GENERAL_KEY_5'];
const keys=names.map(name=>env.match(new RegExp('^'+name+'=(.*)$','m'))?.[1]?.trim()).filter(Boolean);
if(keys.length!==5)throw Error('Expected exactly 5 configured Gemini keys');
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();
execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile();
try {
  const report=await c.evaluate(`(async()=>{
    const keys=${JSON.stringify(keys)};const out=[];
    for(let i=0;i<keys.length;i++){
      const t=Date.now();try{
        const r=await Promise.race([
          window.Capacitor.nativePromise('CapacitorHttp','request',{
            url:'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',method:'POST',
            headers:{'Content-Type':'application/json','x-goog-api-key':keys[i]},
            data:{contents:[{parts:[{text:'Reply OK'}]}],generationConfig:{maxOutputTokens:32,thinkingConfig:{thinkingLevel:'low'}}},
            connectTimeout:8000,readTimeout:20000,responseType:'text'}),
          new Promise((_,j)=>setTimeout(()=>j(Error('native 25s deadline')),25000))]);
        const data=typeof r.data==='string'?JSON.parse(r.data):r.data;
        out.push({keySlot:i+1,claimedTier:i<3?'premium (owner)':'unspecified',route:'APK native',status:r.status,ms:Date.now()-t,at:new Date().toISOString(),response:data});
      }catch(e){out.push({keySlot:i+1,route:'APK native',ms:Date.now()-t,error:e.message})}
    }return out;
  })()`,140000);
  const scrubbed=JSON.stringify(report,null,2).replace(/AQ\.[A-Za-z0-9_-]+|sk-[A-Za-z0-9_-]+/g,'[REDACTED]');
  await mkdir('verification/mobile-keys-1.3.48',{recursive:true});
  await writeFile('verification/mobile-keys-1.3.48/gemini-full-errors.json',scrubbed);
  console.log(scrubbed);
}finally{c.close()}
