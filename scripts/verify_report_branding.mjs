// Render real report exports in an isolated local browser. No app records,
// provider calls, phone access, upload, or recipient messages are involved.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';

const root=process.cwd(),version=JSON.parse(await fs.readFile('package.json','utf8')).version;
const chosenTheme=process.argv[2]||'saffron';
assert(['saffron','teal'].includes(chosenTheme));
const out=path.resolve(`verification/mobile-keys-${version}/browser-reports/${chosenTheme}`);
await fs.mkdir(out,{recursive:true});
const require=createRequire('C:/Users/Sandeep/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/package.json');
const {chromium}=require('playwright');
const entry=`
import React from 'react';import {createRoot} from 'react-dom/client';
import * as pdf from '/src/lib/pdf.js';
import {pdfDocToJpgBlob} from '/src/lib/pdfToJpg.js';
import * as pdfjs from 'pdfjs-dist';import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.js?worker';
import PrintDaily,{PrintLayout} from '/src/components/PrintDaily.jsx';
import {computeMonthRange} from '/src/lib/calc.js';
import {TrippingPrintLayout} from '/src/components/TrippingReport.jsx';
import {DEFAULT_FEEDERS,DEFAULT_STATION,rowKey} from '/src/config/feeders.js';
import {generateSupplyImageBlob} from '/src/lib/supplyImageGen.js';
import {buildSupplyExport} from '/src/lib/supplyExport.js';
import {emptySupplyRecord} from '/src/lib/supplyDb.js';
import {emptyTrippingRecord,TRIPPING_FEEDERS} from '/src/lib/tripping.js';
import {generateMaximumLoad33Image} from '/src/lib/maximumLoad33.js';
import '/src/index.css';
import {initializeTheme,setTheme,getTheme,getReportTheme} from '/src/config/themePalette.js';
initializeTheme();
pdfjs.GlobalWorkerOptions.workerPort=new PdfWorker();
const station={...DEFAULT_STATION,nameEn:'132/33 KV SUBSTATION KAURIRAM',divisionEn:'Transmission Division-II, Gorakhpur'};
const rows={};let i=0;for(const feeder of DEFAULT_FEEDERS)for(const line of feeder.lines){rows[rowKey(feeder.id,line.dir)]={prev:(931.483+i*10).toFixed(3),curr:(932.193+i*10).toFixed(3),mf:line.mf};i++}
const record={date:'23-10-2026',rows,remarks:'Report branding verification fixture. Original meter readings remain unchanged.',savedAt:null,maximumLoad33:{tf63Mva:'18.2',tf40Mva:'8.9',time:'19:00'}};
async function encoded(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(blob)})}
async function renderPdf(data){const doc=await pdfjs.getDocument({data:new Uint8Array(data)}).promise;const pages=[];for(let n=1;n<=doc.numPages;n++){const page=await doc.getPage(n),viewport=page.getViewport({scale:1.6}),canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);await page.render({canvasContext:ctx,viewport}).promise;const items=(await page.getTextContent()).items,text=items.map(v=>v.str),ops=await page.getOperatorList(),imageOperations=ops.fnArray.filter(v=>v===pdfjs.OPS.paintImageXObject||v===pdfjs.OPS.paintInlineImageXObject).length;pages.push({width:canvas.width,height:canvas.height,text,textBounds:items.filter(v=>v.str.trim()).map(v=>({text:v.str,x:v.transform[4],y:v.transform[5],w:v.width,h:v.height})),pageSize:[page.view[2],page.view[3]],imageOperations,png:canvas.toDataURL('image/png').split(',')[1],corner:Array.from(ctx.getImageData(0,0,1,1).data)});}return {pages:doc.numPages,rendered:pages}}
window.__reports={PrintLayout,computeMonthRange,TrippingPrintLayout,emptyTrippingRecord,TRIPPING_FEEDERS,setTheme,getTheme,getReportTheme,station,record,DEFAULT_FEEDERS,React,createRoot,PrintDaily,encoded,renderPdf,pdf,pdfDocToJpgBlob,generateSupplyImageBlob,buildSupplyExport,emptySupplyRecord,generateMaximumLoad33Image};
`;
await fs.writeFile(path.join(out,'entry.jsx'),entry);
const entryUrl='/'+path.relative(root,path.join(out,'entry.jsx')).replaceAll('\\','/');
const server=await createServer({configFile:false,root,logLevel:'error',plugins:[react()],optimizeDeps:{entries:[path.relative(root,path.join(out,'entry.jsx')).replaceAll('\\','/')]},server:{host:'127.0.0.1',port:5187,strictPort:true,hmr:false}});
await server.listen();const address=server.httpServer.address(),origin=`http://127.0.0.1:${address.port}`;
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const report={version,source:'current source, local Vite transforms',externalRequests:[],consoleErrors:[],businessWrites:0,phoneAccess:false,messagesSent:0,exports:{}};
async function savePdf(name,data){await fs.writeFile(path.join(out,`${name}.pdf`),Buffer.from(data,'base64'));const result=await page.evaluate(async data=>__reports.renderPdf(Array.from(Uint8Array.from(atob(data),c=>c.charCodeAt(0)))),data);for(let i=0;i<result.rendered.length;i++){const r=result.rendered[i];await fs.writeFile(path.join(out,`${name}-page-${i+1}.png`),Buffer.from(r.png,'base64'));delete r.png;}return result}
let page;
try{
 page=await browser.newPage({viewport:{width:1400,height:1050}});
 page.on('pageerror',e=>report.consoleErrors.push(e.message));
 await page.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===origin){if(url.pathname==='/__report_preview')return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"></head><body><div id="print-portal"></div></body></html>'});return route.continue()}report.externalRequests.push(`${url.origin}${url.pathname}`);return route.abort()});
 await page.addInitScript(()=>{window.__businessWrites=0;for(const name of ['put','add','delete','clear']){const fn=IDBObjectStore.prototype[name];IDBObjectStore.prototype[name]=function(...args){window.__businessWrites++;return fn.apply(this,args)}}});
 await page.goto(`${origin}/__report_preview`);
 await page.addScriptTag({type:'module',url:`${origin}${entryUrl}`});
 await page.waitForFunction(()=>window.__reports,{timeout:90000});
 // Exercise already-imported exporters across a runtime switch, not just a
 // fresh page with a different starting palette.
 report.theme=chosenTheme;
 report.runtimePalette=await page.evaluate(chosen=>{
   const a=__reports,build=()=>a.pdf.buildMonthlyDoc({openRec:a.record,closeRec:a.record,openDate:a.record.date,closeDate:a.record.date,feeders:a.DEFAULT_FEEDERS,station:a.station}).output();
   a.setTheme(chosen==='teal'?'saffron':'teal');const before=build();
   a.setTheme(chosen);const after=build();
   return {changed:before!==after,selected:a.getTheme(),root:document.documentElement.dataset.theme,header:a.getReportTheme().header};
 },chosenTheme);
 assert(report.runtimePalette.changed);assert.equal(report.runtimePalette.selected,chosenTheme);
 await page.evaluate(()=>{window.__draws=[];window.__texts=[];const draw=CanvasRenderingContext2D.prototype.drawImage,text=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.drawImage=function(img,...args){if((img instanceof HTMLImageElement&&img.src.includes('icon.png'))||(img instanceof HTMLCanvasElement&&this.globalAlpha>0&&this.globalAlpha<=.1)){const r=args.length===8?args.slice(4):args.length===4?args:[args[0],args[1],img.naturalWidth||img.width,img.naturalHeight||img.height],m=this.getTransform();__draws.push({asset:img.src||'local-watermark-canvas',alpha:this.globalAlpha,rect:r,transform:[m.a,m.b,m.c,m.d,m.e,m.f],canvas:[this.canvas.width,this.canvas.height]})}return draw.call(this,img,...args)};CanvasRenderingContext2D.prototype.fillText=function(value,x,y,maxWidth){const m=this.measureText(value),w=Math.min(m.width,maxWidth||Infinity),left=this.textAlign==='center'?x-w/2:this.textAlign==='right'?x-w:x;__texts.push({text:String(value),left,right:left+w,top:y-m.actualBoundingBoxAscent,bottom:y+m.actualBoundingBoxDescent,font:this.font});return maxWidth===undefined?text.call(this,value,x,y):text.call(this,value,x,y,maxWidth)}});
 const daily=await page.evaluate(async()=>{const a=__reports;__draws=[];__texts=[];const doc=await a.pdf.buildBrandedDailyDoc({rec:a.record,feeders:a.DEFAULT_FEEDERS,station:a.station});const jpeg=await a.pdfDocToJpgBlob(doc);return {pdf:await a.encoded(doc.output('blob')),jpg:await a.encoded(jpeg),pages:doc.getNumberOfPages(),watermarkAlpha:doc.output().match(/\/ca\s+[\d.]+/g),textSourceContainsDate:doc.output().includes('23 October'),imageAssets:Object.keys(doc.internal.collections.addImage_images||{}).length}});
 await fs.writeFile(path.join(out,'daily.jpg'),Buffer.from(daily.jpg,'base64'));
 const dailyPdf=await savePdf('daily',daily.pdf);delete daily.pdf;delete daily.jpg;report.exports.daily={...daily,...dailyPdf};
 assert.equal(daily.pages,1,'Default Daily report remains one A4 page');assert(daily.imageAssets>=2,'Daily PDF has header icon and transparent watermark assets');assert(daily.watermarkAlpha?.some(v=>/0\.0[1-9]/.test(v)),'Daily PDF uses low opacity watermark');
 const dailyText=dailyPdf.rendered.flatMap(p=>p.text).join(' ');assert(dailyText.includes('931.483'));assert(dailyText.includes('932.193'));assert(dailyText.includes('KAURIRAM'));
 const monthly=await page.evaluate(async()=>{const a=__reports;const doc=await a.pdf.buildBrandedMonthlyDoc({openRec:{...a.record,date:'01-10-2026'},closeRec:a.record,openDate:'01-10-2026',closeDate:'23-10-2026',feeders:a.DEFAULT_FEEDERS,station:a.station});return {pdf:await a.encoded(doc.output('blob')),jpg:await a.encoded(await a.pdfDocToJpgBlob(doc))}});
 await fs.writeFile(path.join(out,'monthly.jpg'),Buffer.from(monthly.jpg,'base64'));report.exports.monthly=await savePdf('monthly',monthly.pdf);assert.equal(report.exports.monthly.pages,1);
 const tripping=await page.evaluate(async()=>{const a=__reports;const record=a.emptyTrippingRecord('10-2026');for(let d=1;d<=31;d++)record.dailyCapHours[String(d).padStart(2,'0')+'-10-2026']='08:30';record.capacitorRunHours='263:30';record.supplyCoverage={savedDays:31,totalDays:31,complete:true,missingDates:[],incompleteDates:[]};record.erpCoverage={savedHours:744,expectedHours:744,complete:true};for(const f of a.TRIPPING_FEEDERS){record.tripping[f.id]={oc:12,ef:3,ocef:2,ufr:7};record.maxLoad[f.id]={load:'172',date:'12-10-2026',time:'18:00'}}for(const k of Object.keys(record.voltage))record.voltage[k]={value:k.startsWith('kv132')?'141':'33',date:'13-10-2026',time:'19:00'};window.__trippingFixture=record;const doc=await a.pdf.buildBrandedTrippingDoc({record,feeders:a.TRIPPING_FEEDERS,station:a.station,monthLabelStr:'October 2026'});return {pdf:await a.encoded(doc.output('blob')),jpg:await a.encoded(await a.pdfDocToJpgBlob(doc))}});
 await fs.writeFile(path.join(out,'tripping.jpg'),Buffer.from(tripping.jpg,'base64'));report.exports.tripping=await savePdf('tripping',tripping.pdf);
 const assertMonthly=r=>{assert.equal(r.pages,1,'31 capacitor days still fit one A4');const p=r.rendered[0],text=p.text.join(' ');assert.equal(p.text.filter(t=>t.includes('263:30')).length,1,'Monthly capacitor total occurs once');assert(!/UNRELATED DAILY|Daily Capacitor|08:30/.test(text),'No datewise capacitor values');assert(text.includes('12-10-2026')&&text.includes('18:00'));assert(text.includes('13-10-2026')&&text.includes('19:00'));assert(p.imageOperations>=2,'Monthly tripping has logo and body watermark');for(const t of p.textBounds){assert(t.x>=0&&t.x+t.w<p.pageSize[0]+1&&t.y>10&&t.y+t.h<p.pageSize[1],'All text inside A4: '+t.text)}};
 assertMonthly(report.exports.tripping);
 const stress=await page.evaluate(async()=>{const a=__reports,r=structuredClone(__trippingFixture);r.capacitorRunHours='744:00';r.capacitorRunHoursManual=true;r.supplyCoverage={savedDays:0,totalDays:31,closed:true,missingDates:Object.keys(r.dailyCapHours),incompleteDates:Object.keys(r.dailyCapHours),totalsSource:'saved-monthly-report'};r.erpCoverage={savedHours:2,expectedHours:744,estimatedHours:2};const before=JSON.stringify(r);const doc=await a.pdf.buildBrandedTrippingDoc({record:r,feeders:a.TRIPPING_FEEDERS,station:a.station,monthLabelStr:'October 2026'});return {pdf:await a.encoded(doc.output('blob')),unchanged:JSON.stringify(r)===before}});
 report.exports.trippingStress=await savePdf('tripping-partial-manual',stress.pdf);assert(stress.unchanged);assert.equal(report.exports.trippingStress.pages,1);assert.equal(report.exports.trippingStress.rendered[0].text.filter(t=>t==='744:00').length,1);assert(!report.exports.trippingStress.rendered[0].text.some(t=>t==='263:30'));for(const t of report.exports.trippingStress.rendered[0].textBounds)assert(t.y>10&&t.y+t.h<842,'Stress text stays on A4: '+t.text);
 // Real HTML print component, no data-loading/sync effects.
 await page.evaluate(()=>{const a=__reports;const node=document.createElement('div');node.id='root';document.body.appendChild(node);window.__trippingRoot=a.createRoot(node);__trippingRoot.render(a.React.createElement(a.TrippingPrintLayout,{record:__trippingFixture,station:a.station,monthLabelStr:'October 2026'}));document.body.classList.add('print-tripping');document.getElementById('print-portal').innerHTML='<div id="print-root-daily">UNRELATED DAILY PRINT MUST BE HIDDEN</div>'});
 await page.waitForSelector('.tripping-print-sheet',{state:'attached'});await page.emulateMedia({media:'print'});await page.evaluate(()=>Promise.all(Array.from(document.images).map(i=>i.decode().catch(()=>{}))));
 for(const backgrounds of [false,true]){const name='tripping-print-backgrounds-'+backgrounds,bytes=await page.pdf({format:'A4',printBackground:backgrounds,preferCSSPageSize:true});report.exports[name]=await savePdf(name,bytes.toString('base64'));assertMonthly(report.exports[name]);}
 await page.evaluate(()=>{__trippingRoot.unmount();document.getElementById('root').remove();document.getElementById('print-portal').innerHTML='';document.body.classList.remove('print-tripping')});await page.emulateMedia({media:'screen'});

 for(const kind of ['supply','mva']){
  const data=await page.evaluate(async kind=>{const a=__reports;__draws=[];__texts=[];const record=kind==='supply'?a.emptySupplyRecord('23-10-2026'):a.record;const blob=kind==='supply'?await a.generateSupplyImageBlob(record,a.station):await a.generateMaximumLoad33Image(record,a.station);const bitmap=await createImageBitmap(blob);return {jpg:await a.encoded(blob),width:bitmap.width,height:bitmap.height,draws:__draws,text:__texts}},kind);
  await fs.writeFile(path.join(out,`${kind}.jpg`),Buffer.from(data.jpg,'base64'));delete data.jpg;report.exports[kind]=data;
  const headers=data.draws.filter(v=>v.alpha>.5),watermarks=data.draws.filter(v=>v.alpha>0&&v.alpha<=.1);assert.equal(headers.length,1,`${kind} has one header logo`);assert(watermarks.length>=1,`${kind} has low opacity icon watermark`);
  const [x,y,w,h]=headers[0].rect;assert.deepEqual(data.text.filter(t=>t.left<x+w&&t.right>x&&t.top<y+h&&t.bottom>y),[],`${kind} header text does not overlap logo`);
  const watermarkStart=kind==='supply'?210:300;for(const mark of watermarks){assert(mark.rect[1]>=watermarkStart-1,`${kind} watermark is below header`);assert(mark.rect[2]<=data.width+1);}
  if(kind==='mva'){assert(data.text.some(v=>v.text==='22-10-2026'));assert(data.text.some(v=>v.text==='27.1 MVA'));assert(!data.text.some(v=>/19:00|Peak time|Generated|18\.2|8\.9/.test(v.text)));}
 }
 const supplyPdf=await page.evaluate(async()=>{const a=__reports,r=await a.buildSupplyExport(a.emptySupplyRecord('23-10-2026'),a.station,'pdf');return a.encoded(r.blob)});report.exports.supply.pdf=await savePdf('supply',supplyPdf);assert.equal(report.exports.supply.pdf.pages,1);
 await page.evaluate(async()=>{const a=__reports;window.__printRoot=a.createRoot(document.getElementById('print-portal'));__printRoot.render(a.React.createElement(a.PrintDaily,{feeders:a.DEFAULT_FEEDERS,station:a.station}));await new Promise(r=>setTimeout(r,300));window.dispatchEvent(new CustomEvent('substation:print-daily',{detail:{record:a.record}}))});
 await page.waitForFunction(()=>document.querySelector('#print-root-daily .print-table tbody tr'));await page.emulateMedia({media:'print'});await page.evaluate(()=>document.body.classList.add('print-daily'));await page.evaluate(()=>Promise.all(Array.from(document.images).map(i=>i.decode().catch(()=>{}))));
 const html=await page.evaluate(()=>{const root=document.querySelector('#print-root-daily'),mark=root.querySelector('.print-daily-watermark'),header=root.querySelector('.print-header'),logo=root.querySelector('.print-daily-letterhead img');const rect=e=>e?{x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y,width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}:null;return {root:rect(root),header:rect(header),logo:rect(logo),watermark:rect(mark),watermarkOpacity:mark?Number(getComputedStyle(mark).opacity):null,watermarkTag:mark?.tagName,imageLoaded:mark?.complete&&mark?.naturalWidth>0,businessWrites:__businessWrites}});report.exports.daily.htmlPrint=html;assert.equal(html.watermarkTag,'IMG','HTML watermark is a foreground image and survives backgrounds disabled');assert(html.imageLoaded);assert(html.watermarkOpacity>0&&html.watermarkOpacity<=.1);assert(html.logo,'HTML letterhead has logo');
 for(const backgrounds of [false,true]){const name=`daily-print-backgrounds-${backgrounds}`,pdf=await page.pdf({format:'A4',landscape:true,printBackground:backgrounds,preferCSSPageSize:true});report.exports.daily[name]=await savePdf(name,pdf.toString('base64'));assert.equal(report.exports.daily[name].pages,1,'HTML Daily print remains one page');assert(report.exports.daily[name].rendered[0].imageOperations>=2,'Printed PDF contains both header icon and watermark when backgrounds are disabled or enabled');}
 await page.evaluate(()=>{const a=__reports;__printRoot.unmount();document.body.classList.remove('print-daily');const node=document.createElement('div');node.id='print-root-monthly';node.className='print-sheet';document.getElementById('print-portal').appendChild(node);const root=a.createRoot(node);root.render(a.React.createElement(a.PrintLayout,{title:a.station.name,subtitle:a.station.division,rightTitle:'Monthly Energy Report',rightSubtitle:'October 2026',c:a.computeMonthRange(a.record,a.record,a.DEFAULT_FEEDERS),remarks:'Verification fixture only',mode:'monthly'}));document.body.classList.add('print-monthly')});
 await page.waitForSelector('#print-root-monthly .print-daily-watermark',{state:'attached'});await page.evaluate(()=>Promise.all(Array.from(document.images).map(i=>i.decode().catch(()=>{}))));
 for(const backgrounds of [false,true]){const name='monthly-print-backgrounds-'+backgrounds,bytes=await page.pdf({format:'A4',landscape:true,printBackground:backgrounds,preferCSSPageSize:true});report.exports[name]=await savePdf(name,bytes.toString('base64'));assert.equal(report.exports[name].pages,1);assert(report.exports[name].rendered[0].imageOperations>=2,'Monthly HTML watermark remains when backgrounds off');}
 for(const name of ['daily','monthly','tripping','supply','mva']){const bytes=await fs.readFile(path.join(out,name+'.jpg'));const size=await page.evaluate(async b64=>{const blob=await(await fetch('data:image/jpeg;base64,'+b64)).blob(),b=await createImageBitmap(blob);const r={width:b.width,height:b.height,bytes:blob.size};b.close();return r},bytes.toString('base64'));report.exports[name].jpgSize=size;assert(Math.max(size.width,size.height)>2100,name+' high resolution');if(['daily','monthly','tripping'].includes(name))assert(Math.min(size.width,size.height)>=2480,name+' A4 300 DPI');}
 report.businessWrites=await page.evaluate('__businessWrites');assert.equal(report.businessWrites,0);assert.deepEqual(report.externalRequests,[]);assert.deepEqual(report.consoleErrors,[]);report.passed=true;
}catch(e){report.error=e.stack;process.exitCode=1}
finally{await browser.close();await server.close();await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,error:report.error,businessWrites:report.businessWrites,externalRequests:report.externalRequests,exports:Object.fromEntries(Object.entries(report.exports).map(([k,v])=>[k,{pages:v.pages,width:v.width,height:v.height,logoDraws:v.draws?.length}]))},null,2))}
