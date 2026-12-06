import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import {locateSapUploadControls} from '../src/lib/sapUploadControls.js';
import {buildDriverCode} from '../src/lib/sapWebguiAuto.js';
const require=createRequire('C:/Users/Sandeep/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/package.json');
const {chromium}=require('playwright');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const out='verification/mobile-keys-1.3.76';await fs.mkdir(out,{recursive:true});const results=[];
try{
 const page=await browser.newPage();
 const detect=()=>page.evaluate(`(()=>{const r=(${locateSapUploadControls.toString()})(document);return Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v?.tagName?v.id:v]))})()`);
 await page.setContent('<label>Variant Name<input id="M0:46:::0:34" name="InputField"></label><div>Screen Assignment</div><div>Fields of Selection Screen</div><table><tr><td>Select upload file</td><td>Measuring Point Reading</td></tr></table><div role="button" id="M0::btn[8]">Save as Variant</div>');
 let r=await detect();assert(r.variant&&!r.ready&&!r.path&&!r.execute);results.push('Video variant screen rejected despite reused field/Execute IDs and upload text');
 const fixture=`<input id="ToolbarOkCode"><button>Save as Variant</button><label>Select upload file:<input name="InputField" id="M0:46:::0:34" title="Local file"></label>
 <div role="button" id="dangerous-container"><span role="radio" aria-checked="true" id="mp"><span>Measuring Point Reading</span></span><span role="radio" id="bg" aria-checked="true"><span>Background</span></span><span role="radio" aria-checked="false" id="fmt"><span>Text(TAB Delimited)</span></span></div>
 <div role="button" id="M0::btn[8]" title="Execute (F8)">Execute Emphasized</div><div id="ur-loading-box" style="display:none">Stop Application</div>`;
 await page.setContent(fixture);r=await detect();assert(r.ready);assert.equal(r.format,'fmt');assert.equal(r.execute,'M0::btn[8]');results.push('Exact radio controls and actual Execute recognized; broad button ancestor excluded');
 await page.evaluate(()=>{
  window.__time=Date.now()+60000;Date.now=()=>window.__time;window.__timers=[];window.setInterval=fn=>(__timers.push(fn),__timers.length);window.clearInterval=()=>{};window.__messages=[];window.mobileApp={postMessage:x=>__messages.push(x)};
  window.__clicks={wrong:0,execute:0,format:0};document.getElementById('dangerous-container').addEventListener('click',e=>{if(e.target===e.currentTarget)__clicks.wrong++});
  document.getElementById('fmt').onclick=()=>{__clicks.format++;document.getElementById('fmt').setAttribute('aria-checked','true')};
  document.getElementById('M0::btn[8]').onclick=()=>__clicks.execute++;
  document.getElementById('M0:46:::0:34').addEventListener('keydown',e=>{if(e.key==='F4'){const i=document.createElement('input');i.type='file';i.id='webgui_filebrowser_file_upload';i.onchange=()=>document.getElementById('M0:46:::0:34').value='Z:\\temp\\test.txt';document.body.append(i)}});
 });
 await page.evaluate(buildDriverCode({filename:'test.txt',text:'a\tb\r\n',runId:'test76',sessionReset:false}));
 for(let i=0;i<15;i++)await page.evaluate(()=>{__time+=3000;__timers.forEach(fn=>fn())});
 const counts=await page.evaluate(()=>__clicks);assert.equal(counts.wrong,0);assert.equal(counts.format,1);assert.equal(counts.execute,1);results.push('Driver: F4 → file injection → TAB radio → Execute exactly once; zero Variant clicks');
 // A visible loading overlay must not be mistaken for an empty/new form.
 await page.evaluate(()=>document.getElementById('ur-loading-box').style.display='block');
 for(let i=0;i<4;i++)await page.evaluate(()=>{__time+=3000;__timers.forEach(fn=>fn())});
 assert(await page.evaluate(()=>__messages.some(m=>m.detail.stage==='PROCESSING')));results.push('Processing heartbeat preserved while loading overlay visible');
 await fs.writeFile(out+'/sap-controls-test.json',JSON.stringify({passed:true,results},null,2));console.log(results);
}finally{await browser.close()}
