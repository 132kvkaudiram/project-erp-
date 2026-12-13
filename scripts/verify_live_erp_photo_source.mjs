// Real source OCR on original photographs using the saved, device-confirmed
// mesh. Browser verification is separate from Android APK acceptance.
// No SAP/AppSavy/database writes. Provider calls are real and consume quota.
import {createRequire} from 'node:module';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
const require=createRequire('C:/Users/Sandeep/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/package.json');
const {chromium}=require('playwright');
const version=JSON.parse(await readFile('package.json','utf8')).version;
const cases=[
 {name:'tilted',file:'C:/Users/Sandeep/Downloads/IMG_20261205_232744_HDR.jpg',hours:process.argv.includes('--full')?[18,19,20,21,22]:[22],snapshot:'verification/mobile-keys-1.4.16/vivo-final-verified-peak/report.json'},
 {name:'clean',file:'C:/Users/Sandeep/Downloads/IMG_20261205_231324_1.jpg',hours:[9],snapshot:'verification/mobile-keys-1.4.16/vivo-final-verified-clean/report.json'}
];
const tag=process.argv.find(a=>a.startsWith('--tag='))?.slice(6)||'first';
if(!/^[a-z0-9-]{1,40}$/.test(tag))throw Error('Invalid test tag');
const out=`verification/mobile-keys-${version}/browser-live-${process.argv.includes('--full')?'full':'focused'}-${tag}`;
await mkdir(out,{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:5396,strictPort:true}});
server.middlewares.use((req,res,next)=>{if(req.url==='/live-erp-test'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html><body></body></html>')}next()});
await server.listen();
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const allowed=new Set(['generativelanguage.googleapis.com','coarena.ai','api.euron.one','api.groq.com','openrouter.ai','tokenharbor.ai','api.tokenharbor.ai']);
try{
 const context=await browser.newContext();
 const requests=[];
 // Real HTTP transport with CORS response headers for the local harness.
 // Never log request headers, keys, body, or provider response text.
 await context.route(u=>allowed.has(u.hostname),async route=>{
  const req=route.request(),host=new URL(req.url()).hostname;
  const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST,GET,OPTIONS'};
  if(req.method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return}
  const r={provider:host,at:Date.now()};requests.push(r);
  try{const response=await route.fetch({timeout:70000});r.status=response.status();await route.fulfill({response,headers:{...response.headers(),...cors}})}catch{r.status='transport-failure';await route.abort().catch(()=>{})}
 });
 const page=await context.newPage();
 await page.goto('http://127.0.0.1:5396/live-erp-test');
 for(const item of cases){
  requests.length=0;
  const uri='data:image/jpeg;base64,'+(await readFile(item.file)).toString('base64'),snap=JSON.parse(await readFile(item.snapshot,'utf8'));
  const result=await page.evaluate(async ({uri,hours,snapshot})=>{
   const [{makeCanvas},{rotateOcrCanvas},{rectifyGridCanvas},{rectifyMeshCanvas},{readCloudErpGrid}]=await Promise.all(['erpStripScan','ocrCanvasRotation','erpGridAlignment','erpGridMesh','cloudGridOcr'].map(k=>import('/src/lib/'+k+'.js')));
   const original=(await makeCanvas(uri,4608)).el,source=rotateOcrCanvas(original,snapshot.alignment.outerDetection.rotation/90);
   const {corners,mesh}=snapshot.alignment,flat=await rectifyGridCanvas(source,corners);
   const corrected=await rectifyMeshCanvas(flat,mesh,{originalSource:source,sourceQuad:corners});
   const cal={...snapshot,manualGrid:true,canvas:{el:corrected,ctx:corrected.getContext('2d'),w:corrected.width,h:corrected.height},alignment:{...snapshot.alignment,originalCanvas:source}};
   return readCloudErpGrid(cal,hours,{provider:'gemini',phaseMode:'reference',preferredPhase:'Y',temperatureAnchor:'oil',original:true});
  },{uri,hours:item.hours,snapshot:snap.alignment});
  const cleaned=JSON.parse(JSON.stringify(result,(k,v)=>k==='photo'?undefined:v));
  const report={version,mode:'browser-source-live',photo:item.file,hours:item.hours,gridAudit:snap.gridAudit,result:cleaned,requests:[...requests],applied:false,sapUpload:false};
  await writeFile(out+'/'+item.name+'.json',JSON.stringify(report,null,2));
  console.log(item.name,{filled:result.readings.filter(r=>r.value!=='').length,total:result.readings.length,models:result.models,target:result.readings.find(r=>r.key==='CUR_TFII'&&r.hour===22)?.value,errors:result.errors,requests:requests.length});
 }
}finally{await browser.close();await server.close()}
