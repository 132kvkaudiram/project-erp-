// Local image geometry on the connected Android WebView. No OCR/API/business writes.
import {build} from 'esbuild';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version;
const out=`verification/mobile-keys-${version}`;await mkdir(out,{recursive:true});
const bundle=await build({stdin:{contents:`
import {makeCanvas,toGray,binarise} from './src/lib/erpStripScan.js';
import {detectErpTableQuad} from './src/lib/erpTableDetection.js';
import {rectifyGridCanvas} from './src/lib/erpGridAlignment.js';
import {calibrateOfflineGrid,cropCalibratedGridBox} from './src/lib/offlineGrid.js';
import {detectGridMesh,rectifyMeshCanvas} from './src/lib/erpGridMesh.js';
globalThis.__gridDiagnostic=async uri=>{
 const start=Date.now(),src=await makeCanvas(uri,3600);const se=document.createElement('canvas');se.width=1600;se.height=Math.round(src.h*1600/src.w);const sc=se.getContext('2d',{willReadFrequently:true});sc.drawImage(src.el,0,0,se.width,se.height);const small={ctx:sc,w:se.width,h:se.height};
 const detect=detectErpTableQuad(binarise(toGray(small.ctx.getImageData(0,0,small.w,small.h).data,small.w,small.h),small.w,small.h),small.w,small.h);
 if(!detect.ok)return {detect};
 const q=detect.quad.map(p=>({x:p.x*src.w/small.w,y:p.y*src.h/small.h}));
 const el=await rectifyGridCanvas(src.el,q),cal=await calibrateOfflineGrid(el.toDataURL('image/png'));
 cal.ys=detect.rowFractions.map((f,i)=>i===28?cal.h:i===0?0:f*cal.h);
 const projections=[];
 for(const threshold of [.58,.4,.28]){const candidates=[];let run=[];for(let x=0;x<=cal.w;x++){let ink=0;for(let y=Math.floor(cal.h*.05);y<cal.h*.95;y+=2)ink+=cal.binary[y*cal.w+x]||0;const score=ink/Math.ceil(cal.h*.9/2);if(x<cal.w&&score>=threshold)run.push({x,score});else if(run.length){candidates.push({x:run.reduce((s,p)=>s+p.x*p.score,0)/run.reduce((s,p)=>s+p.score,0),score:Math.max(...run.map(p=>p.score))});run=[];}}projections.push({threshold,candidates});}
 const bandProjections=[];for(const centre of [.2,.4,.6,.8]){const a=Math.floor(cal.h*(centre-.08)),b=Math.floor(cal.h*(centre+.08)),hits=[];let run=[];for(let x=0;x<=cal.w;x++){let ink=0;for(let y=a;y<b;y++)ink+=Math.max(cal.binary[y*cal.w+x-1]||0,cal.binary[y*cal.w+x]||0,cal.binary[y*cal.w+x+1]||0);const score=ink/(b-a);if(x<cal.w&&score>=.7)run.push(x);else if(run.length){hits.push(run.reduce((a,b)=>a+b,0)/run.length);run=[];}}bandProjections.push({centre,hits});}
 let mesh;try{mesh=await detectGridMesh(cal)}catch(error){return {detect,error:error.message,xs:cal.xs,ys:cal.ys,w:cal.w,h:cal.h}}const flat=await rectifyMeshCanvas(cal.canvas.el,mesh);
 const overlay=document.createElement('canvas');overlay.width=cal.w;overlay.height=cal.h;const ctx=overlay.getContext('2d');ctx.drawImage(cal.canvas.el,0,0);
 for(const line of [...mesh.columns,...mesh.rows]){ctx.beginPath();line.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.strokeStyle=line.weak?'#ff9700':'#00aa00';ctx.lineWidth=1;ctx.stroke()}
 const tiles=document.createElement('canvas');tiles.width=1600;tiles.height=800;const tc=tiles.getContext('2d');tc.fillStyle='#fff';tc.fillRect(0,0,1600,800);
 const cols=[8,15,16,17,24,25,26,39];for(let r=0;r<8;r++)for(let c=0;c<cols.length;c++){const tile=cropCalibratedGridBox({...cal,canvas:{el:flat},manualGrid:true},cols[c],r+6);tc.drawImage(tile,c*200,r*100);tc.fillStyle='#d00';tc.font='11px sans-serif';tc.fillText('h'+(r+7)+' c'+cols[c],c*200+2,r*100+12)}
 return {detect,projections,bandProjections,ms:Date.now()-start,w:cal.w,h:cal.h,xs:cal.xs,ys:cal.ys,weakLines:mesh.weakLines,seedRecovery:mesh.seedRecovery,nodes:mesh.nodes,flat:flat.toDataURL('image/png'),overlay:overlay.toDataURL('image/jpeg',.95),tiles:tiles.toDataURL('image/jpeg',.96)};
};`,resolveDir:process.cwd()},bundle:true,format:'iife',platform:'browser',write:false,define:{'import.meta.env':'{}'},logLevel:'silent'});
const c=await connectMobile();try{
 await c.evaluate(bundle.outputFiles[0].text);
 const data=await readFile(process.argv[2]||'C:/Users/Sandeep/Downloads/IMG20261014161816.jpg');
 const result=await c.evaluate(`__gridDiagnostic('data:image/jpeg;base64,${data.toString('base64')}')`,120000);
 for(const name of ['flat','overlay','tiles'])if(result[name]){await writeFile(`${out}/mesh-${name}.${name==='flat'?'png':'jpg'}`,Buffer.from(result[name].split(',')[1],'base64'));delete result[name]}
 await writeFile(`${out}/mesh-diagnostic.json`,JSON.stringify(result,null,2));console.log({detect:result.detect,ms:result.ms,error:result.error,weak:result.weakLines,seedRecovery:result.seedRecovery,w:result.w,h:result.h});
}finally{c.close()}
