import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { connectMobile } from './mobile_cdp.mjs';

const cdp = await connectMobile();
try {
  const snapshot = await cdp.evaluate(`({url:location.href,title:document.title,native:window.Capacitor?.isNativePlatform?.(),plugins:Object.keys(window.Capacitor?.Plugins||{}),body:document.body.innerText.slice(0,2200),keyCount:JSON.parse(localStorage.getItem('gemini_api_keys')||'[]').length})`);
  console.log(JSON.stringify(snapshot, null, 2));
  if (!process.argv.includes('--probe')) process.exitCode = 0;
  else {
    let envText = '';
    try { envText = await readFile(new URL('../.env', import.meta.url), 'utf8'); } catch {}
    const envVal = (k) => (process.env[k] || envText.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1] || '').trim();
    const bundled = ['GEMINI_PRIMARY_KEY', 'GEMINI_SECONDARY_KEY', 'GEMINI_PREMIUM_KEY_2', 'GEMINI_PREMIUM_KEY_3', 'GEMINI_GENERAL_KEY_4', 'GEMINI_GENERAL_KEY_5'].map(envVal).filter(Boolean);
    const zenKey = envVal('OPENCODE_API_KEY_ADDITIONAL') || envVal('OPENCODE_API_KEY_BUNDLED');
    const report = await cdp.evaluate(`(async()=>{
      let saved=[];try{saved=JSON.parse(localStorage.getItem('gemini_api_keys')||'[]')}catch{}
      const keys=[...new Set([...saved,...${JSON.stringify(bundled)}])].filter(k=>typeof k==='string'&&k.trim());
      const out=[];
      const request=async(route,url,headers,data)=>{
        const t=Date.now();
        try {
          let r;
          if(route==='native')r=await Promise.race([
            window.Capacitor.nativePromise('CapacitorHttp','request',{url,method:'POST',headers,data,responseType:'text',connectTimeout:8000,readTimeout:15000}),
            new Promise((_,rej)=>setTimeout(()=>rej(Error('native 20s deadline')),20000))]);
          else {const res=await fetch(url,{method:'POST',headers,body:JSON.stringify(data),signal:AbortSignal.timeout(15000)});r={status:res.status,data:await res.text()};}
          const text=typeof r.data==='string'?r.data:JSON.stringify(r.data);
          return {route,status:r.status,ms:Date.now()-t,body:text.slice(0,450)};
        }catch(e){return {route,ms:Date.now()-t,error:e.message}}
      };
      for(let i=0;i<keys.length;i++) {
        const key=keys[i];
        const url='https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent';
        for(const route of ['native','fetch'])out.push({provider:'gemini-3.8-flash',keySlot:i+1,...await request(route,url,{'Content-Type':'application/json','x-goog-api-key':key},{contents:[{parts:[{text:'Reply OK'}]}],generationConfig:{maxOutputTokens:32,thinkingConfig:{thinkingLevel:'low'}}})});
      }
      const zkey=localStorage.getItem('mimo_api_key')||${JSON.stringify(zenKey)};
      for(const [model,path,data] of [
        ['mimo-v2.5-free','chat/completions',{model:'mimo-v2.5-free',messages:[{role:'user',content:'Reply OK'}],max_tokens:32}],
        ['muse-spark-1.3-contributor-free','responses',{model:'muse-spark-1.3-contributor-free',input:'Reply OK',max_output_tokens:32,reasoning:{effort:'xhigh'}}]
      ])out.push({provider:model,...await request('native','https://opencode.ai/inference/v1/'+path,{'Content-Type':'application/json',Authorization:'Bearer '+zkey},data)});
      return out;
    })()`, 230000);
    await mkdir(new URL('../verification/mobile-2026-10-13/', import.meta.url), { recursive: true });
    await writeFile(new URL('../verification/mobile-2026-10-13/provider-probe.json', import.meta.url), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
  }
} finally { cdp.close(); }
