// Native APK review/export verification. No Apply, business save or portal push.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { connectMobile } from './mobile_cdp.mjs';
const version = JSON.parse(await readFile('package.json', 'utf8')).version;
const out = `verification/mobile-keys-${version}`;
const pid = execFileSync('adb', ['shell', 'pidof', 'com.kauriram.energy'], { encoding: 'utf8' }).trim();
execFileSync('adb', ['forward', 'tcp:9223', `localabstract:webview_devtools_remote_${pid}`]);
const c = await connectMobile(), pause = ms => new Promise(r => setTimeout(r, ms));
const click = text => c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(text)}));if(!b||b.disabled)throw Error('Missing '+${JSON.stringify(text)});b.click()})()`);
const shot = async name => { const image = await c.send('Page.captureScreenshot'); await writeFile(`${out}/${name}.png`, Buffer.from(image.data, 'base64')); };
const modalProps = `(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText==='रद्द करें / Cancel');let f=b?.[Object.keys(b).find(k=>k.startsWith('__reactFiber'))];while(f){if(f.memoizedProps?.onRemarksEdit&&f.memoizedProps?.remarks)return f.memoizedProps;f=f.return}throw Error('OCR modal not open')})()`;
try {
 if(!await c.evaluate(`!![...document.querySelectorAll('button')].find(b=>b.innerText==='रद्द करें / Cancel')`)){
  await click('☰');await pause(80);await click('Supply Position');await pause(500);await click('पिछला टिप्पणी OCR खोलें');await pause(300);
 }
 await click('रद्द करें / Cancel'); await click('पिछला टिप्पणी OCR खोलें'); await pause(400);
 const restored = await c.evaluate(`(()=>{const p=${modalProps};window.__reviewEvents=p.remarks.events;return {events:p.remarks.events.length,photo:p.imageUrl?.length,warning:!!document.querySelector('[data-testid="ufr-feeder-warning"]')}})()`);
 assert.equal(restored.events,13); assert(restored.photo>10000); assert(!restored.warning);
 // A temporary missing event in the preview tests the warning, without storage.
 await c.evaluate(`(()=>{const p=${modalProps};p.onRemarksEdit(p.remarks.events.filter(e=>!(e.feederId==='unwal'&&e.startTime==='17:40')))})()`); await pause(150);
 const warning = await c.evaluate(`document.querySelector('[data-testid="ufr-feeder-warning"]')?.innerText`);
 assert(warning?.includes('17:40')); assert(warning.includes('उनवल')); assert(!warning.includes('17:50:'));
 await shot('ufr-missing-feeder-warning');
 await c.evaluate(`(()=>{const p=${modalProps};p.onRemarksEdit(window.__reviewEvents);delete window.__reviewEvents})()`); await pause(100);
 assert.equal(await c.evaluate(`document.querySelectorAll('[data-testid="ufr-feeder-warning"]').length`),0);
 await click('रद्द करें / Cancel'); await click('☰'); await pause(100); await click('Tripping');
 let month;
 for(let n=0;n<60;n++){month=await c.evaluate(`document.querySelector('[data-testid="supply-month-ready"]')?.innerText`);if(month)break;await pause(200)}
 assert(month,'Monthly report missing');await shot('monthly-report-ready');
 await click('चालू महीना'); await pause(700);
 const current = await c.evaluate(`(()=>{const el=document.querySelector('[data-testid="supply-month-ready"]');let f=el[Object.keys(el).find(k=>k.startsWith('__reactFiber'))];while(f&&f.type?.name!=='TrippingReport'){if(f.memoizedState){for(let h=f.memoizedState;h;h=h.next){if(h.memoizedState?.tripping&&h.memoizedState?.key)return {text:el.innerText,record:h.memoizedState}}}f=f.return}return {text:el.innerText}})()`);
 const key = current.record?.key || current.text.match(/\d{2}-\d{4}/)[0];
 const files=[];
 for(const [id,filename] of [['btn-export-supply-month',`Supply-Month-${key}.csv`],['btn-export-tripping-pdf',`Tripping-MaxLoad-Report-${key}.pdf`]]) {
  await c.evaluate(`document.getElementById(${JSON.stringify(id)}).click()`); await pause(1700);
  const data=execFileSync('adb',['exec-out','run-as','com.kauriram.energy','cat',`cache/${filename}`],{maxBuffer:10*1024*1024});
  if(filename.endsWith('.pdf'))assert.equal(data.subarray(0,4).toString(),'%PDF');else assert(data.toString().includes('DAILY_SUPPLY'));
  await writeFile(`${out}/${filename}`,data);files.push({filename,bytes:data.length});
  execFileSync('adb',['shell','input','keyevent','4']);await pause(350);
 }
 await shot('monthly-current-report');
 const evidence={version,restored,temporaryMissingFeederWarning:warning,restoredOriginalEvents:true,businessApply:false,defaultMonth:month,currentMonth:current,files};
 await writeFile(`${out}/monthly-ufr-phone.json`,JSON.stringify(evidence,null,2));console.log({restored,defaultMonth:month,currentMonth:current.text,files});
} finally { c.close(); }
