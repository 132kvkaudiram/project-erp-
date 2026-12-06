import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {connectMobile} from './mobile_cdp.mjs';
import {toGray,binarise} from '../src/lib/erpStripScan.js';
const source=(await readFile('src/lib/digitCnn.js','utf8')).replace(/^import .*;\r?\n/m,'').replace(/export /g,'');
const model=await readFile('public/offline-digit/model.json','utf8');
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile();try{const r=await c.evaluate(`(async()=>{const toGray=${toGray},binarise=${binarise};${source};modelPromise=Promise.resolve(${model});const result=JSON.parse(localStorage.getItem('kauriram_offline_grid_last'));const out=[];for(const cell of result.readings){const im=new Image();im.src=cell.evidence[0].photo;await im.decode();const ca=document.createElement('canvas');ca.width=im.naturalWidth;ca.height=im.naturalHeight;ca.getContext('2d').drawImage(im,0,0);out.push({key:cell.key,...await recognizeBoxDigits(ca)})}return out})()`,60000);await writeFile('verification/mobile-keys-1.3.49/digit-model-diagnostic.json',JSON.stringify(r,null,2));console.log(r)}finally{c.close()}
