import {readFile,writeFile,mkdir} from 'node:fs/promises';
const env=await readFile('.env','utf8'),key=env.match(/^OPENROUTER_API_KEY=(.*)$/m)?.[1]?.trim();if(!key)throw Error('Station OpenRouter key absent');
const auth=await fetch('https://openrouter.ai/api/v1/auth/key',{headers:{Authorization:`Bearer ${key}`},signal:AbortSignal.timeout(20000)});
const json=await auth.json();const d=json.data||{};
const models=await(await fetch('https://openrouter.ai/api/v1/models',{signal:AbortSignal.timeout(20000)})).json();
const freeVision=(models.data||[]).filter(m=>Number(m.pricing?.prompt)===0&&Number(m.pricing?.completion)===0&&m.architecture?.input_modalities?.includes('image')).map(m=>({id:m.id,context_length:m.context_length,max_completion_tokens:m.top_provider?.max_completion_tokens}));
const report={at:new Date().toISOString(),transport:'PC read-only account metadata; no logsheet upload',status:auth.status,error:json.error?.message,account:{is_free_tier:d.is_free_tier,limit:d.limit,limit_remaining:d.limit_remaining,usage:d.usage,usage_daily:d.usage_daily,rate_limit:d.rate_limit},freeVision};
await mkdir('verification/mobile-keys-1.3.50',{recursive:true});await writeFile('verification/mobile-keys-1.3.50/openrouter-account.json',JSON.stringify(report,null,2));console.log(report);
