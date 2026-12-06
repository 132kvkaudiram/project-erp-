import {connectMobile} from './mobile_cdp.mjs';
const c=await connectMobile({match:'https://dashboard.upptcl.org'});
try{console.log(await c.evaluate(`({title:document.title,file:[...document.querySelectorAll('input[type=file]')].map(i=>({id:i.id,files:i.files.length})),buttons:[...document.querySelectorAll('[role=button],button')].map(e=>({id:e.id,title:e.title,text:e.innerText?.slice(0,70)})).filter(e=>/open|upload|cancel|choose/i.test([e.id,e.title,e.text].join(' '))),banner:document.getElementById('__kr_banner')?.textContent})`))}finally{c.close()}
