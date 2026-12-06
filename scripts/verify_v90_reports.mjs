import {createRequire} from 'node:module';
import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const runtime=process.env.CODEX_NODE_MODULES||'C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1105-1297-0_26.1105.1297.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules';
const {chromium}=createRequire(import.meta.url)(runtime+'/playwright');
const out='verification/audit-fixes-1.3.90';await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1100,height:800}});
 await page.route('**/*',route=>/^http:\/\/127\.0\.0\.1:5178\//.test(route.request().url())?route.continue():route.abort());
 await page.goto('http://127.0.0.1:5178/verification/audit-fixes-1.3.90/preview.html');
 const result=await page.evaluate(async()=>{
  const pdf=await import('/src/lib/pdf.js'),config=await import('/src/config/feeders.js'),trip=await import('/src/lib/tripping.js');
  const rows=Object.fromEntries(config.DEFAULT_FEEDERS.flatMap(f=>(f.lines||[]).map(l=>[config.rowKey(f.id,l.dir),{prev:931.483,curr:932.193,mf:l.mf}])));
  const daily=await pdf.buildBrandedDailyDoc({rec:{date:'12-10-2026',rows,remarks:'उनवल फीडर 17:40 से 17:45 तक UFR पर ट्रिप। कुल बंद समय 00:05। कैपेसिटर बैंक 00:00 से 05:00 तक चला।'},feeders:config.DEFAULT_FEEDERS,station:config.DEFAULT_STATION});
  const monthly=await pdf.buildBrandedMonthlyDoc({openDate:'01-09-2026',closeDate:'01-10-2026',openRec:{date:'01-09-2026',rows},closeRec:{date:'01-10-2026',rows},feeders:config.DEFAULT_FEEDERS,station:config.DEFAULT_STATION});
  const record=trip.emptyTrippingRecord('09-2026');record.capacitorRunHours='125:40';record.supplyCoverage={savedDays:29,totalDays:30,closed:true,missingDates:['08-09-2026'],incompleteDates:[]};
  const tripping=await pdf.buildBrandedTrippingDoc({record,feeders:trip.TRIPPING_FEEDERS,station:config.DEFAULT_STATION,monthLabelStr:'September 2026'});
  const overflow=pdf.buildTrippingDoc({record,feeders:Array.from({length:35},(_,i)=>({id:'x'+i,name:'Extended feeder '+i})),station:config.DEFAULT_STATION,monthLabelStr:'September 2026'});
  return {docs:Object.fromEntries([['daily-hindi',daily],['monthly-september',monthly],['tripping-september',tripping]].map(([name,doc])=>[name,{base64:doc.output('datauristring').split(',')[1],pages:doc.getNumberOfPages()}])),overflowPages:overflow.getNumberOfPages()};
 });
 for(const [name,doc] of Object.entries(result.docs))await writeFile(`${out}/${name}.pdf`,Buffer.from(doc.base64,'base64'));
 assert.equal(result.docs['tripping-september'].pages,1);assert(result.overflowPages>1);
 const summary={reports:Object.fromEntries(Object.entries(result.docs).map(([k,v])=>[k,{pages:v.pages}])),overflowPages:result.overflowPages,externalRequestsAllowed:false};
 await writeFile(`${out}/report-render-check.json`,JSON.stringify(summary,null,2));console.log(JSON.stringify(summary));
}finally{await browser.close()}
