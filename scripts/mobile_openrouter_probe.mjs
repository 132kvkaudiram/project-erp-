import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {connectMobile} from './mobile_cdp.mjs';
import {buildErpPrompt} from '../src/lib/erpOcr.js';
import {freeVisionBody} from '../src/lib/alternativeOcr.js';
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);const c=await connectMobile();
try{
 const key=(await readFile('.env','utf8')).match(/^OPENROUTER_API_KEY=(.*)$/m)?.[1]?.trim(),photo=(await readFile('C:/Users/Sandeep/Downloads/IMG_20261013_174816_1.jpg')).toString('base64');
 const r=await c.evaluate(`(async()=>{
 const im=new Image();im.src='data:image/jpeg;base64,${photo}';await im.decode();const ca=document.createElement('canvas'),s=2400/Math.max(im.naturalWidth,im.naturalHeight);ca.width=im.naturalWidth*s;ca.height=im.naturalHeight*s;ca.getContext('2d').drawImage(im,0,0,ca.width,ca.height);const image=ca.toDataURL('image/jpeg',.9);
 const body=${JSON.stringify(freeVisionBody('placeholder',buildErpPrompt([9]),8192))};body.messages[0].content[1].image_url.url=image;
 const t=Date.now();try{const r=await Promise.race([window.Capacitor.nativePromise('CapacitorHttp','request',{url:'https://openrouter.ai/api/v1/chat/completions',method:'POST',headers:{Authorization:'Bearer '+${JSON.stringify(key)},'Content-Type':'application/json','X-Title':'Kauriram Daily Energy'},data:body,responseType:'text',connectTimeout:15000,readTimeout:90000}),new Promise((_,j)=>setTimeout(()=>j(Error('90s request deadline')),90000))]);return {status:r.status,ms:Date.now()-t,data:r.data}}catch(e){return {ms:Date.now()-t,error:e.message}}
 })()`,115000);
 const data=typeof r.data==='string'?JSON.parse(r.data):r.data;
 await writeFile('verification/mobile-keys-1.3.50/openrouter-phone-probe-fixed.json',JSON.stringify(r,null,2));console.log({status:r.status,ms:r.ms,error:r.error,model:data?.model,finish:data?.choices?.[0]?.finish_reason,content:data?.choices?.[0]?.message?.content,apiError:data?.error});
}finally{c.close()}
