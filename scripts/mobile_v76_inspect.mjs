import {connectMobile} from './mobile_cdp.mjs';
const c=await connectMobile();
try{console.log(await c.evaluate(`(async()=>({version:await window.Capacitor.nativePromise('App','getInfo',{}),title:document.title,buttons:[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length).map(b=>b.innerText).slice(0,25)}))()`))}finally{c.close()}
