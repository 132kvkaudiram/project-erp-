// Explicit live capability probe. Credentials are read only from process env.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import sharp from 'sharp';
const dir='verification/provider-v101';await mkdir(dir,{recursive:true});
const label=text=>Buffer.from(`<svg width="760" height="32"><text x="10" y="24" font-size="22">${text}</text></svg>`);
const image=await sharp({create:{width:760,height:460,channels:3,background:'#fff'}}).composite([
 {input:label('A'),left:0,top:0},{input:await readFile(`${dir}/crop-72.png`),left:20,top:35},
 {input:label('B'),left:0,top:230},{input:await readFile(`${dir}/crop-8.png`),left:20,top:265},
]).png().toBuffer();await writeFile(`${dir}/handwritten-probe.png`,image);
const configs=[['coarena','https://coarena.ai/api/v1/chat/completions','gpt-6-luna',process.env.COARENA_API_KEY],['euron','https://api.euron.one/api/v1/euri/chat/completions','gpt-5.3-instant',process.env.EURON_API_KEY]];
await Promise.all(configs.map(async([provider,url,model,key])=>{
 if(!key)throw Error(`Missing ${provider} credential`);
 const start=Date.now();let record;
 try{
 const body={model,messages:[{role:'user',content:[{type:'text',text:'Transcribe the handwritten numbers in each of the two image rows A and B, left to right. Do not infer. JSON only: {"A":["...","...","..."],"B":["...","...","..."]}. Use null for unreadable.'},{type:'image_url',image_url:{url:`data:image/png;base64,${image.toString('base64')}`}}]}],max_tokens:250,stream:false};
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`},body:JSON.stringify(body),signal:AbortSignal.timeout(45000)});
 const raw=await response.text();let json;try{json=JSON.parse(raw)}catch{}
 record={provider,model,http:response.status,ms:Date.now()-start,result:json?.choices?.[0]?.message?.content,finishReason:json?.choices?.[0]?.finish_reason,usage:json?.usage,error:response.ok?undefined:String(json?.error?.message||json?.message||raw).replaceAll(key,'[redacted]').slice(0,800)};
 }catch(error){record={provider,model,ms:Date.now()-start,error:String(error.message).replaceAll(key,'[redacted]')}}
 await writeFile(`${dir}/${provider}-live.json`,JSON.stringify(record,null,2));console.log(JSON.stringify(record));
}));
