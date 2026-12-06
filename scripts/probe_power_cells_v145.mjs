// Live, read-only provider comparison on the station's transformer cell sheet.
// Credentials stay in .env and are never written to the report.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import sharp from 'sharp';

const env=Object.fromEntries((await readFile('.env','utf8')).split(/\r?\n/).map(line=>line.match(/^([^#=]+)=(.*)$/)).filter(Boolean).map(m=>[m[1].trim(),m[2].trim()]));
const photoPath='verification/mobile-keys-1.4.4/power-cells.png';
const source=await readFile(photoPath);
const focused=process.argv.includes('--focused');
const image=focused?await sharp(source).extract({left:150,top:40,width:962,height:112}).resize({width:1924}).png().toBuffer():source;
const out='verification/mobile-keys-1.4.5/provider-power-probe';
await mkdir(out,{recursive:true});

const prompt=focused
 ?`This is one enlarged row for hour 17. The six labelled columns from left to right are 63A, 63MW, 63MVA, 40A, 40MW, 40MVA. Transcribe literal handwriting. Preserve decimal dots; do not calculate or infer. JSON only: {"63A":"...","63MW":"...","63MVA":"...","40A":"...","40MW":"...","40MVA":"..."}.`
 :`This is a labelled station logsheet crop. Rows are hours 17 through 24. Columns are 63 A, 63 MW, 63 MVA, 40 A, 40 MW, 40 MVA. Transcribe the literal handwriting cell by cell. Preserve every decimal point and trailing digit; do not calculate, infer, or repair from neighbouring cells. Compare 8/0 and 7/2 by their strokes. Use null only when genuinely unreadable. JSON only: {"17":{"63A":"...","63MW":"...","63MVA":"...","40A":"...","40MW":"...","40MVA":"..."},...,"24":{...}}.`;
const providers=[
 ['euron','https://api.euron.one/api/v1/euri/chat/completions','gpt-5.3-instant',env.EURON_API_KEY],
 ['coarena','https://coarena.ai/api/v1/chat/completions','gpt-6-luna',env.COARENA_API_KEY],
].filter(([provider])=>!process.argv[2]||process.argv[2]===provider);
for(const [provider,url,model,key] of providers){
 const started=Date.now();let report={provider,model};
 try{
  if(!key)throw Error('credential missing');
  const body={model,messages:[{role:'user',content:[{type:'text',text:prompt},{type:'image_url',image_url:{url:`data:image/png;base64,${image.toString('base64')}`}}]}],stream:false,max_tokens:8192,reasoning_effort:'none'};
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`},body:JSON.stringify(body),signal:AbortSignal.timeout(65000)});
  const raw=await response.text();let data;try{data=JSON.parse(raw)}catch{}
  const content=data?.choices?.[0]?.message?.content;
  report={provider,model,http:response.status,ms:Date.now()-started,finishReason:data?.choices?.[0]?.finish_reason,returnedModel:data?.model,content:typeof content==='string'?content.slice(0,12000):null,error:response.ok?undefined:String(data?.error?.message||data?.message||raw).split(key).join('[redacted]').slice(0,1000)};
 }catch(error){report={provider,model,ms:Date.now()-started,error:String(error.message).split(key||'__missing__').join('[redacted]').slice(0,1000)}}
 await writeFile(`${out}/${provider}.json`,JSON.stringify(report,null,2));
 console.log(JSON.stringify({provider:report.provider,http:report.http,ms:report.ms,finishReason:report.finishReason,error:report.error,content:report.content}));
}
