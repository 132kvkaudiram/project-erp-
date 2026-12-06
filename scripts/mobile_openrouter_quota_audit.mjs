// Read-only quota metadata through the installed APK. No inference or SAP call.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {connectMobile} from './mobile_cdp.mjs';

// Bound connection setup as well as native HTTP; an inactive WebView may not answer.
const watchdog=setTimeout(()=>{console.error('Read-only phone quota audit exceeded 55 seconds; quota status unconfirmed.');process.exit(1)},55000);
watchdog.unref();

const env=await readFile('.env','utf8');
const bundledKey=env.match(/^OPENROUTER_API_KEY=(.*)$/m)?.[1]?.trim();
if(!bundledKey)throw Error('Station OpenRouter configuration missing');
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8',timeout:10000}).trim();
if(!pid)throw Error('Open the station APK first');
execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`],{timeout:10000});
const c=await connectMobile();
try {
  const response=await c.evaluate(`(async()=>{
    const stored=await window.Capacitor.nativePromise('Preferences','get',{key:'openrouter_api_key'});
    const key=stored.value||${JSON.stringify(bundledKey)};
    const r=await window.Capacitor.nativePromise('CapacitorHttp','request',{
      url:'https://openrouter.ai/api/v1/key',method:'GET',
      headers:{Authorization:'Bearer '+key},responseType:'text',connectTimeout:10000,readTimeout:20000
    });
    const body=typeof r.data==='string'?JSON.parse(r.data):r.data;
    const d=body.data||{};
    return {status:r.status,error:body.error?.message,keySource:stored.value?'phone preference':'station configuration',
      account:{is_free_tier:d.is_free_tier,limit:d.limit,limit_remaining:d.limit_remaining,
        usage_daily:d.usage_daily,free_model_daily_requests:d.free_model_daily_requests,
        effective_budget:d.effective_budget?{scope:d.effective_budget.scope,remaining_usd:d.effective_budget.remaining_usd,resets_at:d.effective_budget.resets_at}:null}};
  })()`,35000);
  const report={at:new Date().toISOString(),transport:'Installed Android APK native HTTP',inferenceRequests:0,sapUploads:0,...response};
  await mkdir('verification/openrouter-quota-2026-10-14',{recursive:true});
  await writeFile('verification/openrouter-quota-2026-10-14/phone-account.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
}finally{c.close();clearTimeout(watchdog)}
