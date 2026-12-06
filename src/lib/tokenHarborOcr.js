import {Preferences} from '@capacitor/preferences';
import {httpPost,detectImageMime,extractJson} from './ocr.js';
import {quotaRetryInfo} from './ocrProviderPolicy.js';
export const TOKENHARBOR_MODEL='deepseek-v4.1-flash:free';
export const TOKENHARBOR_MODELS=Object.freeze([TOKENHARBOR_MODEL,'mimo-v2.6-flash:free']);
export const TOKENHARBOR_ENDPOINT='https://tokenharbor.ai/v1/chat/completions';
export async function getTokenHarborKey(){
 const shared=typeof __KAURIRAM_OCR_KEYS__==='undefined'?'':__KAURIRAM_OCR_KEYS__.tokenharbor||'';
 if(globalThis.window?.Capacitor?.isNativePlatform?.())return (await Preferences.get({key:'tokenharbor_api_key'})).value||shared;
 return (typeof localStorage==='undefined'?'':localStorage.getItem('tokenharbor_api_key'))||shared;
}
export function tokenHarborVisionBody(image,prompt,maxTokens=4096,model=TOKENHARBOR_MODEL){
 if(!TOKENHARBOR_MODELS.includes(model))throw Error('TokenHarbor OCR only allows configured free vision models');
 return {model,messages:[{role:'user',content:[{type:'text',text:prompt},{type:'image_url',image_url:{url:`data:${detectImageMime(image)};base64,${image}`}}]}],temperature:0,stream:false,max_tokens:Math.max(256,Math.min(maxTokens,8192)),thinking:{type:'disabled'}};
}
export function parseTokenHarborResponse(data,extract){
 const choice=data?.choices?.[0];
 if(!choice||choice.finish_reason!=='stop')throw Object.assign(Error('TokenHarbor का OCR जवाब अधूरा है; बचे बॉक्स backup provider पढ़ेगा।'),{availability:'busy'});
 const content=choice.message?.content,raw=Array.isArray(content)?content.map(p=>p.text||'').join(''):content;
 const result=extract(extractJson(raw));if(!result)throw Error('TokenHarbor JSON में उपयोगी OCR नहीं मिली।');
 return {...result,__source:'tokenharbor',__model:`TokenHarbor · ${data.model||TOKENHARBOR_MODEL}`};
}
export function createTokenHarborVision({getKey=getTokenHarborKey,post=httpPost,now=Date.now}={}){
 const cooldown=new Map();
 return async(image,{prompt,extract,maxTokens=4096,timeoutMs=65000,signal}={})=>{
  const key=await getKey();if(!key)throw Object.assign(Error('TokenHarbor API key नहीं मिली।'),{availability:'auth'});
  const deadline=now()+Math.min(timeoutMs,65000),attempts=[],warnings=[];let lastError;
  for(let index=0;index<TOKENHARBOR_MODELS.length;index++){
   if(signal?.aborted)throw new DOMException('Scan cancelled','AbortError');
   const model=TOKENHARBOR_MODELS[index],blocked=cooldown.get(model);
   if(blocked?.until>now()){lastError=blocked.error;continue}
   const remaining=deadline-now();if(remaining<1500)break;
   const budget=index===0?Math.min(30000,Math.max(1500,remaining-12000)):remaining;
   attempts.push(model);
   try{
    const r=await post(TOKENHARBOR_ENDPOINT,{'Content-Type':'application/json',Authorization:`Bearer ${key}`},tokenHarborVisionBody(image,prompt,maxTokens,model),budget,signal);
    if(!r.ok){let data={};try{data=JSON.parse(await r.text())}catch{}
     const message=String(data.error?.message||data.message||'request failed').replace(/thk_live_[A-Za-z0-9_-]+/g,'[redacted]').slice(0,350);
     throw Object.assign(Error(`TokenHarbor ${model} HTTP ${r.status}: ${message}`),{status:r.status,availability:r.status===429?'quota':[401,402,403].includes(r.status)?'auth':r.status===404?'model':r.status>=500?'busy':null},quotaRetryInfo(r.headers,data.error||{},'tokenharbor'));
    }
    const data=await r.json();const result=parseTokenHarborResponse({...data,model:data.model||model},extract);
    if(signal?.aborted)throw new DOMException('Scan cancelled','AbortError');
    cooldown.delete(model);return {...result,__tokenHarborAttempts:attempts,__tokenHarborWarnings:warnings};
   }catch(error){
    if(signal?.aborted||error.name==='AbortError'||error.availability==='auth')throw error;
    if(!error.availability&&error.name!=='TimeoutError')throw error;
    lastError=error;warnings.push(error.message);cooldown.set(model,{until:Math.max(now()+30000,error.retryAt||0),error});
    // An explicit shared account/IP retry applies to both models; do not send
    // another request on the same key before that reset.
    if(error.availability==='quota'&&error.resetKnown&&/account|per.?ip|requests.per|RPM|RPH/i.test(error.message))throw error;
   }
  }
  throw lastError||Object.assign(Error('TokenHarbor free vision models अभी उपलब्ध नहीं हैं।'),{availability:'busy'});
 };
}
export const tokenHarborVision=createTokenHarborVision();
