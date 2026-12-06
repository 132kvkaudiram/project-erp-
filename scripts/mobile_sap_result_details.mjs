import {connectMobile} from './mobile_cdp.mjs';
import {writeFile,readFile} from 'node:fs/promises';
const version=JSON.parse(await readFile('package.json','utf8')).version;
const s=await connectMobile({match:'https://dashboard.upptcl.org'});try{
const r=await s.evaluate(`({title:document.title,body:document.body.innerText,icons:[...document.querySelectorAll('[title],[aria-label],img')].map(e=>({tag:e.tagName,id:e.id,title:e.title,aria:e.getAttribute('aria-label'),alt:e.getAttribute('alt'),text:(e.textContent||'').slice(0,40)})).filter(e=>/error|warning|success|message.*type|created/i.test([e.title,e.aria,e.alt].join(' '))).slice(0,40),file:document.querySelector('input[name=InputField]')?.value})`);
await writeFile(`verification/mobile-keys-${version}/sap-result-details.json`,JSON.stringify(r,null,2));console.log({...r,body:r.body.slice(0,2000)});
const p=await s.send('Page.captureScreenshot');await writeFile(`verification/mobile-keys-${version}/sap-result-details.png`,Buffer.from(p.data,'base64'));
}finally{s.close()}
