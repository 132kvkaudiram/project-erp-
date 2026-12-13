// Read-only, no API or station-record calls. Recreate the actual original
// camera pose and disputed triplet view for the two user photos.
import {createRequire} from 'node:module';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
const require=createRequire('C:/Users/Sandeep/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/package.json');
const {chromium}=require('playwright');
// Replay the exact confirmed phone mesh. The full mobile test separately
// exercises newly computed alignment; this visual audit isolates the crops.
const cases=[{name:'clean',file:'C:/Users/Sandeep/Downloads/IMG_20261205_231324_1.jpg',hour:9,snapshot:'verification/mobile-keys-1.4.16/vivo-final-verified-clean/report.json'},{name:'tilted',file:'C:/Users/Sandeep/Downloads/IMG_20261205_232744_HDR.jpg',hour:22,snapshot:'verification/mobile-keys-1.4.16/vivo-final-verified-peak/report.json'}];
const out=process.argv[2]||'verification/ocr-rule-preview';await mkdir(out,{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:5398,strictPort:true}});
server.middlewares.use((req,res,next)=>{if(req.url==='/rule-preview-test'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html><body></body></html>')}next()});await server.listen();
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const results=[];
try{for(const item of cases){
 const page=await browser.newPage();
 try{await page.goto('http://127.0.0.1:5398/rule-preview-test');
 const uri='data:image/jpeg;base64,'+(await readFile(item.file)).toString('base64'),snap=JSON.parse(await readFile(item.snapshot,'utf8'));
 const r=await page.evaluate(async ({uri,hour,snapshot,columnRegistration})=>{
 const [{makeCanvas},{rotateOcrCanvas},{SHEET_ROWS},{renderTripletDisambiguation,renderRuleLightenedTriplet}]=await Promise.all(['erpStripScan','ocrCanvasRotation','offlineGrid','handwritingViews'].map(k=>import('/src/lib/'+k+'.js')));
 const orig=(await makeCanvas(uri,4608)).el,source=rotateOcrCanvas(orig,snapshot.alignment.outerDetection.rotation/90);
 if(source.width!==snapshot.alignment.sourceWidth||source.height!==snapshot.alignment.sourceHeight)throw Error('source dimensions mismatch');
 const cal={...snapshot,manualGrid:true,alignment:{...snapshot.alignment,originalCanvas:source}};
 const jobs=[55,56,57].map(col=>({col,row:SHEET_ROWS.indexOf(hour),hour,id:'h'+hour+'_c'+col,key:'CUR_TFII'}));const start=performance.now(),preview=renderRuleLightenedTriplet(cal,jobs),full=renderTripletDisambiguation(cal,jobs);
 return {image:full.toDataURL('image/jpeg',.97).split(',')[1],preview:preview?.toDataURL('image/png').split(',')[1],lines:preview?.rulePreview||[],columnRegistration,elapsedMs:Math.round(performance.now()-start)};
 },{uri,hour:item.hour,snapshot:snap.alignment,columnRegistration:snap.gridAudit.columnRegistration});
 await writeFile(out+'/'+item.name+'-context.jpg',Buffer.from(r.image,'base64'));if(r.preview)await writeFile(out+'/'+item.name+'-rule-lightened.png',Buffer.from(r.preview,'base64'));
 const entry={name:item.name,lines:r.lines,columnRegistration:r.columnRegistration,elapsedMs:r.elapsedMs};results.push(entry);console.log(entry);
 }finally{await page.close();}
}}finally{await browser.close();await server.close();}
await writeFile(out+'/report.json',JSON.stringify(results,null,2));
