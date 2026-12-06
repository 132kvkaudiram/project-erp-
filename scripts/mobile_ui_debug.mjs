import { writeFile } from 'node:fs/promises';
import { connectMobile } from './mobile_cdp.mjs';
const c=await connectMobile();
try {
  await c.send('Runtime.enable');await c.send('Log.enable');
  const before=await c.evaluate(`({native:window.Capacitor?.isNativePlatform?.(),scripts:[...document.scripts].map(s=>s.src),plugins:Object.keys(window.Capacitor?.Plugins||{})})`);
  const initial=await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='🌐 WebGUI खोलें');b.click();return document.body.innerText.slice(-1200)})()`);
  await new Promise(r=>setTimeout(r,2500));
  const body=await c.evaluate(`document.body.innerText.slice(-1200)`);
  const events=c.events.filter(e=>/exception|console|entryAdded/.test(e.method)).map(e=>JSON.stringify(e).replace(/AQ\.[A-Za-z0-9_-]+|sk-[A-Za-z0-9_-]+/g,'[REDACTED]'));
  const targets=await(await fetch('http://127.0.0.1:9223/json')).json();
  const report={before,initial,body,events,targets:targets.map(t=>({title:t.title,url:t.url}))};
  await writeFile('verification/mobile-2026-10-13/webgui-debug.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
}finally{c.close()}
