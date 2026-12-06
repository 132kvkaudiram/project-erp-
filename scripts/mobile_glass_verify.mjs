// Real mobile glass appearance checks; no record edits or provider calls.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await fs.readFile('package.json','utf8')).version;
const c=await connectMobile(),out=`verification/mobile-keys-${version}/glass-screen`;
await fs.mkdir(out,{recursive:true});
const report={version,readingsChanged:false,ocrCalls:0,themes:[]},pause=ms=>new Promise(r=>setTimeout(r,ms));
const original=await c.evaluate('document.documentElement.dataset.theme');
async function nav(name){await c.evaluate(`document.querySelector('[aria-label="मेनू खोलें"]').click()`);await pause(100);await c.evaluate(`Array.from(document.querySelectorAll('nav[aria-label="App sections"] button')).find(b=>b.innerText.includes(${JSON.stringify(name)})).click()`);await pause(600)}
async function theme(id){await nav('Settings');await c.evaluate(`document.querySelector('input[name="appearance-theme"][value="${id}"]').click()`);await pause(300);await nav('Daily Energy')}
try{
 for(const id of ['teal','saffron']){
  await theme(id);
  const cards=await c.evaluate(`Array.from(document.querySelectorAll('[data-glass-kpi]')).map(e=>{const s=getComputedStyle(e);return {slot:e.dataset.glassKpi,label:e.children[0].innerText,value:e.children[1].innerText,color:s.color,background:s.backgroundImage,filter:s.filter,shadow:s.boxShadow}})`);
  assert.equal(cards.length,9);assert.equal(new Set(cards.slice(0,6).map(v=>v.background)).size,6);
  for(const card of cards){assert.equal(card.color,'rgb(255, 255, 255)');assert.equal(card.filter,'none');assert.notEqual(card.shadow,'none');assert(card.background.includes('linear-gradient'))}
  assert(cards[8].background.includes('228, 154, 77'),'Total loss is light saffron');
  if(report.themes.length)assert.deepEqual(cards.map(c=>c.value),report.themes[0].cards.map(c=>c.value),'Theme switch preserves displayed totals');
  await c.evaluate(`document.querySelector('[data-glass-kpi="0"]').scrollIntoView({block:'start'});window.scrollBy(0,-90)`);await pause(150);
  await fs.writeFile(`${out}/kpis-${id}.png`,Buffer.from((await c.send('Page.captureScreenshot')).data,'base64'));report.themes.push({id,cards});
 }
 report.passed=true;
}catch(e){report.error=e.stack;process.exitCode=1}finally{await theme(original).catch(()=>{});await c.evaluate('window.scrollTo(0,0)').catch(()=>{});await fs.writeFile(`${out}/report.json`,JSON.stringify(report,null,2));c.close();console.log({passed:report.passed,error:report.error,themes:report.themes.length})}
