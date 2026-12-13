import {geminiVisionJson} from './ocr.js';
import {openRouterVision,groqVision,getGroqKey,getOpenRouterKey} from './alternativeOcr.js';
import {tokenHarborVision,getTokenHarborKey} from './tokenHarborOcr.js';
import {coarenaVision,euronVision,getCompatibleVisionKey} from './compatibleVisionOcr.js';
import {createProviderSession} from './ocrProviderPolicy.js';
import {createOcrPageCache} from './ocrPageCache.js';

const providerVision=createProviderSession({
  storage:typeof localStorage==='undefined'?null:localStorage,
  onStatus:()=>globalThis.window?.dispatchEvent(new Event('kauriram-ocr-quota-changed')),
  available:async provider=>['euron','coarena'].includes(provider)?!!await getCompatibleVisionKey(provider):provider==='tokenharbor'?!!await getTokenHarborKey():provider==='groq'?!!await getGroqKey():provider==='openrouter'?!!await getOpenRouterKey():true,
  readers:{
    gemini:(image,options)=>geminiVisionJson(image,{...options,modelChain:['gemini-3.8-flash'],maxOutputTokens:options.maxTokens||options.maxOutputTokens||4096}),
    openrouter:openRouterVision,
    groq:groqVision,
    tokenharbor:tokenHarborVision,
    euron:euronVision,
    coarena:coarenaVision,
  },
});
const cache=createOcrPageCache({storage:typeof localStorage==='undefined'?null:localStorage});
export async function cloudVision(image,options){
  if(options.signal?.aborted)throw new DOMException('Scan cancelled','AbortError');
  // Only labelled page parsers opt in; arbitrary chat output is not reused.
  // A restricted independent read must be fresh. Otherwise the page cache
  // could return the original provider even though fallback excludes it.
  // Do not let its result replace the ordinary page's cached answer either.
  const key=options.cachePage&&!options.excludeProviders?.length?await cache.key(image,options):null;
  const hit=key&&!options.bypassCache?cache.get(key):null;
  const complete=r=>!r?.cells||r.cells.every(c=>!c.problem&&c.raw!==null&&c.raw!=='');
  if(hit&&complete(hit)){if(options.signal?.aborted)throw new DOMException('Scan cancelled','AbortError');return {...hit,__cacheHit:true}}
  const result=await providerVision(image,options);
  if(key&&complete(result))cache.set(key,result);
  return {...result,__cacheHit:false};
}
cloudVision.status=providerVision.status;
