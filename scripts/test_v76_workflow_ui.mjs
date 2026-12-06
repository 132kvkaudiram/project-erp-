import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire('C:/Users/Sandeep/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/package.json');
const {chromium}=require('playwright');
const out='verification/mobile-keys-1.3.76/browser-ui';await fs.mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{try{const file=path.resolve('dist','.'+decodeURIComponent(req.url.split('?')[0]));if(!file.startsWith(path.resolve('dist')+path.sep)&&file!==path.resolve('dist'))throw Error();const target=path.extname(file)?file:path.join('dist','index.html');const data=await fs.readFile(target);res.setHeader('Content-Type',({'js':'text/javascript','css':'text/css','html':'text/html','svg':'image/svg+xml'})[target.split('.').pop()]||'application/octet-stream');res.end(data)}catch{res.statusCode=404;res.end()}});
await new Promise(r=>server.listen(5176,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});const report={sections:[],realPhone:false,errors:[]};
try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 page.on('pageerror',e=>report.errors.push(e.message));
 await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:5176/')?route.continue():route.abort());
 page.setDefaultTimeout(12000);
 await page.goto('http://127.0.0.1:5176');await page.getByRole('button',{name:'मेनू खोलें',exact:true}).waitFor();
 const nav=async name=>{await page.getByRole('button',{name:'मेनू खोलें',exact:true}).click();await page.getByRole('button',{name:new RegExp(name)}).click();await page.locator('[data-photo-entry]').waitFor()};
 for(const [name,key,formats] of [['Daily Energy','daily',['jpg','pdf']],['Supply Position','supply',['jpg','pdf']],['Upload to ERP','erp',['txt']]]){
  await nav(name);
  await page.locator('[data-workflow-step=finish]').waitFor();
  assert.equal(await page.locator('[data-photo-entry]').count(),1);
  assert.equal(await page.locator('[data-export-toggle]').count(),1);
  assert.equal(await page.locator('[data-export-format]').count(),0);
  await page.screenshot({path:`${out}/${key}-photo.png`});
  const order=await page.locator('[data-workflow-step]').evaluateAll(els=>els.map(el=>el.dataset.workflowStep));
  assert(order.indexOf('photo')<order.indexOf('readings')&&order.indexOf('readings')<order.indexOf('finish'));
  if(key!=='erp'){
   await page.locator('[data-export-toggle]').click();
   assert.deepEqual((await page.locator('[data-export-format]').evaluateAll(els=>els.map(e=>e.dataset.exportFormat))).sort(),formats);
   await page.screenshot({path:`${out}/${key}-export.png`});await page.keyboard.press('Escape');
  }
  assert.equal(await page.getByRole('button',{name:'WhatsApp',exact:true}).count(),key==='supply'?1:0);
  assert((await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth))<=1);
  report.sections.push({name,photoEntries:1,exportEntries:1,formatsHiddenInitially:true,order,noHorizontalOverflow:true});
 }
 await nav('Supply Position');
 await page.evaluate(()=>localStorage.setItem('kauriram_remarks_last',JSON.stringify({at:Date.now(),scanDate:'22-10-2026',remarks:{events:[],__warnings:['unwal 17:40: स्पष्ट वापसी/OFF नहीं मिला।','cap_bank 19:10: स्पष्ट वापसी/OFF नहीं मिला।','उपकरण का नाम स्पष्ट नहीं · 19:20 · “held”: नाम जाँचें।']}})));
 const previous=page.locator('button').filter({hasText:'पिछला टिप्पणी OCR खोलें'});await previous.evaluate(e=>{for(let p=e.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true});await previous.click();
 const warning=page.locator('[data-supply-missing-details]');await warning.waitFor();assert((await warning.innerText()).includes('Unwal 17:40'));assert((await warning.innerText()).includes('Capacitor Bank 19:10'));assert((await warning.innerText()).includes('उपकरण का नाम स्पष्ट नहीं'));
 await page.screenshot({path:`${out}/supply-warnings.png`});report.warningDetails=true;
 assert.deepEqual(report.errors,[]);report.passed=true;
}catch(e){report.error=e.message;process.exitCode=1}finally{await browser.close();server.close();await fs.writeFile(`${out}/report.json`,JSON.stringify(report,null,2));console.log(report)}
