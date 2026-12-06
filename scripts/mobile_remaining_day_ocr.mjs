// Sequential real APK requests, saving every batch before starting the next.
import {execFile} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;
const groups=['5,6,7,8','9,10,11,12','17,18,19,20','21,22,23,24'];
const completed=[];
for(const hours of groups){
 console.log(JSON.stringify({stage:'START',hours}));
 await new Promise((resolve,reject)=>execFile(process.execPath,['scripts/mobile_cloud_grid_verify.mjs','openrouter',hours],{cwd:process.cwd(),timeout:270000,maxBuffer:4_000_000},(error,stdout,stderr)=>error?reject(Error(`${hours}: ${error.message}\n${stderr.slice(-700)}`)):resolve()));
 const path=`${out}/remaining-openrouter-${hours.replaceAll(',','-')}-phone.json`;
 const state=JSON.parse(await readFile(path,'utf8')),r=state.result;
 const summary={hours,ms:state.ms,filled:r?.readings.filter(c=>c.value!=='').length,total:r?.readings.length,completedPages:r?.completedPages,errors:r?.errors||[],file:path};
 completed.push(summary);await writeFile(`${out}/remaining-day-batches.json`,JSON.stringify(completed,null,2));console.log(JSON.stringify({stage:'DONE',...summary}));
 if(!r?.completedPages||r.errors?.some(e=>/429|401|403/.test(e)))throw Error('Provider limit/auth error; successful batches saved, no blind retry.');
}
