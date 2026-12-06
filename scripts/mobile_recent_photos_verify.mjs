import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile,writeFile } from 'node:fs/promises';
import { connectMobile } from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version;
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const click=text=>c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(text)}));if(!b)throw Error('Missing '+${JSON.stringify(text)});b.click()})()`);
try{
 if(process.argv.includes('--permission')){
  await click('📷 फोटो चुनें');await pause(300);
  await c.evaluate(`document.querySelector('[data-photo-source-sheet] button.btn-primary')?.click()`);
  console.log('Photo permission requested on phone.');
 }else{
  const evidence=[];
  for(const label of ['Daily Energy','Supply Position','Upload to ERP']){
   await c.evaluate(`(()=>{const p=document.querySelector('[data-photo-source-sheet]');[...(p?.querySelectorAll('button')||[])].find(b=>b.innerText==='रद्द करें')?.click()})()`);
   await click('☰');await pause(100);await click(label);await pause(500);await click('📷 फोटो चुनें');
   let state;
   for(let n=0;n<100;n++){state=await c.evaluate(`(()=>{const p=document.querySelector('[data-photo-source-sheet]'),cam=p?.querySelector('[data-photo-source="camera"]'),grid=p?.querySelector('[data-recent-photos]');return {open:!!p,count:grid?.children.length,cameraHeight:cam?.getBoundingClientRect().height,cameraAbove:cam&&grid?cam.getBoundingClientRect().bottom<grid.getBoundingClientRect().top:false,overflow:p?p.scrollWidth-p.clientWidth:null,loading:!!p?.querySelector('[role=status]'),error:p?.querySelector('[role=alert]')?.innerText}})()`);if(state.open&&!state.loading)break;await pause(150)}
   assert(state.count>0,'No recent thumbnails; grant photo permission on phone');assert(state.cameraHeight>=88);assert(state.cameraAbove);assert(state.overflow<=1);assert(!state.error);
   // Select only the task's known logsheet, not unrelated personal photos.
   const picked=await c.evaluate(`(()=>{const b=[...document.querySelectorAll('[data-recent-photo-id]')].find(b=>b.getAttribute('aria-label')?.includes('IMG20261014161816'));if(b){b.click();return true}return false})()`);
   if(picked){await pause(2500);const route=await c.evaluate(`({grid:!!document.querySelector('[data-erp-grid-align]'),crop:document.body.innerText.includes('Use Cropped')})`);assert(route.grid||route.crop);state.selectedTaskPhoto=true;state.route=route;
    // Reload clears only transient crop and does not apply readings.
    await c.send('Page.reload');await pause(1000);
   }
   evidence.push({section:label,...state});
  }
  await writeFile(`verification/mobile-keys-${version}/recent-photo-picker.json`,JSON.stringify({version,evidence,privateThumbnailsSaved:false},null,2));console.log(evidence);
 }
}finally{c.close()}
