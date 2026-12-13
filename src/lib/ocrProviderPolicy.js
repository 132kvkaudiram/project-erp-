// Provider fallback: availability failures move to the next provider; a silent
// provider is hedged with a parallel backup; an unusable answer gets one other
// provider before the original error is reported.
export const CLOUD_OCR_PROVIDERS=['gemini','openrouter','groq','tokenharbor','euron','coarena'];
export const OCR_LABELS={gemini:'Gemini 3.8 Flash',openrouter:'OpenRouter Free',groq:'Groq Vision',tokenharbor:'TokenHarbor DeepSeek Free',euron:'Euron · GPT-5.3 Instant',coarena:'Coarena · GPT-6 Luna',offline:'Offline OCR'};
// Keep the operator's selection first. Only available, non-resting readers
// receive the same pending page. No provider is called just for being listed.
export const providerFallbackOrder=selected=>[...new Set([selected,'euron','coarena','groq','gemini','openrouter','tokenharbor'])].filter(p=>CLOUD_OCR_PROVIDERS.includes(p));
export function quotaRetryInfo(headers,error={},provider,now=Date.now()){
  const get=name=>headers?.get?.(name)??Object.entries(headers||{}).find(([k])=>k.toLowerCase()===name)?.[1];
  const duration=text=>{const parts=[...String(text||'').matchAll(/([\d.]+)(ms|h|m|s)/g)];return parts.length?parts.reduce((sum,m)=>sum+Number(m[1])*({ms:1,s:1000,m:60000,h:3600000}[m[2]]),0):null};
  const candidates=[];const retry=get('retry-after');
  if(retry)candidates.push(Number.isFinite(Number(retry))?now+Number(retry)*1000:Date.parse(retry));
  const reset=Number(get('x-ratelimit-reset'));if(reset>0)candidates.push(reset>1e12?reset:reset*1000);
  for(const dimension of ['requests','tokens'])if(String(get(`x-ratelimit-remaining-${dimension}`))==='0'){
    const delay=duration(get(`x-ratelimit-reset-${dimension}`));if(delay)candidates.push(now+delay);
  }
  const message=String(error.message||'');
  if(provider==='gemini')for(const detail of error.details||[]){const delay=duration(detail?.retryDelay);if(delay)candidates.push(now+delay)}
  const hint=message.match(/try again in\s+([\d.hms]+)/i);if(hint)candidates.push(now+(duration(hint[1])||0));
  if(error.metadata?.resets_at)candidates.push(Date.parse(error.metadata.resets_at));
  // OpenRouter documents the shared free daily bucket as a UTC day.
  if(provider==='openrouter'&&/free.{0,20}(?:per.day|daily)|free-models-per-day/i.test(message)&&!/provider|shared.pool/i.test(String(error.metadata?.limit_source||''))){
    const date=new Date(now);candidates.push(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()+1));
  }
  // Euron's free GPT allowance refills at 00:00 UTC but is returned as 403.
  if(provider==='euron'&&/daily token allowance|allowance refills|used up.*allowance/i.test(message)){
    const date=new Date(now);candidates.push(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()+1));
  }
  const future=candidates.filter(t=>Number.isFinite(t)&&t>now&&t<=now+172800000);
  return future.length?{retryAt:Math.max(...future),resetKnown:true}:{};
}
export function providerFailure(error){
  if(error?.name==='AbortError')return null;
  if(Object.prototype.hasOwnProperty.call(error || {}, 'ocrFailureKind'))return error.ocrFailureKind;
  if(error?.name==='TimeoutError')return 'busy';
  if(error?.availability)return error.availability;
  const text=String(error?.message||error);
  if(/timed?\s*out|timeout|deadline exceeded|समय[- ]सीमा.*(?:पूरा नहीं|जवाब नहीं)/i.test(text))return 'busy';
  if(/\b50[0234]\b|overload|high demand|server.*व्यस्त/i.test(text))return 'busy';
  if(/429|quota|rate.?limit|RESOURCE_EXHAUSTED|कोटा|सीमा.*(?:पूरी|खत्म|ख़त्म)/i.test(text))return 'quota';
  if(/401|403|API_KEY_INVALID|key.*(?:invalid|नहीं मिली)|API key not valid/i.test(text))return 'auth';
  if(/404.*model|model.*404|model.*not.*(?:found|available)/i.test(text))return 'model';
  return null;
}

// Reader adapters may try several models, but must retain the last failure's
// type so the provider chain can continue. Never turn invalid JSON into quota.
export function aggregateVisionFailure(errors, fallbackMessage) {
  const last = errors.at(-1);
  const message = errors.map(error => error.message).filter(Boolean).join('\n') || fallbackMessage;
  const kind = last ? providerFailure(last) : 'busy';
  return Object.assign(new Error(message), {ocrFailureKind:kind}, kind ? { availability: kind,
    status: last?.status, retryAt: last?.retryAt, retryAfterMs: last?.retryAfterMs,
    resetKnown: !!last?.resetKnown } : {});
}
export function classifyOpenRouterError(status,error={}){
  const meta=error.metadata||{};
  const provider=meta.limit_source==='upstream_provider_shared_pool'||!!meta.provider_name||meta.provider_code!==undefined;
  return {status,availability:status===429?'quota':[401,402,403].includes(status)?'auth':status>=500?'busy':null,
    providerLimited:status===429&&provider,terminal:[401,402,403].includes(status)||(status===429&&!provider)};
}
export function waitForProvider(ms,signal){return new Promise((resolve,reject)=>{
  const abort=()=>{clearTimeout(timer);reject(new DOMException('Scan cancelled','AbortError'))};
  const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve()},ms);
  if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
})}
// How long a provider may stay silent before a ready backup is asked the same
// page in parallel. The first usable answer wins and the other is cancelled.
export const PROVIDER_HEDGE_MS=14000;
// Repeated "busy / no answer" strikes rest a provider longer each time, so a
// provider that is down does not cost every page of a scan its waiting time.
export const BUSY_COOLDOWN_STEPS=[60000,180000,600000];
const STRIKE_MEMORY_MS=900000;
export function createProviderSession({readers,available=()=>true,now=Date.now,storage=null,onStatus=()=>{},wait=waitForProvider,hedgeMs=PROVIDER_HEDGE_MS}={}){
  const cooldown=new Map();
  const storageKey='kauriram_cloud_provider_wait_v1';
  try{for(const [provider,state] of JSON.parse(storage?.getItem(storageKey)||'[]'))if(CLOUD_OCR_PROVIDERS.includes(provider)&&state.until>now()&&state.until<=now()+172800000)cooldown.set(provider,state)}catch{}
  const save=()=>{try{storage?.setItem(storageKey,JSON.stringify([...cooldown]))}catch{}onStatus()};
  const rest=(provider,kind,message,error={})=>{
    const previous=cooldown.get(provider);
    const strikes=kind==='busy'?(previous?.kind==='busy'&&now()-previous.until<STRIKE_MEMORY_MS?previous.strikes||1:0)+1:0;
    // Avoid re-hitting the exhausted provider for every box page. Short
    // cooldowns never claim to know the account's daily reset timestamp.
    const delay=(Number(error.retryAt)>now()?Number(error.retryAt)-now():Number(error.retryAfterMs))
      ||(['auth','model'].includes(kind)?300000:strikes?BUSY_COOLDOWN_STEPS[Math.min(strikes,BUSY_COOLDOWN_STEPS.length)-1]:60000);
    const cause=kind==='busy'&&(error.name==='TimeoutError'||/timeout|timed out|deadline|समय-सीमा|जवाब नहीं/i.test(message))?'timeout':kind;
    cooldown.set(provider,{until:now()+Math.min(Math.max(delay,1000),172800000),message,kind,cause,resetKnown:!!error.resetKnown,...(strikes?{strikes}:{})});save();
    return delay;
  };
  async function read(image,options={}){
    if(options.signal?.aborted)throw new DOMException('Scan cancelled','AbortError');
    const selected=options.provider||'gemini';
    if(!CLOUD_OCR_PROVIDERS.includes(selected))throw Error('Cloud OCR provider चुनें।');
    // Scoped independent rereads must never fall back to a reader that
    // produced the disputed observation. Every path (including a hedge,
    // deferred quota retry and forced busy-rest probe) uses this same order.
    // Ordinary page reads retain their established fallback order.
    const excluded=new Set(options.excludeProviders||[]);
    const order=providerFallbackOrder(selected).filter(provider=>!excluded.has(provider));
    if(!order.length)throw Object.assign(Error('स्वतंत्र OCR provider उपलब्ध नहीं है। विवादित रीडिंग जाँच में रखें।'),{terminal:true,kind:'provider-unavailable'});
    const hasReadyBackup=async excluded=>{for(const p of order)if(p!==excluded&&typeof readers[p]==='function'&&(!cooldown.has(p)||cooldown.get(p).until<=now())&&await available(p))return true;return false;};
    const failures=[],attempts=[],unusable=[],retried=new Set(),deferred=new Set(),hedgedDone=new Set(),forced=new Set(),deadline=now()+(options.timeoutMs||90000);
    let hedged=false;
    // One request with its own timeout. `settled` never rejects.
    const launch=(provider,budget)=>{
      const controller=new AbortController(),abort=()=>controller.abort();
      options.signal?.addEventListener('abort',abort,{once:true});
      let timer;
      const settled=Promise.race([
        (async()=>readers[provider](image,{...options,signal:controller.signal,timeoutMs:budget}))(),
        new Promise((_,reject)=>{timer=setTimeout(()=>{reject(Object.assign(Error('Provider समय-सीमा में जवाब नहीं दे पाया।'),{availability:'busy'}));controller.abort()},budget)}),
      ]).then(result=>{
        if(!result)throw Error('OCR JSON में उपयोगी readings नहीं मिलीं।');
        return {provider,result};
      }).catch(error=>({provider,error})).finally(()=>{clearTimeout(timer);options.signal?.removeEventListener('abort',abort)});
      return {provider,settled,cancel:()=>{clearTimeout(timer);controller.abort()}};
    };
    const fail=async(provider,error,index,recovered)=>{
      if(options.signal?.aborted||error.name==='AbortError')throw error;
      const kind=providerFailure(error),message=`${OCR_LABELS[provider]}: ${error.message}`;
      failures.push(message);
      if(!kind){
        // The provider answered, but not with a usable reading (broken JSON,
        // empty reply, rejected request). It is not rested — one other
        // provider gets the same page before the original error is reported.
        unusable.push(error);
        if(unusable.length>1&&!recovered)throw unusable[0];
        return;
      }
      const delay=rest(provider,kind,message,error);
      // Per-minute limits often recover in seconds. Honor the provider's
      // short retry hint once, within this page's deadline, before failover.
      if(!recovered&&kind==='quota'&&error.resetKnown&&delay<=(provider==='groq'?60000:20000)&&!retried.has(provider)&&deadline-now()>delay+5000){
        if(await hasReadyBackup(provider))deferred.add(provider);
        else{retried.add(provider);options.onProviderWait?.(provider,delay);await wait(delay+300,options.signal);order.splice(index+1,0,provider);}
      }
    };
    for(let index=0;;index++){
      // Try healthy backups first. If they ALSO fail, a short reset from an
      // earlier provider may still recover this same page within its deadline.
      if(index>=order.length){
        const pending=[...deferred].filter(p=>!retried.has(p)&&cooldown.get(p)?.kind==='quota'&&cooldown.get(p).resetKnown&&Math.max(0,cooldown.get(p).until-now())<=(p==='groq'?60000:20000)&&deadline-now()>Math.max(0,cooldown.get(p).until-now())+5000).sort((a,b)=>cooldown.get(a).until-cooldown.get(b).until);
        if(pending.length){
          const p=pending[0],delay=Math.max(0,cooldown.get(p).until-now());retried.add(p);deferred.delete(p);
          if(delay){options.onProviderWait?.(p,delay);await wait(delay+300,options.signal)}order.push(p);
        }else{
          // Nobody was asked because every provider is only resting after
          // "busy". Ask one of them for real instead of failing the page
          // without a single request.
          if(attempts.length||forced.size)break;
          let pick=null;
          const resting=[...new Set(order)].filter(p=>typeof readers[p]==='function'&&cooldown.get(p)?.kind==='busy'&&!cooldown.get(p).resetKnown)
            .sort((a,b)=>(a===selected?-1:b===selected?1:cooldown.get(a).until-cooldown.get(b).until));
          for(const p of resting)if(await available(p)){pick=p;break}
          if(!pick)break;
          forced.add(pick);order.push(pick);
        }
      }
      const provider=order[index];
      if(options.signal?.aborted)throw new DOMException('Scan cancelled','AbortError');
      if(typeof readers[provider]!=='function'||!await available(provider))continue;
      if(hedgedDone.has(provider)){hedgedDone.delete(provider);continue}
      const blocked=cooldown.get(provider);
      if(blocked?.until>now()&&!forced.has(provider)){
        const delay=blocked.until-now();
        if(provider===selected&&blocked.kind==='quota'&&blocked.resetKnown&&delay<=(provider==='groq'?60000:20000)&&deadline-now()>delay+5000&&!await hasReadyBackup(provider)){options.onProviderWait?.(provider,delay);await wait(delay+300,options.signal)}
        else{if(blocked.kind==='quota'&&blocked.resetKnown&&delay<=(provider==='groq'?60000:20000)&&deadline-now()>delay+5000)deferred.add(provider);failures.push(blocked.message);continue}
      }
      const remaining=deadline-now();if(remaining<1500)break;
      if(provider!==selected)options.onProviderChange?.(provider);
      attempts.push(provider);
      // A quota reset already used part of this page's budget. Give its one
      // retry the remaining time; reserving another15s left it only1–2s.
      const recoveryPending=[...deferred].some(p=>p!==provider&&!retried.has(p)&&cooldown.get(p)?.kind==='quota'&&cooldown.get(p).resetKnown&&cooldown.get(p).until<deadline-5000);
      // Backups can stall until their timeout. Reserve a real read window for
      // the known short-reset provider, rather than consuming the entire page
      // deadline before its deferred retry can run (observed on the APK).
      const reserve=recoveryPending?Math.min(20000,Math.max(0,remaining-3000)):0;
      let nextReady=null;
      for(const next of order.slice(index+1)){
        if(next===provider||typeof readers[next]!=='function'||cooldown.get(next)?.until>now()||hedgedDone.has(next))continue;
        if(await available(next)){nextReady=next;break}
      }
      const availableTime=Math.max(1500,deadline-now()-reserve);
      // Leave enough time for a working vision fallback even if the first
      // provider stalls. A short quota recovery keeps its reserved window.
      const budget=retried.has(provider)?remaining:nextReady
        ?Math.min(30000,Math.max(1500,availableTime-Math.min(18000,availableTime*.45)))
        :availableTime;
      const primary=launch(provider,budget),outcomes=[];
      const backup=nextReady&&hedgeMs>0&&!retried.has(provider)&&budget>=hedgeMs+5000?nextReady:null;
      if(!backup)outcomes.push(await primary.settled);
      else{
        let hedge;
        const first=await Promise.race([primary.settled,new Promise(resolve=>{hedge=setTimeout(resolve,hedgeMs,null)})]);
        clearTimeout(hedge);
        if(first||options.signal?.aborted)outcomes.push(first||await primary.settled);
        else{
          // Silent provider: do not wait out its whole timeout. The backup
          // reads the same page now; whichever answers first is used.
          hedged=true;attempts.push(backup);hedgedDone.add(backup);
          (options.onProviderStall||((_,next)=>options.onProviderChange?.(next)))(provider,backup);
          const second=launch(backup,Math.max(1500,Math.min(30000,deadline-now()-reserve)));
          const quick=await Promise.race([primary.settled,second.settled]);
          outcomes.push(quick);
          if(!quick.result)outcomes.push(await (quick.provider===provider?second:primary).settled);
          else if(quick.provider===provider)second.cancel();
          else{
            primary.cancel();
            const message=`${OCR_LABELS[provider]}: ${Math.round(hedgeMs/1000)} सेकंड तक जवाब नहीं आया; ${OCR_LABELS[backup]} से पढ़ा गया।`;
            failures.push(message);rest(provider,'busy',message);
          }
        }
      }
      const won=outcomes.find(outcome=>outcome.result);
      for(const outcome of outcomes)if(outcome.error)await fail(outcome.provider,outcome.error,index,!!won);
      if(won){
        if(options.signal?.aborted)throw new DOMException('Scan cancelled','AbortError');
        cooldown.delete(won.provider);save();
        return {...won.result,__source:won.provider,__requestedProvider:selected,__providerAttempts:attempts,
          __fallback:won.provider!==selected,__providerWarnings:failures,...(hedged?{__hedged:true}:{})};
      }
    }
    if(unusable.length)throw unusable[0];
    throw Object.assign(Error(failures.join('\n')||(excluded.size?'स्वतंत्र OCR provider अभी उपलब्ध नहीं है। विवादित रीडिंग जाँच में रखें।':'Cloud OCR अभी उपलब्ध नहीं है। सेव readings सुरक्षित हैं; सीमा/व्यस्तता कम होने पर बचे बॉक्स दोबारा पढ़ें।')),{terminal:true,kind:'provider-unavailable'});
  }
  read.status=()=>[...cooldown].filter(([,state])=>state.until>now()).map(([provider,state])=>({provider,...state}));
  return read;
}
