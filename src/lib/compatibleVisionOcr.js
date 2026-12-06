import {Preferences} from '@capacitor/preferences';
import {httpPost,detectImageMime,extractJson} from './ocr.js';
import {quotaRetryInfo} from './ocrProviderPolicy.js';

// Only the exact image-capable routes verified with the station's handwriting.
// A provider outage never silently substitutes a different model here.
export const COARENA_MODEL='gpt-6-luna';
export const EURON_MODEL='gpt-5.3-instant';
export const COMPATIBLE_VISION_CONFIG=Object.freeze({
 coarena:Object.freeze({label:'Coarena',model:COARENA_MODEL,endpoint:'https://coarena.ai/api/v1/chat/completions'}),
 euron:Object.freeze({label:'Euron',model:EURON_MODEL,endpoint:'https://api.euron.one/api/v1/euri/chat/completions'}),
});
function configFor(provider){
 const config=COMPATIBLE_VISION_CONFIG[provider];
 if(!config)throw Error('Unsupported compatible OCR provider');
 return config;
}
export async function getCompatibleVisionKey(provider){
 configFor(provider);
 const shared=typeof __KAURIRAM_OCR_KEYS__==='undefined'?'':__KAURIRAM_OCR_KEYS__[provider]||'';
 if(globalThis.window?.Capacitor?.isNativePlatform?.())return (await Preferences.get({key:`${provider}_api_key`})).value||shared;
 return (typeof localStorage==='undefined'?'':localStorage.getItem(`${provider}_api_key`))||shared;
}
export const getCoarenaKey=()=>getCompatibleVisionKey('coarena');
export const getEuronKey=()=>getCompatibleVisionKey('euron');
export function compatibleVisionBody(provider,image,prompt,maxTokens=4096){
 const {model}=configFor(provider);
 const limit=Number.isFinite(Number(maxTokens))?Number(maxTokens):4096;
 const mime=typeof image==='string'&&image.startsWith('iVBORw0KGgo')?'image/png':detectImageMime(image);
 // gpt-6-luna otherwise spends the ordinary 4k allowance before returning
 // its compact JSON on a 48-cell page (verified as finish_reason=length).
 // "none" is accepted by Coarena and keeps the budget for transcription.
 const outputLimit=provider==='coarena'?8192:Math.round(Math.max(128,Math.min(limit,8192)));
 return {model,messages:[{role:'user',content:[{type:'text',text:prompt},{type:'image_url',image_url:{url:`data:${mime};base64,${image}`}}]}],
  stream:false,max_tokens:outputLimit,...(provider==='coarena'?{reasoning_effort:'none'}:{})};
}
export function parseCompatibleVisionResponse(provider,data,extract){
 const config=configFor(provider),choice=data?.choices?.[0];
 if(!choice||choice.finish_reason!=='stop')throw Object.assign(Error(`${config.label} का OCR जवाब अधूरा है; बचे बॉक्स backup provider पढ़ेगा।`),{availability:'busy'});
 const content=choice.message?.content,raw=Array.isArray(content)?content.map(part=>part.text||'').join(''):content;
 try{
  const result=extract(extractJson(raw));
  if(!result||typeof result!=='object')throw Error('empty OCR');
  return {...result,__source:provider,__model:`${config.label} · ${data.model||config.model}`};
 }catch{
  // Broken/empty JSON is not a quota failure, even if its text mentions one.
  throw Object.assign(Error(`${config.label} JSON में उपयोगी OCR नहीं मिली।`),{ocrFailureKind:null});
 }
}
function redact(message,key){
 let text=String(message||'request failed');
 if(key)text=text.split(key).join('[redacted]');
 return text.replace(/\b(?:coa_|euri-)[A-Za-z0-9_-]+/g,'[redacted]').slice(0,400);
}
function safeError(error,key){
 const safe=new Error(redact(error?.message||error,key));
 safe.name=error?.name||'Error';
 for(const name of ['availability','ocrFailureKind','status','retryAt','retryAfterMs','resetKnown'])if(Object.hasOwn(error||{},name))safe[name]=error[name];
 if(safe.name==='TimeoutError')safe.availability='busy';
 return safe;
}
export function createCompatibleVision(provider,{getKey=()=>getCompatibleVisionKey(provider),post=httpPost,now=Date.now}={}){
 const config=configFor(provider);
 return async(image,{prompt,extract,maxTokens=4096,timeoutMs=45000,signal}={})=>{
  if(signal?.aborted)throw new DOMException('Scan cancelled','AbortError');
  const duration=Number.isFinite(Number(timeoutMs))?Math.min(65000,Math.max(1,Number(timeoutMs))):45000;
  const deadline=now()+duration,controller=new AbortController();let timer,abort,key='';
  const remaining=()=>Math.max(1,deadline-now());
  try{
   const limit=new Promise((_,reject)=>{
    abort=()=>{controller.abort();reject(new DOMException('Scan cancelled','AbortError'))};
    signal?.addEventListener('abort',abort,{once:true});
    timer=setTimeout(()=>{controller.abort();reject(Object.assign(Error(`${config.label} request deadline exceeded`),{name:'TimeoutError',availability:'busy'}))},duration);
   });
   const request=(async()=>{
    key=await getKey();
    if(controller.signal.aborted)throw new DOMException('Scan cancelled','AbortError');
    if(!key)throw Object.assign(Error(`${config.label} API key नहीं मिली।`),{availability:'auth'});
    if(now()>=deadline)throw Object.assign(Error(`${config.label} request deadline exceeded`),{name:'TimeoutError',availability:'busy'});
    const response=await post(config.endpoint,{'Content-Type':'application/json',Authorization:`Bearer ${key}`},compatibleVisionBody(provider,image,prompt,maxTokens),remaining(),controller.signal);
    if(controller.signal.aborted)throw new DOMException('Scan cancelled','AbortError');
    if(!response.ok){
     let data={};try{data=JSON.parse(await response.text())}catch{}
     const status=response.status,message=String(data.error?.message||data.message||'');
     // Euron reports its daily allowance as HTTP 403, not 429. Showing this as
     // "key/account" made a healthy key look invalid and retried too early.
     const dailyAllowance=provider==='euron'&&/daily token allowance|allowance refills|used up.*allowance/i.test(message);
     const availability=status===429||dailyAllowance?'quota':[401,402,403].includes(status)?'auth':status===404?'model':status>=500?'busy':null;
     throw Object.assign(Error(`${config.label} ${config.model} HTTP ${status}: ${redact(data.error?.message||data.message,key)}`),
      {status,availability,ocrFailureKind:availability},quotaRetryInfo(response.headers,data.error||data,provider,now()));
    }
    let data;
    try{data=await response.json()}catch(error){
     if(error?.name!=='SyntaxError')throw error;
     throw Object.assign(Error(`${config.label} का जवाब मान्य JSON नहीं है।`),{ocrFailureKind:null});
    }
    if(controller.signal.aborted)throw new DOMException('Scan cancelled','AbortError');
    if(now()>=deadline)throw Object.assign(Error(`${config.label} request deadline exceeded`),{name:'TimeoutError',availability:'busy'});
    return parseCompatibleVisionResponse(provider,data,extract);
   })();
   return await Promise.race([request,limit]);
  }catch(error){throw safeError(error,key)}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
 };
}
export const coarenaVision=createCompatibleVision('coarena');
export const euronVision=createCompatibleVision('euron');
