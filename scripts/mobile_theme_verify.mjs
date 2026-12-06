// Installed APK theme selection, all screens, and cold-start persistence.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {connectMobile} from './mobile_cdp.mjs';
const serial=process.argv[2];if(!['005162713722563C','10BD4K01930007X'].includes(serial))throw Error('Use authorized selected phone');
const adb='C:/Users/Sandeep/AppData/Local/Android/Sdk/platform-tools/adb.exe';
const run=(...args)=>execFileSync(adb,['-s',serial,...args],{encoding:'utf8'}).trim();
const version=JSON.parse(await fs.readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}/theme`;
await fs.mkdir(out,{recursive:true});let c=await connectMobile();const report={serial,version,sections:[],businessSave:false,ocrCalls:0};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function navigate(label){
 await c.evaluate(`document.querySelector('[aria-label="मेनू खोलें"]').click()`);await pause(120);
 await c.evaluate(`(()=>{const b=[...document.querySelectorAll('nav[aria-label="App sections"] button')].find(b=>b.innerText.includes(${JSON.stringify(label)}));if(!b)throw Error('Section not found');b.click()})()`);await pause(800);await c.evaluate('window.scrollTo(0,0)');
}
async function select(theme){await navigate('Settings');await c.evaluate(`document.querySelector('input[name="appearance-theme"][value="${theme}"]').click()`);await pause(300)}
try{
 assert.equal((await c.evaluate("Capacitor.nativePromise('App','getInfo',{})")).version,version);
 // A DOM token survives toggling: no reload or app-root replacement.
 await navigate('Settings');await c.evaluate("window.__themeMount=document.querySelector('[data-theme-settings]');window.__themeSentinel='alive'");
 for(const theme of ['teal','saffron']){
  await c.evaluate(`document.querySelector('input[name="appearance-theme"][value="${theme}"]').click()`);await pause(250);
  const state=await c.evaluate(`({theme:document.documentElement.dataset.theme,stored:localStorage.getItem('kauriram:appearance-theme'),sameMount:window.__themeMount===document.querySelector('[data-theme-settings]'),sentinel:window.__themeSentinel,overflow:document.documentElement.scrollWidth-innerWidth})`);
  assert.equal(state.theme,theme);assert.equal(state.stored,theme);assert(state.sameMount);assert.equal(state.sentinel,'alive');assert(state.overflow<=1);
 }
 for(const theme of ['teal','saffron']){
  await select(theme);
  await fs.writeFile(`${out}/settings-${theme}.png`,Buffer.from((await c.send('Page.captureScreenshot')).data,'base64'));
  for(const [label,name] of [['Daily Energy','daily'],['Supply Position','supply'],['Upload to ERP','erp'],['Max/Min & Tripping','tripping'],['Monthly Energy','monthly']]){
   await navigate(label);
   const state=await c.evaluate(`(()=>{const h=document.querySelector('.app-shell header'),icon=h.querySelector('img');return {theme:document.documentElement.dataset.theme,width:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,photoButtons:document.querySelectorAll('[data-photo-entry]').length,headerBackground:getComputedStyle(h).backgroundImage,iconLoaded:icon.complete&&icon.naturalWidth>0,iconPlate:getComputedStyle(icon.parentElement).backgroundColor}})()`);
   assert.equal(state.theme,theme);assert(state.headerBackground.includes(theme==='teal'?'21, 27, 62':'211, 139, 66'));assert(state.overflow<=1,`${name} horizontal overflow`);assert(state.iconLoaded);assert.equal(state.iconPlate,'rgb(255, 255, 255)');if(['daily','supply','erp'].includes(name))assert.equal(state.photoButtons,1);
   await fs.writeFile(`${out}/${name}-${theme}.png`,Buffer.from((await c.send('Page.captureScreenshot')).data,'base64'));report.sections.push({name,...state});
  }
 }
 await select('teal');
 assert.equal((await c.evaluate("Capacitor.nativePromise('Preferences','get',{key:'kauriram:appearance-theme'})")).value,'teal');
 c.close();run('shell','am','force-stop','com.kauriram.energy');run('shell','am','start','-n','com.kauriram.energy/.MainActivity');await pause(5000);
 const pid=run('shell','pidof','com.kauriram.energy');run('forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`);c=await connectMobile();
 assert.equal(await c.evaluate('document.documentElement.dataset.theme'),'teal');report.coldStartPreserved=true;
 await navigate('Settings');assert(await c.evaluate('document.querySelector(\'input[name="appearance-theme"][value="teal"]\').checked'));
 await select('saffron');await navigate('Daily Energy');report.finalTheme='saffron';report.passed=true;
}catch(e){report.error=e.stack;process.exitCode=1}finally{await fs.writeFile(`${out}/report.json`,JSON.stringify(report,null,2));c.close();console.log({passed:report.passed,error:report.error,sections:report.sections.length,coldStartPreserved:report.coldStartPreserved,finalTheme:report.finalTheme})}
