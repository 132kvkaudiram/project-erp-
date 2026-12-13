// Actual Android APK photo test. Never clicks Apply, Save, Push or SAP controls.
// One photo/mode per invocation; root owns ADB forwarding and device interaction.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {connectMobile} from './mobile_cdp.mjs';
import {build} from 'esbuild';

const {values:arg}=parseArgs({options:{photo:{type:'string'},mode:{type:'string'},date:{type:'string'},hours:{type:'string',default:'1-4'},provider:{type:'string',default:'openrouter'},scan:{type:'boolean',default:false},corners:{type:'string'},out:{type:'string'},port:{type:'string',default:'9223'},'zoom-check':{type:'boolean',default:false},'correction-id':{type:'string'},'date-unconfirmed':{type:'boolean',default:false},help:{type:'boolean'}}});
if(arg.help){console.log('node scripts/mobile_photo_suite_verify.mjs --photo "C:/...jpg" --mode daily|erp --date YYYY-MM-DD [--hours 1-4] [--provider openrouter|groq|gemini|offline] [--scan] [--date-unconfirmed] [--corners "[[x,y],[x,y],[x,y],[x,y]]"] [--out unique-directory]');process.exit(0)}
assert(arg.photo&&['daily','erp'].includes(arg.mode),'Supply --photo and --mode daily|erp');
assert(/^\d{4}-\d{2}-\d{2}$/.test(arg.date||''),'Supply the reading --date YYYY-MM-DD (use --date-unconfirmed for filename-only context)');
assert(['openrouter','groq','gemini','tokenharbor','offline'].includes(arg.provider),'Unknown provider');
const hours=[...new Set(arg.hours.split(',').flatMap(part=>{const bits=part.split('-').map(Number);return bits.length===1?bits:Array.from({length:Math.max(0,bits[1]-bits[0]+1)},(_,i)=>bits[0]+i)}))].sort((a,b)=>a-b);
assert(hours.length&&hours.length<=8&&hours.every(h=>Number.isInteger(h)&&h>=1&&h<=24),'ERP hours must be 1–8 whole hours from 1 through 24');
const corners=arg.corners?JSON.parse(arg.corners).map(p=>Array.isArray(p)?{x:p[0],y:p[1]}:p):null;
if(corners)assert(corners.length===4&&corners.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)),'Corners must be four source-pixel coordinates, TL TR BR BL');
const version=JSON.parse(await readFile('package.json','utf8')).version;
const name=path.basename(arg.photo),stem=name.replace(/\.[^.]+$/,'').replace(/[^\w-]+/g,'_');
const out=arg.out||`verification/mobile-keys-${version}/photo-suite/${stem}-${arg.mode}-${new Date().toISOString().replace(/[:.]/g,'-')}`;
await mkdir(out,{recursive:true});
// Explicit output directories may exist, but never silently replace a result.
try{await readFile(`${out}/report.json`);throw Error('Output already contains report.json; choose a new --out')}catch(e){if(e.code!=='ENOENT')throw e}
const image=await readFile(arg.photo),c=await connectMobile({port:Number(arg.port)}),pause=ms=>new Promise(r=>setTimeout(r,ms));
const panel=`[data-offline-ocr="${arg.mode}"]`,modal=arg.mode==='daily'?'[data-daily-grid-align]':'[data-erp-grid-align]';
const report={version,photo:name,bytes:image.length,mode:arg.mode,readingDate:arg.date,dateConfirmed:!arg['date-unconfirmed'],hours:arg.mode==='erp'?hours:undefined,requestedProvider:arg.provider,requestedScan:arg.scan,applied:false,savedBusinessRecords:false,sapUpload:false};
const audit=arg.mode==='erp';
const heapSamples=[];
let heapTimer=null,heapPending=false;
const sampleHeap=async()=>{if(heapPending)return;heapPending=true;try{const {usedSize}=await c.send('Runtime.getHeapUsage',{},5000);if(Number.isFinite(usedSize))heapSamples.push(usedSize)}catch{}finally{heapPending=false}};
let backupReady=false,scanStarted=false,finished=false,failure=null;
const click=async(label,scope='document')=>c.evaluate(`(()=>{const p=${scope==='document'?'document':`document.querySelector(${JSON.stringify(scope)})`};const b=[...p.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(label)}));if(!b||b.disabled)throw Error('Unavailable test control: '+${JSON.stringify(label)});b.click();return true})()`);
const input=async(selector,value)=>{await c.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing test input');Object.getOwnPropertyDescriptor(e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(100)};
const shot=async(name)=>{const {data}=await c.send('Page.captureScreenshot',{},60000);await writeFile(`${out}/${name}.png`,Buffer.from(data,'base64'))};
const saveDataImage=async(selector,file,attribute='src')=>{const uri=await c.evaluate(`(async()=>{const uri=document.querySelector(${JSON.stringify(selector)})?.getAttribute(${JSON.stringify(attribute)});if(!uri?.startsWith('blob:'))return uri;const blob=await(await fetch(uri)).blob();return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob)})})()`,60000);if(uri?.startsWith('data:image/')){await writeFile(`${out}/${file}`,Buffer.from(uri.slice(uri.indexOf(',')+1),'base64'));return true}return false};
const progress=()=>c.evaluate(`(()=>{const p=document.querySelector(${JSON.stringify(panel)}),m=document.querySelector(${JSON.stringify(modal)});return {busy:!!p?.querySelector('[aria-label="OCR विकल्प"]')?.disabled,alignBusy:!!m?.querySelector('[role="status"]'),aligned:!!m?.querySelector('[data-grid-detection]'),modal:!!m,lines:m?.querySelectorAll('[data-grid-line]').length||0,status:(m?.querySelector('[role="status"]')||p?.querySelector('[role="status"]'))?.innerText||'',error:(m?.querySelector('[role="alert"]')||p?.querySelector('[role="alert"]'))?.innerText||'',footer:m?.querySelector('[data-grid-footer]')?.innerText?.slice(0,800),overflow:document.documentElement.scrollWidth-innerWidth}})()`,60000);

try{
 report.info=await c.evaluate(`window.Capacitor.nativePromise('App','getInfo',{})`);assert.equal(report.info.version,version);
 assert(!await c.evaluate('!!window.__photoSuite?.backedUp'),'A previous photo-suite scan backup still needs recovery; do not overwrite it');
 // Helpers always walk the committed React root; a DOM fiber may be the stale alternate.
 await c.evaluate(`(()=>{const s=window.__photoSuite={};s.root=()=>{const e=document.querySelector('[data-offline-ocr]');if(!e)return null;let f=e[Object.keys(e).find(k=>k.startsWith('__reactFiber'))];while(f?.return)f=f.return;return f?.stateNode?.current||f};s.find=test=>{const q=[s.root()];while(q.length){const f=q.pop();if(!f)continue;if(f.sibling)q.push(f.sibling);if(f.child)q.push(f.child);if(typeof f.type==='function'&&test(f))return f}return null};s.panel=()=>s.find(f=>f.memoizedProps?.mode===${JSON.stringify(arg.mode)});s.cal=()=>{const f=s.find(f=>f.memoizedProps?.onAligned&&f.memoizedProps?.onCancel&&!!f.memoizedProps.dailyRows===${arg.mode==='daily'});for(let h=f?.memoizedState;h;h=h.next)if(h.memoizedState?.xs&&h.memoizedState?.ys&&h.memoizedState?.alignment)return h.memoizedState;return null};s.result=()=>{for(let h=s.panel()?.memoizedState;h;h=h.next){const v=h.memoizedState;if(v?.readings&&v?.samples)return v}return null};s.clean=value=>JSON.parse(JSON.stringify(value,(key,v)=>['canvas','originalCanvas','binary','photo','imageUrl','uri','traceUri'].includes(key)||typeof v==='string'&&v.startsWith('data:image/')?undefined:v));s.open=async name=>{const available=await indexedDB.databases();if(!available.some(d=>d.name===name))return null;return await new Promise((resolve,reject)=>{const r=indexedDB.open(name);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})};s.hash=async value=>{const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));return [...new Uint8Array(b)].map(v=>v.toString(16).padStart(2,'0')).join('')};s.business=async()=>{const result={};const local=Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('erp_uploaded_')||['erp_last_scan_snap','kauriram_sap_auto_last'].includes(k)).sort().map(k=>[k,localStorage.getItem(k)]));result.local=await s.hash(local);for(const [name,stores] of [['SubstationEnergyLog',['days']],['KauriramEnergyLog',['erp_sets','supply','tripping','remarks_events']]]){const db=await s.open(name);if(!db)continue;try{for(const store of stores){if(!db.objectStoreNames.contains(store))continue;const rows=await new Promise((resolve,reject)=>{const r=db.transaction(store).objectStore(store).openCursor(),a=[];r.onsuccess=()=>{const cur=r.result;if(cur){a.push([cur.key,cur.value]);cur.continue()}else resolve(a)};r.onerror=()=>reject(r.error)});result[name+'/'+store]={records:rows.length,sha256:await s.hash(rows)}}}finally{db.close()}}return result}})()`);
 const initial=await progress();assert(!initial.busy&&!initial.alignBusy,'Another photo/OCR operation is running; wait before testing');
 report.businessBefore=await c.evaluate('__photoSuite.business()',60000);
 // Back up only the scan cache this invocation can replace; never snapshot credentials.
 const key=`kauriram_${arg.mode}_${arg.provider==='offline'?'offline':'cloud'}_grid_last`;
 await c.evaluate(`(async()=>{const s=__photoSuite;s.key=${JSON.stringify(key)};s.local=localStorage.getItem(s.key);s.provider=localStorage.getItem('ocr_scan_choice');const db=await s.open('KauriramOcrReview');s.hadStore=!!db?.objectStoreNames.contains('scans');s.record=s.hadStore?await new Promise((resolve,reject)=>{const r=db.transaction('scans').objectStore('scans').get(s.key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)}):undefined;db?.close();s.backedUp=true})()`,60000);backupReady=true;
 await c.evaluate(`document.querySelector('[aria-label="Close grid alignment"]')?.click()`);
 if(!await c.evaluate(`!!document.querySelector(${JSON.stringify(panel)})`)){await click('☰');await pause(100);await click(arg.mode==='daily'?'Daily Energy':'Upload to ERP');await pause(400)}
 await input('input[type=date]',arg.date);
 let context;for(let i=0;i<100;i++){context=await c.evaluate(`(()=>{const p=__photoSuite.panel()?.memoizedProps;return {date:p?.selectedDate,existing:p?.existingReadings||{},feeders:p?.feeders?.length}})()`);if(context.date===arg.date)break;await pause(100)}assert.equal(context.date,arg.date,'Date change not applied');await pause(600);
 report.context=await c.evaluate(`(()=>{const p=__photoSuite.panel()?.memoizedProps;return {date:p?.selectedDate,existingReadings:p?.existingReadings||{}}})()`);
 await input(`${panel} [aria-label="OCR विकल्प"]`,arg.provider);
 if(arg.mode==='erp'){
  await input(`${panel} [aria-label="Grid phase mode"]`,'reference');
  if(await c.evaluate(`!!document.querySelector(${JSON.stringify(panel+' [aria-label="Grid reference phase"]')})`))await input(`${panel} [aria-label="Grid reference phase"]`,'Y');
  for(let h=1;h<=24;h++){await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button[aria-pressed]')].find(b=>Number(b.innerText.replace('●','').trim())===${h});if(!b)throw Error('Missing ERP hour ${h}');if((b.getAttribute('aria-pressed')==='true')!==${hours.includes(h)})b.click()})()`);await pause(25)}
 }
 // Capture provider/model metadata only; headers, keys and response contents stay on device.
 await c.evaluate(`(()=>{const s=__photoSuite;s.calls=[];s.native=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,args,...rest){if(plugin==='CapacitorHttp'&&/tokenharbor.ai|openrouter.ai|api.groq.com|generativelanguage.googleapis.com|coarena.ai|api.euron.one/.test(args?.url||'')){let d={};try{d=typeof args.data==='string'?JSON.parse(args.data):args.data||{}}catch{}s.calls.push({provider:new URL(args.url).hostname,model:d.model||args.url.split('/models/')[1]?.split(':')[0],at:Date.now(),reasoning:d.reasoning?.effort})}return s.native.call(this,plugin,method,args,...rest)}})()`);
 const alignStart=Date.now();
 if(audit){await sampleHeap();heapTimer=setInterval(()=>void sampleHeap(),200);}
 await c.evaluate(`(async()=>{const blob=await(await fetch('data:image/jpeg;base64,${image.toString('base64')}')).blob(),dt=new DataTransfer();dt.items.add(new File([blob],${JSON.stringify(name)},{type:'image/jpeg'}));const e=document.querySelector(${JSON.stringify(panel+' input[type=file]')});if(!e)throw Error('Missing actual photo input');e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}));return {bytes:blob.size}})()`,60000);
 let p,seenBusy=false;for(let i=0;i<240;i++){p=await progress();seenBusy ||= p.alignBusy;if(p.aligned||p.error||seenBusy&&p.modal&&!p.alignBusy)break;if(i%40===0)console.log({stage:'alignment',photo:name,mode:arg.mode,status:p.status});await pause(250)}
 report.initialAutomaticSelection=!!p.aligned;
 if(corners){
  report.manualCorners=corners;report.manualSelectionApplied=true;await shot('before-manual-selection');
  await c.evaluate(`document.querySelector(${JSON.stringify(modal+' [data-grid-source-corners]')})?.click()`);await pause(150);
  for(let i=0;i<6;i++){const zoomed=await c.evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(modal+' [aria-label="Zoom out grid"]')});if(!b||b.disabled)return false;b.click();return true})()`);if(!zoomed)break;await pause(80)}
  // Drag actual corner handles at 1x fit, using the app's pointer handlers.
  // No calibration/reading state is fabricated or injected into React.
  for(let i=0;i<4;i++){
   const pts=await c.evaluate(`(()=>{const m=document.querySelector(${JSON.stringify(modal)}),svg=m.querySelector('[data-grid-surface]'),circle=m.querySelector('[data-grid-corner="${i}"] circle'),p=svg.createSVGPoint();p.x=Number(circle.getAttribute('cx'));p.y=Number(circle.getAttribute('cy'));const a=p.matrixTransform(svg.getScreenCTM());p.x=${corners[i].x};p.y=${corners[i].y};const b=p.matrixTransform(svg.getScreenCTM());return {a:{x:a.x,y:a.y},b:{x:b.x,y:b.y}}})()`);
   await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[pts.a]});
   for(let step=1;step<=8;step++){await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:pts.a.x+(pts.b.x-pts.a.x)*step/8,y:pts.a.y+(pts.b.y-pts.a.y)*step/8}]});await pause(25)}
   await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await pause(100);
   const actual=await c.evaluate(`(()=>{const c=document.querySelector(${JSON.stringify(modal+' [data-grid-corner="'+i+'"] circle')});return {x:Number(c.getAttribute('cx')),y:Number(c.getAttribute('cy'))}})()`);
   assert(Math.hypot(actual.x-corners[i].x,actual.y-corners[i].y)<12,`Manual corner ${i} did not reach its source-pixel target`);
  }
  await click('लाइनें अपने-आप मिलाएँ',modal);await pause(100);
  for(let i=0;i<240;i++){p=await progress();if(p.aligned||p.error)break;await pause(250)}
 }
 report.alignmentMs=Date.now()-alignStart;report.alignmentUi=p;
 if(heapTimer){clearInterval(heapTimer);heapTimer=null;await sampleHeap();report.alignHeap={baselineBytes:heapSamples[0]??null,peakSampleBytes:heapSamples.length?Math.max(...heapSamples):null,finalBytes:heapSamples.at(-1)??null,samples:heapSamples.length,method:'CDP Runtime.getHeapUsage, 200 ms interval'};}
 report.alignment=await c.evaluate(`(()=>{const v=__photoSuite.cal();return v?{w:v.w,h:v.h,columns:v.xs.length-1,rows:v.ys.length-1,xs:v.xs,ys:v.ys,readBoth:v.dailyReadBoth,preserveEdges:v.preserveCellEdges,dailyAlignment:v.dailyAlignment,alignment:__photoSuite.clean(v.alignment)}:null})()`,60000);
 if(audit&&report.alignment){
  const diagnostic=await build({stdin:{contents:"import {assessGridReview} from './src/lib/erpGridReview.js'; globalThis.__auditReview=(cal,hours,feederBlockShift=false)=>{const SHEET_ROWS=[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,18.5,19,19.5,20,20.5,21,21.5,22,23,24];const rowIndices=SHEET_ROWS.map((h,i)=>hours.includes(h)?i:-1).filter(i=>i>=0);return {columnDetection:cal.columnDetection,columnRegistration:cal.columnRegistration,advisory:assessGridReview(cal,{rowIndices}),strict:assessGridReview(cal,{rowIndices,enforceAuditRules:true,feederBlockShift})}};",resolveDir:process.cwd()},bundle:true,write:false,format:'iife',platform:'browser',logLevel:'silent'});
  await c.evaluate(diagnostic.outputFiles[0].text);
  report.gridAudit=await c.evaluate(`__auditReview(__photoSuite.cal(),${JSON.stringify(hours)})`,30000);
  await c.evaluate('delete globalThis.__auditReview');
 }
 await shot('grid');await saveDataImage(`${modal} [data-grid-photo]`,'grid-flat.png','href');
 report.selectionCloudCalls=await c.evaluate('__photoSuite.calls.length');
 if(!report.alignment){report.manualSelectionRequired=true;report.scanSkippedReason='Automatic selection did not produce a calibrated table; no OCR request sent.';finished=true;}
 else{
  assert.equal(report.alignment.columns,arg.mode==='daily'?2:64);assert.equal(report.alignment.rows,arg.mode==='daily'?22:28);
  if(arg.mode==='daily')assert(report.alignment.readBoth,'Daily must read Previous and Present together');
  const confirm=await c.evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(modal+' [data-grid-confirm]')});return !!b&&!b.disabled&&!b.innerText.includes('त्रुटि')})()`);
  if(!confirm){report.scanSkippedReason='Grid review blocks confirmation; manual correction required.';finished=true;}
  else{
   await c.evaluate(`document.querySelector(${JSON.stringify(modal+' [data-grid-confirm]')}).click()`);
   for(let n=0;n<120;n++){if(!await c.evaluate(`!!document.querySelector(${JSON.stringify(modal)})`))break;await pause(250);}
   assert(!await c.evaluate(`!!document.querySelector(${JSON.stringify(modal)})`),'Grid handoff did not finish');
   if(arg.provider!=='offline'){
    await c.evaluate(`(()=>{const s=[...document.querySelector(${JSON.stringify(panel)}).querySelectorAll('summary')].find(s=>s.innerText.includes('रंग, contrast'));if(s)s.parentElement.open=true})()`);
    await click('भेजे जाने वाले बॉक्स',panel);await pause(100);await saveDataImage(`${panel} img[alt="Cloud को भेजे जाने वाले labelled grayscale बॉक्स"]`,'request-preview.jpg');
   }
   if(arg.scan){
    const start=Date.now();await click(arg.mode==='erp'?`चुने ${hours.length} घंटे पढ़ें`:'वर्तमान पढ़ें',panel);scanStarted=true;await pause(150);
    // Poll only compact UI state. Image-heavy React result is read once after completion.
    for(let i=0;i<540;i++){p=await progress();if(!p.busy)break;if(i%40===0)console.log({stage:'ocr',photo:name,mode:arg.mode,status:p.status});await pause(500)}
    report.scanMs=Date.now()-start;report.resultUi=p;assert(!p.busy,'OCR exceeded test deadline');
    report.result=await c.evaluate('__photoSuite.clean(__photoSuite.result())',60000);
    report.requests=await c.evaluate('__photoSuite.calls');
    assert(report.result?.readings?.length,'OCR finished without a reading result; see resultUi.error');
    if(arg.mode==='erp')assert(report.result.readings.every(r=>Number.isInteger(Number(r.hour))&&hours.includes(Number(r.hour))),'Unexpected hour, including half-hour, leaked into results');
    const rs=report.result.readings;report.counts={filled:rs.filter(r=>r.value!=='').length,total:rs.length,review:rs.filter(r=>r.value==='').length,estimatedTemperatures:rs.filter(r=>r.temperatureEstimate).length,statuses:rs.reduce((a,r)=>(a[r.status]=(a[r.status]||0)+1,a),{})};
    await shot('ocr-result');
    if(arg['zoom-check']){
     const calls=await c.evaluate('__photoSuite.calls.length');
     await c.evaluate(`document.querySelector(${JSON.stringify(panel+' tbody [data-zoom-thumbnail]')}).click()`);
     for(let n=0;n<100;n++){if(await c.evaluate(`!!document.querySelector('[data-zoom-image]')?.naturalWidth`))break;await pause(100)}
     const beforeZoom=await c.evaluate(`(()=>{const img=document.querySelector('[data-zoom-image]');return {w:img.naturalWidth,h:img.naturalHeight,transform:img.style.transform}})()`);assert(beforeZoom.w>0);
     await c.evaluate(`document.querySelector('[data-image-zoom-viewer] [aria-label="Zoom in"]').click()`);await pause(100);
     const zoomed=await c.evaluate(`document.querySelector('[data-zoom-image]').style.transform`);assert.notEqual(zoomed,beforeZoom.transform);
     // Real touch pinch/drag events exercise Android WebView gesture handlers.
     const box=await c.evaluate(`(()=>{const r=document.querySelector('[data-zoom-stage]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
     await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x-30,y:box.y},{x:box.x+30,y:box.y}]});
     await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:box.x-60,y:box.y},{x:box.x+60,y:box.y}]});
     await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await pause(100);
     const pinched=await c.evaluate(`document.querySelector('[data-zoom-image]').style.transform`);assert.notEqual(pinched,zoomed);
     await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[box]});await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:box.x+40,y:box.y}]});await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await pause(100);
     const panned=await c.evaluate(`document.querySelector('[data-zoom-image]').style.transform`);assert.notEqual(panned,pinched);
     await shot('box-zoom');await c.evaluate(`document.querySelector('[data-image-zoom-viewer] [aria-label="Reset zoom"]').click()`);await pause(100);
     const reset=await c.evaluate(`document.querySelector('[data-zoom-image]').style.transform`);assert.match(reset,/scale\(1\)/);
     const hasContext=await c.evaluate(`!!document.querySelector('[data-zoom-context]')`);if(hasContext){await c.evaluate(`document.querySelector('[data-zoom-context]').click()`);for(let n=0;n<100;n++){if(await c.evaluate(`!!document.querySelector('[data-zoom-image]')?.naturalWidth`))break;await pause(100)}await shot('full-photo-zoom');}
     await c.evaluate(`document.querySelector('[aria-label="Close zoom viewer"]').click()`);await pause(100);assert(!await c.evaluate(`!!document.querySelector('[data-image-zoom-viewer]')`));
     assert.equal(await c.evaluate('__photoSuite.calls.length'),calls,'Zoom must not call any OCR provider');
     report.zoom={nativeDimensions:beforeZoom,plus:true,pinch:true,pan:true,reset:true,fullPhoto:hasContext,closed:true,networkRequests:0};
    }
    if(arg['correction-id']){
     assert.equal(arg.mode,'daily');const id=arg['correction-id'],row=rs.find(r=>`r${r.hour}_${r.field}`===id);assert(row,'Missing correction target');
     const label=`${row.hour} ${row.key} ${row.field}`;
     await c.evaluate(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(panel+' input[aria-label]')})].find(e=>e.getAttribute('aria-label')===${JSON.stringify(label)});e.closest('tr').querySelector('[data-daily-correction-check]').click()})()`);await pause(150);
     for(let n=0;n<180;n++){p=await progress();if(!p.busy)break;if(n%40===0)console.log({stage:'correction',status:p.status});await pause(500)}assert(!p.busy,'Correction timed out');
     report.correctionUi=p;report.correctionResult=await c.evaluate('__photoSuite.clean(__photoSuite.result())',60000);report.requests=await c.evaluate('__photoSuite.calls');
     const changed=report.correctionResult.readings.find(r=>`r${r.hour}_${r.field}`===id);assert(changed.correction,'No correction proposal/evidence returned');assert.equal(changed.value,'','Correction must remain a review proposal');
     report.correctionReviewOnly=true;await shot('correction-result');
     await saveDataImage(`${panel} tbody tr img[alt*="${row.label||row.key}"]`,'correction-first-box.jpg').catch(()=>{});
    }
   }
   finished=true;
  }
 }
 report.contextUnchanged=await c.evaluate(`JSON.stringify(__photoSuite.panel()?.memoizedProps.existingReadings||{})===${JSON.stringify(JSON.stringify(report.context.existingReadings))}`);
 assert(report.contextUnchanged,'Daily/ERP form values changed during the test');
 report.businessAfter=await c.evaluate('__photoSuite.business()',60000);assert.deepEqual(report.businessAfter,report.businessBefore,'Business record hashes changed; do not claim scan-only verification');report.businessRecordsUnchanged=true;
}catch(error){failure=error;report.error=String(error.message).replace(/(?:sk-|gsk_|AQ\.|AIza)[A-Za-z0-9_.-]{12,}/g,'[redacted]');}
finally{
 if(heapTimer)clearInterval(heapTimer);
 // Do not restore a cache while a request can still finish and overwrite it.
 if(scanStarted&&!finished){
  try{let p=await progress();if(p.busy){await click('रोकें',panel);for(let i=0;i<60;i++){await pause(250);p=await progress();if(!p.busy)break}}report.stoppedAfterFailure=!p.busy}catch(e){report.stopError=String(e.message)}
 }
 if(backupReady){
  try{
   const p=await progress();if(p.busy)throw Error('Scan still active; backup retained in window.__photoSuite for manual recovery');
   report.previousScanRestored=await c.evaluate(`(async()=>{const s=__photoSuite;if(!s?.backedUp)return false;const db=await s.open('KauriramOcrReview');try{if(db?.objectStoreNames.contains('scans'))await new Promise((resolve,reject)=>{const tx=db.transaction('scans','readwrite'),st=tx.objectStore('scans');if(s.record===undefined)st.delete(s.key);else st.put(s.record,s.key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}finally{db?.close()}if(s.local===null)localStorage.removeItem(s.key);else localStorage.setItem(s.key,s.local);if(s.provider===null)localStorage.removeItem('ocr_scan_choice');else localStorage.setItem('ocr_scan_choice',s.provider);if(s.native)window.Capacitor.nativePromise=s.native;return true})()`,60000);
  }catch(e){report.restoreError=String(e.message);failure ||= e;}
 }
 await c.evaluate(`(()=>{const s=window.__photoSuite;if(s?.native)window.Capacitor.nativePromise=s.native;document.querySelector('[aria-label="Close grid alignment"]')?.click();if(${!!report.previousScanRestored})delete window.__photoSuite})()`).catch(()=>{});
 await writeFile(`${out}/report.json`,JSON.stringify(report,null,2));c.close();
}
console.log({out,photo:name,mode:arg.mode,alignmentMs:report.alignmentMs,autoSelected:!!report.alignment,manualSelectionRequired:report.manualSelectionRequired,scanMs:report.scanMs,counts:report.counts,scanSkippedReason:report.scanSkippedReason,businessRecordsUnchanged:report.businessRecordsUnchanged,previousScanRestored:report.previousScanRestored,error:report.error});
if(failure)process.exitCode=1;
