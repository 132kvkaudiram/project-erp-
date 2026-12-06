// Both Daily column layouts on real phone pixels, without changing form data
// or calling any OCR provider. The installed APK is verified separately.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;await mkdir(out,{recursive:true});
const bundle=await build({stdin:{contents:`
import {makeCanvas} from './src/lib/erpStripScan.js';
import {DEFAULT_FEEDERS} from './src/config/feeders.js';
import {calibrateOfflineGrid,dailyOfflineRows} from './src/lib/offlineGrid.js';
import {dailyAlignmentLayout,groupDailyAlignedRows} from './src/lib/dailyGridAlignment.js';
import {detectGridMesh,rectifyMeshCanvas} from './src/lib/erpGridMesh.js';
import {makeDailyGridJobs,dailyGridPages,renderDailyGridPage} from './src/lib/dailyGridOcr.js';
globalThis.__dailyAlignmentDiagnostic=async uri=>{
 const image=await makeCanvas(uri,4000);let src=image.el;
 if(image.w<image.h){src=document.createElement('canvas');src.width=image.h;src.height=image.w;const ctx=src.getContext('2d');ctx.translate(0,image.w);ctx.rotate(-Math.PI/2);ctx.drawImage(image.el,0,0);}
 const rows=dailyOfflineRows(DEFAULT_FEEDERS),results=[];
 for(const columns of [1,2]){
  const start=Date.now(),left=columns===1?.2035:.176,width=columns===1?.0282:.0557;
  const crop=document.createElement('canvas');crop.width=Math.round(src.width*width);crop.height=Math.round(src.height*.285);crop.getContext('2d').drawImage(src,src.width*left,src.height*.7103,src.width*width,src.height*.285,0,0,crop.width,crop.height);
  const missing=columns===2?[rows[2].key,rows[18].key]:[],layout=dailyAlignmentLayout(rows,missing);
  const c=await calibrateOfflineGrid(crop.toDataURL('image/png'),{columnWeights:layout.columnWeights,rowCount:layout.physicalRows,rowWeights:Array(layout.physicalRows).fill(1)});
  const mesh=await detectGridMesh(c),flat=await rectifyMeshCanvas(c.canvas.el,mesh),grouped=groupDailyAlignedRows({...c,canvas:{el:flat},manualGrid:true},rows,missing),jobs=makeDailyGridJobs(grouped,rows);
  const preview=renderDailyGridPage(dailyGridPages(jobs)[0],{contrast:20}).toDataURL('image/jpeg',.95);
  results.push({columns,logicalRows:grouped.ys.length-1,physicalRows:layout.physicalRows,rowBoundaries:grouped.dailyAlignment.rowBoundaries,weak:mesh.weakLines,seedRecovery:mesh.seedRecovery,jobs:jobs.map(j=>({id:j.id,key:j.key,field:j.field})),ms:Date.now()-start,flat:flat.toDataURL('image/png'),preview});
 }
 return results;
};`,resolveDir:process.cwd()},bundle:true,format:'iife',platform:'browser',write:false,define:{'import.meta.env':'{}'},logLevel:'silent'});
const c=await connectMobile();try{
 await c.evaluate(bundle.outputFiles[0].text);
 const bytes=await readFile('IMG_20261013_174816_1.jpg'),results=await c.evaluate(`__dailyAlignmentDiagnostic('data:image/jpeg;base64,${bytes.toString('base64')}')`,60000);
 for(const r of results){assert.equal(r.logicalRows,22);assert.equal(r.physicalRows,25);assert.equal(r.jobs.length,r.columns===1?22:24);assert(!r.jobs.some(j=>j.field==='diff'));
  for(const name of ['flat','preview']){await writeFile(`${out}/daily-${r.columns}-column-${name}.${name==='flat'?'png':'jpg'}`,Buffer.from(r[name].split(',')[1],'base64'));delete r[name];}
 }
 await writeFile(`${out}/daily-alignment-layouts.json`,JSON.stringify({version,results,networkRequests:0,businessWrites:0},null,2));console.log(results.map(r=>({columns:r.columns,rows:r.logicalRows,physicalRows:r.physicalRows,jobs:r.jobs.length,weak:r.weak.length,ms:r.ms})));
}finally{c.close();}
