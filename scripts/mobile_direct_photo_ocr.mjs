// One real logsheet OCR request from the installed APK, bypassing cached
// health verdicts for diagnosis. Image decoding/resizing runs on the phone.
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { connectMobile } from './mobile_cdp.mjs';
const {buildErpPrompt,extractErpGrid}=await import('../src/lib/erpOcr.js');
const env=await readFile(new URL('../.env',import.meta.url),'utf8');
const key=env.match(/^GEMINI_GENERAL_KEY_5=(.*)$/m)?.[1].trim();
if(!key)throw Error('Fifth Gemini key missing');
const photo=await readFile('C:/Users/Sandeep/Downloads/IMG_20261013_174816_1.jpg');
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();
execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile();
try {
  const report=await c.evaluate(`(async()=>{
    await window.Capacitor.nativePromise('InAppBrowser','close',{}).catch(()=>null);
    const image=await new Promise((r,j)=>{const img=new Image();img.onload=()=>r(img);img.onerror=j;img.src='data:image/jpeg;base64,'+${JSON.stringify(photo.toString('base64'))}});
    const scale=Math.min(1,1800/Math.max(image.width,image.height));
    const canvas=document.createElement('canvas');canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    const data=canvas.toDataURL('image/jpeg',0.8).split(',')[1];const t=Date.now();
    const r=await Promise.race([
      window.Capacitor.nativePromise('CapacitorHttp','request',{
        url:'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',method:'POST',
        headers:{'Content-Type':'application/json','x-goog-api-key':${JSON.stringify(key)}},
        data:{contents:[{parts:[{text:${JSON.stringify(buildErpPrompt(Array.from({length:24},(_,i)=>i+1)))}},{inline_data:{mime_type:'image/jpeg',data}}]}],
          generationConfig:{maxOutputTokens:16384,responseMimeType:'application/json',thinkingConfig:{thinkingLevel:'low'}}},
        connectTimeout:15000,readTimeout:120000,responseType:'text'}),
      new Promise((_,j)=>setTimeout(()=>j(Error('photo OCR 130s deadline')),130000))]);
    return {native:window.Capacitor.isNativePlatform(),model:'gemini-3.8-flash',keySlot:5,realPhoto:true,width:canvas.width,height:canvas.height,uploadBytes:Math.round(data.length*3/4),status:r.status,ms:Date.now()-t,at:new Date().toISOString(),response:typeof r.data==='string'?JSON.parse(r.data):r.data};
  })()`,145000);
  let grid=null;
  if(report.status===200){
    const raw=(report.response.candidates?.[0]?.content?.parts||[]).filter(p=>!p.thought).map(p=>p.text||'').join('');
    try{grid=extractErpGrid(JSON.parse(raw))}catch{}
  }
  await mkdir('verification/mobile-keys-1.3.48',{recursive:true});
  await writeFile('verification/mobile-keys-1.3.48/direct-photo-ocr.json',JSON.stringify({...report,validGrid:!!grid,grid},null,2));
  console.log(JSON.stringify({...report,response:report.status===200?{finishReason:report.response.candidates?.[0]?.finishReason,usageMetadata:report.response.usageMetadata}:report.response,validGrid:!!grid},null,2));
}finally{c.close()}
