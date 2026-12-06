import {registerPlugin} from '@capacitor/core';
import {httpPost,detectImageMime,extractJson} from './ocr.js';
import {Preferences} from '@capacitor/preferences';
import {classifyOpenRouterError,quotaRetryInfo,aggregateVisionFailure} from './ocrProviderPolicy.js';
const OfflineOcr=registerPlugin('OfflineOcr');
export async function getOpenRouterKey(){
  const shared=typeof __KAURIRAM_OCR_KEYS__==='undefined'?'':__KAURIRAM_OCR_KEYS__.openrouter||'';
  if(globalThis.window?.Capacitor?.isNativePlatform?.())return (await Preferences.get({key:'openrouter_api_key'})).value||shared;
  return (typeof localStorage==='undefined'?'':localStorage.getItem('openrouter_api_key'))||shared;
}
export async function saveOpenRouterKey(value){
  if(globalThis.window?.Capacitor?.isNativePlatform?.())await Preferences.set({key:'openrouter_api_key',value:String(value||'').trim()});
  else localStorage.setItem('openrouter_api_key',String(value||'').trim());
}
export function freeVisionBody(image,prompt,maxTokens=8192,model='dots-studio/dots-3-note-preview:free',reasoningEffort='none'){
  return {model,messages:[{role:'user',content:[{type:'text',text:prompt},{type:'image_url',image_url:{url:`data:${detectImageMime(image)};base64,${image}`}}]}],
    max_tokens:maxTokens,temperature:0,reasoning:{effort:reasoningEffort==='low'?'low':'none',exclude:true},provider:{max_price:{prompt:0,completion:0}}};
}
export async function openRouterVision(image,{prompt,extract,maxTokens=8192,signal,timeoutMs=90000,preferredModel='dots-studio/dots-3-note-preview:free',reasoningEffort='none'}){
  const key=await getOpenRouterKey();if(!key)throw Object.assign(Error('OpenRouter की key उपलब्ध नहीं है।'),{availability:'auth'});
  const deadline=Date.now()+timeoutMs,failures=[];
  const allowed=['dots-studio/dots-3-note-preview:free','google/gemma-4-31b-it:free'];
  const models=preferredModel===allowed[1]?[allowed[1],allowed[0]]:allowed;
  for(const model of models){
  if(signal?.aborted)throw new DOMException('Scan cancelled','AbortError');
  const remaining=deadline-Date.now();if(remaining<5000)break;
  try{
  const r=await httpPost('https://openrouter.ai/api/v1/chat/completions',{'Content-Type':'application/json',Authorization:`Bearer ${key}`,'X-Title':'Kauriram Daily Energy'},freeVisionBody(image,prompt,maxTokens,model,reasoningEffort),Math.min(60000,remaining),signal);
  if(!r.ok){let e={};try{e=JSON.parse(await r.text())}catch{}
    const meta=e.error?.metadata||{},classification=classifyOpenRouterError(r.status,e.error),shared=classification.providerLimited;
    const error=Error(`OpenRouter ${model} HTTP ${r.status}: ${shared?'मुफ्त provider का shared pool व्यस्त है; आपकी key का quota खत्म होने का प्रमाण नहीं। ':''}${String(meta.raw||e.error?.message||e.message||'request failed').slice(0,250)}`);
    Object.assign(error,classification,quotaRetryInfo(r.headers,e.error,'openrouter'));throw error;
  }
  const data=await r.json();const choice=data.choices?.[0];
  if(!choice||choice.finish_reason==='length')throw Error(`OpenRouter ${data.model||'free'}: final OCR JSON अधूरा है (token limit); इसे scan result नहीं माना गया।`);
  const raw=Array.isArray(choice.message?.content)?choice.message.content.map(p=>p.text||'').join(''):choice.message?.content;
  const parsed=extractJson(raw);const result=extract(parsed);
  if(!result)throw Error('OpenRouter free: JSON did not contain usable OCR');
  result.__model=`OpenRouter free · ${data.model||'vision'}`;result.__source='openrouter';
  return result;
  }catch(error){if(error.name==='AbortError'||error.terminal)throw error;failures.push(error)}
  }
  throw aggregateVisionFailure(failures,'OpenRouter OCR समय-सीमा में पूरा नहीं हुआ।');
}
export async function getGroqKey(){
  const shared=typeof __KAURIRAM_OCR_KEYS__==='undefined'?'':__KAURIRAM_OCR_KEYS__.groq||'';
  if(globalThis.window?.Capacitor?.isNativePlatform?.())return (await Preferences.get({key:'groq_api_key'})).value||shared;
  return (typeof localStorage==='undefined'?'':localStorage.getItem('groq_api_key'))||shared;
}
export function groqVisionBody(image,prompt,maxTokens=4096){
  return {model:'qwen/qwen3.8-27b',messages:[{role:'user',content:[
    {type:'text',text:prompt},
    {type:'image_url',image_url:{url:`data:${detectImageMime(image)};base64,${image}`}},
  ]}],temperature:0,reasoning_effort:'none',response_format:{type:'json_object'},max_completion_tokens:Math.min(maxTokens,4096)};
}
export async function groqVision(image,{prompt,extract,maxTokens=4096,signal,timeoutMs=65000}={}){
  const key=await getGroqKey();if(!key)throw Object.assign(Error('Groq API key नहीं मिली।'),{availability:'auth'});
  const r=await httpPost('https://api.groq.com/openai/v1/chat/completions',{'Content-Type':'application/json',Authorization:`Bearer ${key}`},groqVisionBody(image,prompt,maxTokens),Math.min(timeoutMs,65000),signal);
  if(!r.ok){let data={};try{data=JSON.parse(await r.text())}catch{}
    const error=Error(`Groq HTTP ${r.status}: ${String(data.error?.message||'request failed').slice(0,450)}`);
    const retry=Number(r.headers?.get?.('retry-after'));
    Object.assign(error,{status:r.status,availability:r.status===429?'quota':[401,403].includes(r.status)?'auth':r.status===404?'model':r.status>=500?'busy':null,retryAfterMs:Number.isFinite(retry)&&retry>0?retry*1000:undefined},quotaRetryInfo(r.headers,data.error,'groq'));throw error;
  }
  const data=await r.json(),choice=data.choices?.[0];
  if(!choice||choice.finish_reason!=='stop')throw Error('Groq OCR का उत्तर अधूरा है; readings स्वीकार नहीं हुईं।');
  const result=extract(extractJson(choice.message?.content));
  if(!result)throw Error('Groq JSON में उपयोगी OCR नहीं मिली।');
  return {...result,__model:`Groq · ${data.model||'qwen/qwen3.8-27b'}`,__source:'groq'};
}
export async function offlineRecognize(base64,options={}){
  if(!globalThis.window?.Capacitor?.isNativePlatform?.())throw Error('Offline OCR requires the Android APK');
  let timer;
  try{return await Promise.race([OfflineOcr.recognize({base64,...options}),new Promise((_,j)=>{timer=setTimeout(()=>j(Error('Offline OCR timeout')),45000)})]);}
  finally{clearTimeout(timer);}
}
