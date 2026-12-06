// Read-only follow-up, started only after the upload's verified success.
// Execute is permitted only on the separate Last Measuring Values query form.
// This driver never executes the upload form or supplies another file.
import {expectedLastSapReadings,matchSapVisibleRows,normalizeSapDate,normalizeSapTime} from './sapReadingMatch.js';
export function lastValuesPage(config,inspectRows){
 const key='__kauriramLastValues',old=window[key];
 if(old?.token===config.token){if(config.immediate)old.open();return}
 old?.stop?.();
 let timer,attemptedBack=false,clickedLast=false,started=0,lastAction=0,refreshes=0,lastRefresh=0,lastReport='';
 const report=status=>{const marker=JSON.stringify(status);if(marker===lastReport)return;lastReport=marker;try{window.mobileApp?.postMessage({detail:{type:'kauriram-last-values',token:config.token,filename:config.filename,...status}})}catch{}};
 const queryKey='kauriram:last-values-query:'+config.token;
 const refreshKey=queryKey+':refresh';try{const saved=JSON.parse(sessionStorage.getItem(refreshKey)||'null');refreshes=saved?.count||0;lastRefresh=saved?.at||0}catch{}
 let queried=false;try{queried=sessionStorage.getItem(queryKey)==='sent'}catch{}
 const docs=()=>{const out=[];const walk=w=>{try{out.push(w.document);for(let i=0;i<w.frames.length;i++)walk(w.frames[i])}catch{}};walk(window);return out};
 const visible=e=>{const s=e.ownerDocument.defaultView.getComputedStyle(e);return e.getClientRects().length>0&&s.display!=='none'&&s.visibility!=='hidden'};
 const label=e=>(e.getAttribute('aria-label')||e.getAttribute('title')||e.value||e.textContent||'').replace(/\s+/g,' ').trim();
 const button=document.createElement('button');button.id='kauriram-last-values';
 button.style.cssText='position:fixed;z-index:2147483647;bottom:12px;left:12px;max-width:90vw;padding:12px 16px;background:#087f8c;color:white;border:2px solid white;border-radius:12px;font:600 15px sans-serif;box-shadow:0 2px 10px #555';
 const stop=()=>{clearInterval(timer);button.remove()};
 const state={token:config.token,stop,open:()=>{if(!started)started=Date.now();button.textContent='ERP रीडिंग तालिका खोल रहे हैं…';tick()}};
 window[key]=state;
 const tick=()=>{
  const remaining=Math.max(0,Math.ceil((config.dueAt-Date.now())/1000));
  if(!started){button.textContent=`ERP पर सारी रीडिंग देखें${remaining?' · '+remaining+' सेकंड':''}`;if(!remaining)started=Date.now();else return}
  if(Date.now()>config.dueAt+60000){clearInterval(timer);button.textContent='अपलोड सफल; नई readings का तालिका में मिलान नहीं हुआ। दोबारा अपलोड न करें।';report({state:'unconfirmed',matched:state.matched||0,expected:config.expected?.length||0});return}
  if(Date.now()-lastAction<1500)return;
  const pages=docs();
  for(const d of pages){
   const body=d.body?.innerText||'';
   const loading=d.getElementById('ur-loading-box');if(loading&&visible(loading))return;
   const controls=[...d.querySelectorAll('button,input[type="button"],[role="button"],a,span[title],div[title]')].filter(visible);
   const isLastValues=/last measur(?:ing|ement|ment) values/i.test(body);
   const isUpload=/select upload file|processing mode|counter reading upload/i.test(body);
   // SAP uses layout tables even on selection forms. Actual ALV results have
   // measurement date, time and value columns; a generic <table> proves nothing.
   const valuesGrid=[...d.querySelectorAll('table,[role="grid"]')].find(e=>visible(e)&&/date of measurement/i.test(e.innerText||'')&&/time of measurement/i.test(e.innerText||'')&&/measurement reading/i.test(e.innerText||''));
   if(isLastValues&&!isUpload&&valuesGrid){
    if(!config.expected?.length){stop();return}
    const rows=[...valuesGrid.querySelectorAll('tr,[role="row"]')].filter(visible).map(row=>[...row.querySelectorAll('th,td,[role="gridcell"],[role="columnheader"]')].map(cell=>cell.innerText||''));
    const matched=inspectRows?.(config.expected,rows)||{matched:0,expected:config.expected.length,confirmed:false};state.matched=matched.matched;
    report({state:matched.confirmed?'confirmed':'checking',...matched});
    if(matched.confirmed){stop();return}
    button.textContent=`अपलोड सफल · नई readings मिलीं ${matched.matched}/${matched.expected} — SAP तालिका जाँच रहे हैं…`;
    // Refresh only the read-only ALV, never Execute or upload. A missing or
    // ambiguous refresh control leaves an honest pending state.
    if(refreshes<2&&Date.now()-lastRefresh>10000){const refresh=controls.filter(e=>/^(?:refresh|refresh data)(?:\s*\(F\d+\))?$/i.test(label(e)));if(refresh.length===1){refreshes++;lastRefresh=Date.now();try{sessionStorage.setItem(refreshKey,JSON.stringify({count:refreshes,at:lastRefresh}))}catch{}lastAction=Date.now();refresh[0].click()}}
    return;
   }
   const isSelection=isLastValues&&!isUpload&&/maintenance planning plant/i.test(body)&&/work cent(?:er|re)/i.test(body)&&/measuring point category/i.test(body);
   if(isSelection){
    // Persist across a full SAP navigation too: a slow/empty query must never
    // cause repeated Execute clicks. Existing plant/work-center filters stay.
    if(!queried){
     const execute=controls.find(e=>/^execute(?:\s*\(F8\))?$/i.test(label(e)))||[...d.querySelectorAll('[id$="::btn[8]"]')].find(visible);
     if(execute){queried=true;try{sessionStorage.setItem(queryKey,'sent')}catch{}lastAction=Date.now();button.textContent='SAP से नवीनतम readings ला रहे हैं…';execute.click();return}
    }
    continue;
   }
   const last=controls.find(e=>/^(?:get\s+)?last measur(?:ing|ement|ment)(?:\s+(?:reading|values))?$/i.test(label(e)));
   if(last&&!clickedLast){clickedLast=true;lastAction=Date.now();last.click();return}
   // Back only from an actual result log. Never navigate a login/error screen.
   if(!attemptedBack&&!clickedLast&&/display logs|measur(?:ement|ing) document.*created|reading uploaded successfully/i.test(body)){
    const back=controls.find(e=>/^(?:back(?:\s*\(F3\))?|previous screen)$/i.test(label(e)))||[...d.querySelectorAll('[id$="::btn[3]"]')].find(visible);
    if(back){attemptedBack=true;lastAction=Date.now();back.click();return}
   }
  }
 };
 button.onclick=state.open;document.body.appendChild(button);timer=setInterval(tick,500);if(config.immediate)state.open();else tick();
}
export const buildLastValuesCode=config=>`(${lastValuesPage.toString()})(${JSON.stringify(config)},(expected,rows)=>(${matchSapVisibleRows.toString()})(expected,rows,${normalizeSapDate.toString()},${normalizeSapTime.toString()}))`;
let active=null;
export async function stopLastValuesNavigation(){
 const old=active;active=null;if(!old)return;
 for(const l of old.listeners)try{await l.remove()}catch{}
 try{await old.browser.executeScript({code:'window.__kauriramLastValues?.stop()'})}catch{}
}
export async function scheduleLastValuesNavigation(browser,{text='',filename=''}={}){
 await stopLastValuesNavigation();
 const run={browser,token:String(Date.now()),dueAt:Date.now()+10000,listeners:[],immediate:false,expected:expectedLastSapReadings(text),filename};active=run;
 const config=()=>({token:run.token,dueAt:run.dueAt,immediate:run.immediate,expected:run.expected,filename});
 run.config=config;
 const inject=()=>active===run?browser.executeScript({code:buildLastValuesCode(config())}):Promise.resolve();
 run.listeners.push(await browser.addListener('messageFromWebview',event=>{
  let detail=event?.detail||event;try{if(typeof detail==='string')detail=JSON.parse(detail)}catch{return}
  if(detail?.type!=='kauriram-last-values'||detail.token!==run.token)return;
  const status={filename,state:detail.state,matched:Number(detail.matched)||0,expected:run.expected.length,at:Date.now()};
  try{localStorage.setItem('kauriram_sap_latest_confirmation',JSON.stringify(status));window.dispatchEvent(new CustomEvent('kauriram-sap-latest',{detail:status}))}catch{}
 }));
 run.listeners.push(await browser.addListener('browserPageLoaded',()=>inject().catch(()=>{})));
 run.listeners.push(await browser.addListener('closeEvent',()=>stopLastValuesNavigation()));
 await inject();
}
export async function openLastMeasuringValues(){
 if(!active)throw Error('SAP की सफल upload वाली स्क्रीन खुली रखें।');
 active.immediate=true;await active.browser.executeScript({code:buildLastValuesCode(active.config())});
}
