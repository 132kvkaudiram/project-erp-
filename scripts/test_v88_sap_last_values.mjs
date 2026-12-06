import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {lastValuesPage,buildLastValuesCode} from '../src/lib/sapLastValues.js';
const require=createRequire('C:/Users/Sandeep/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/package.json');
const {chromium}=require('playwright');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 for(const framed of [false,true])for(const immediate of [false,true]){
  const page=await browser.newPage();await page.clock.install({time:100000});
  const html=`<div>Display logs: Measurement document 123 created</div><button title="Back (F3)" onclick="window.backs=(window.backs||0)+1;document.querySelector('div').textContent='Select upload file';this.remove();document.querySelector('#last').hidden=false">Back</button><button hidden id="last" onclick="window.opens=(window.opens||0)+1;document.querySelector('div').textContent='Last Measuring Values';this.remove();document.querySelector('table').hidden=false">GET LAST MEASURMENT READING</button><table hidden><tr><th>Date of Measurement</th><th>Time of Measurement</th><th>Measurement Reading</th></tr><tr><td>13.11.2026</td><td>16:00</td><td>68</td></tr></table>`;
  if(framed){await page.setContent('<iframe style="width:800px;height:600px"></iframe>');await page.frames()[1].setContent(html)}else await page.setContent(html);
  await page.evaluate(lastValuesPage,{token:'test',dueAt:110000,immediate});
  if(!immediate){await page.clock.runFor(9000);assert.equal(await page.locator('#kauriram-last-values').count(),1);const f=framed?page.frames()[1]:page;assert.equal(await f.evaluate(()=>window.backs||0),0)}
  await page.clock.runFor(15000);const f=framed?page.frames()[1]:page;
  assert.equal(await f.evaluate(()=>window.backs),1);assert.equal(await f.evaluate(()=>window.opens),1);assert.equal(await page.locator('#kauriram-last-values').count(),0);
  await page.close();
 }
 const p=await browser.newPage();await p.setContent('<div>Login failed</div><button onclick="window.clicked=true">Execute</button>');await p.clock.install({time:100000});await p.evaluate(lastValuesPage,{token:'bad',dueAt:100000});await p.clock.runFor(65000);assert.equal(await p.evaluate(()=>window.clicked),undefined);await p.close();
 for(const framed of [false,true]){
  const q=await browser.newPage();await q.clock.install({time:100000});
  const selection=`<h1>Last Measuring Values</h1><div id="ur-loading-box" style="display:none">Stop Application</div><table id="selection"><tr><td>No Entries found</td><td>Maintenance Planning Plant <input value="4126"></td><td>Work Center <input value="KARM_SS"></td><td>Measuring Point Category</td></tr></table><button id="M0::btn[8]" title="Execute (F8)" onclick="window.queries=(window.queries||0)+1;document.getElementById('selection').innerHTML='<tr><th>Date of Measurement</th><th>Time of Measurement</th><th>Measurement Reading</th></tr><tr><td>13.11.2026</td><td>16:00:00</td><td>68.00</td></tr>'">Execute</button>`;
  if(framed){await q.setContent('<iframe style="width:800px;height:600px"></iframe>');await q.frames()[1].setContent(selection)}else await q.setContent(selection);
  const f=framed?q.frames()[1]:q;
  await q.evaluate(lastValuesPage,{token:'query',dueAt:110000});await q.clock.runFor(9000);assert.equal(await f.evaluate(()=>window.queries||0),0);
  await q.clock.runFor(5000);assert.equal(await f.evaluate(()=>window.queries),1);assert.equal(await q.locator('#kauriram-last-values').count(),0);
  await q.close();
 }
 const q=await browser.newPage();await q.route('http://sap.test/**',route=>route.fulfill({body:'<html><body></body></html>',contentType:'text/html'}));await q.goto('http://sap.test/');await q.clock.install({time:100000});
 await q.setContent('<h1>Last Measuring Values</h1><table><tr><td>Maintenance Planning Plant</td><td>Work Center</td><td>Measuring Point Category</td></tr></table><button onclick="window.queries=(window.queries||0)+1">Execute</button>');
 await q.evaluate(lastValuesPage,{token:'slow',dueAt:100000});await q.clock.runFor(20000);assert.equal(await q.evaluate(()=>window.queries),1);
 // Re-injection after a document reload cannot query twice for the same run.
 await q.evaluate(()=>{window.__kauriramLastValues.stop();delete window.__kauriramLastValues});await q.evaluate(lastValuesPage,{token:'slow',dueAt:100000});await q.clock.runFor(20000);assert.equal(await q.evaluate(()=>window.queries),1);await q.close();
 const u=await browser.newPage();await u.clock.install({time:100000});await u.setContent('<h1>Last Measuring Values</h1><table><tr><td>Select upload file</td><td>Maintenance Planning Plant</td><td>Work Center</td><td>Measuring Point Category</td></tr></table><button onclick="window.uploaded=true">Execute</button>');await u.evaluate(lastValuesPage,{token:'upload',dueAt:100000});await u.clock.runFor(65000);assert.equal(await u.evaluate(()=>window.uploaded),undefined);await u.close();
 for(const becomesCurrent of [false,true]){
  const p=await browser.newPage();await p.clock.install({time:100000});
  await p.setContent(`<h1>Last Measuring Values</h1><table><tr><th>Measuring Point</th><th>Date of Measurement</th><th>Time of Measurement</th><th>Measurement Reading</th></tr><tr><td>123</td><td id="date">12.11.2026</td><td>16:00:00</td><td>72</td></tr></table><button title="Refresh" onclick="window.refreshes=(window.refreshes||0)+1;${becomesCurrent?"document.getElementById('date').textContent='13.11.2026'":""}">Refresh</button><button title="Execute" onclick="window.upload=true">Execute</button>`);
  await p.evaluate(()=>{window.receipts=[];window.mobileApp={postMessage:x=>window.receipts.push(x.detail)}});
  await p.evaluate(buildLastValuesCode({token:'exact',dueAt:100000,expected:[{point:'123',date:'2026-11-13',time:'16:00:00',value:72}]}));
  await p.clock.runFor(65000);
  const result=await p.evaluate(()=>({refreshes:window.refreshes,upload:window.upload,receipts:window.receipts}));
  assert.equal(result.upload,undefined);assert(result.refreshes<=2);
  assert.equal(result.receipts.at(-1).state,becomesCurrent?'confirmed':'unconfirmed');await p.close();
 }
 console.log('PASS: main/iframe, delayed/immediate, actual values grid, selection query once, slow/reinjected query, hidden loading, exact new-row match vs stale rows, bounded read-only refresh, no upload or login Execute.');
}finally{await browser.close()}
