// Read-only browser geometry comparison for the three station photographs.
import {createRequire} from 'node:module';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
const require=createRequire('C:/Users/Sandeep/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/package.json');
const {chromium}=require('playwright');
const cases=[
 {id:'clean-dec05',photo:'C:/Users/Sandeep/Downloads/IMG_20261205_231324_1.jpg',hours:[9]},
 {id:'historic-column-risk',photo:'verification/mobile-keys-1.4.4/IMG_20261118_100042.jpg',hours:[17]},
 {id:'peak-dec04',photo:'C:/Users/Sandeep/Downloads/IMG_20261205_232744_HDR.jpg',hours:[18,19,20,21,22]},
];
const version=JSON.parse(await readFile('package.json','utf8')).version;
const out=process.argv[2]||`verification/mobile-keys-${version}/desktop-audit`;
await mkdir(out,{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:5389,strictPort:true}});
server.middlewares.use((req,res,next)=>{if(req.url==='/audit-empty'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html><body></body></html>')}next()});
await server.listen();
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const report=[];
try{
 for(const item of cases){
  const page=await browser.newPage();
  try{
   await page.goto('http://127.0.0.1:5389/audit-empty');
   const uri='data:image/jpeg;base64,'+(await readFile(item.photo)).toString('base64');
   const result=await page.evaluate(async ({uri,hours})=>{
    const [{makeCanvas,toGray,binarise},{findErpPhotoPose},{rotateOcrCanvas},{rectifyGridCanvas},{calibrateOfflineGrid,SHEET_ROWS},{detectGridMesh,rectifyMeshCanvas},{assessGridReview}]=await Promise.all(['erpStripScan','erpPhotoPose','ocrCanvasRotation','erpGridAlignment','offlineGrid','erpGridMesh','erpGridReview'].map(key=>import('/src/lib/'+key+'.js')));
    const start=performance.now(),orig=(await makeCanvas(uri,4608)).el;
    const small=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(orig.width,orig.height));
    small.width=Math.round(orig.width*scale);small.height=Math.round(orig.height*scale);
    const ctx=small.getContext('2d',{willReadFrequently:true});ctx.drawImage(orig,0,0,small.width,small.height);
    const gray=toGray(ctx.getImageData(0,0,small.width,small.height).data,small.width,small.height);
    const found=await findErpPhotoPose(gray,small.width,small.height);
    if(!found)return {ok:false,reason:'Auto table pose unavailable',ms:Math.round(performance.now()-start)};
    const source=rotateOcrCanvas(orig,found.turns),corners=found.detection.quad.map(p=>({x:p.x*source.width/found.w,y:p.y*source.height/found.h}));
    const flat=await rectifyGridCanvas(source,corners),c=await calibrateOfflineGrid(flat);
    c.ys=found.detection.rowFractions.map((f,i)=>i===28?c.h:i===0?0:f*c.h);
    const mesh=await detectGridMesh(c,{stabilizeRules:true,gray:toGray(c.canvas.ctx.getImageData(0,0,c.w,c.h).data,c.w,c.h)});
    const corrected=await rectifyMeshCanvas(c.canvas.el,mesh,{originalSource:source,sourceQuad:corners});
    const cal={...c,alignment:{mesh,weakLines:mesh.weakLines,uncertainSegments:mesh.uncertainSegments,outerDetection:found.detection}};
    const rowIndices=hours.map(h=>SHEET_ROWS.indexOf(h));
    return {ok:true,ms:Math.round(performance.now()-start),orientation:found.turns*90,w:c.w,h:c.h,columnDetection:c.columnDetection,columnRegistration:c.columnRegistration,patternOffset:mesh.columnPatternOffset,weak:mesh.weakLines,advisory:assessGridReview(cal,{rowIndices}),strict:assessGridReview(cal,{rowIndices,enforceAuditRules:true}),flat:corrected.toDataURL('image/jpeg',.94).split(',')[1]};
   },{uri,hours:item.hours});
   const {flat,...summary}=result;
   if(flat)await writeFile(`${out}/${item.id}.jpg`,Buffer.from(flat,'base64'));
   report.push({...item,...summary});
   console.log(JSON.stringify({id:item.id,ok:result.ok,ms:result.ms,registration:result.columnRegistration?.support,errors:result.strict?.errors.map(i=>i.id),warnings:result.strict?.warnings.map(i=>i.id)}));
  }catch(e){report.push({...item,ok:false,error:e.message});console.log(item.id,e.message)}finally{await page.close();}
  await writeFile(`${out}/report.json`,JSON.stringify(report,null,2));
 }
}finally{await browser.close();await server.close();}
