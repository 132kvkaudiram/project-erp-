import {readFile,writeFile} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,c=await connectMobile();
try{
 const report=await c.evaluate(`({providers:JSON.parse(localStorage.getItem('kauriram_cloud_provider_wait_v1')||'[]').map(([provider,s])=>({provider,kind:s.kind,resetKnown:s.resetKnown,until:s.until})),samples:Object.values(JSON.parse(localStorage.getItem('kauriram_daily_cloud_grid_last')||'{}').samples||{}).map(s=>s.provider)})`);
 const boxCounts={};for(const provider of report.samples)boxCounts[provider]=(boxCounts[provider]||0)+1;
 delete report.samples;report.boxCounts=boxCounts;
 await writeFile(`verification/mobile-keys-${version}/quota-handover-phone.json`,JSON.stringify({version,...report},null,2));console.log(report);
}finally{c.close();}
