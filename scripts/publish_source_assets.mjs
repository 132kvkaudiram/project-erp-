// Owner-authorized release companions; no operational records are modified.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
const version=JSON.parse(await readFile('package.json','utf8')).version,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
if(!key)throw Error('Release credential missing');
let _env='';try{_env=await readFile('.env','utf8')}catch{}
const base=(process.env.VITE_SUPABASE_URL||_env.match(/^VITE_SUPABASE_URL=(.*)$/m)?.[1]||'').trim().replace(/\/+$/,''),prefix=`verification/mobile-keys-${version}`;
if(!base)throw Error('VITE_SUPABASE_URL missing');
const curl=(args,config='')=>new Promise((resolve,reject)=>{let out='',err='';const child=spawn('curl.exe',['-4','--silent','--show-error','--max-time','300','--write-out','\n%{http_code}',...args],{stdio:['pipe','pipe','pipe']});child.stdout.on('data',b=>out+=b);child.stderr.on('data',b=>err+=b);child.on('error',reject);child.on('close',code=>code?reject(Error('Transfer failed: '+err.slice(0,160))):resolve({status:Number(out.trim().slice(-3)),body:out.trim().slice(0,-3).trim()}));child.stdin.end(config)});
const assets=[{path:`releases/Kauriram-Codebase-v${version}.zip`,name:`Kauriram-Codebase-v${version}.zip`,type:'application/zip'},{path:`RELEASE_${version}.md`,name:`RELEASE_${version}.md`,type:'text/markdown'}];
const receipts=[];
for(const asset of assets){
 const bytes=await readFile(asset.path),sha256=createHash('sha256').update(bytes).digest('hex');
 const response=await curl(['--config','-','--request','POST','--data-binary','@'+asset.path,`${base}/storage/v1/object/updates/${asset.name}`],`header = "Authorization: Bearer ${key}"\nheader = "Content-Type: ${asset.type}"\nheader = "x-upsert: true"\n`);
 if(response.status<200||response.status>=300)throw Error('Companion upload failed: '+asset.name+' '+response.status);
 const target=`${prefix}/public-${asset.name}`;
 const downloaded=await curl(['--output',target,`${base}/storage/v1/object/public/updates/${asset.name}?verify=${Date.now()}`]);
 if(downloaded.status!==200||createHash('sha256').update(await readFile(target)).digest('hex')!==sha256)throw Error('Public companion hash mismatch');
 receipts.push({name:asset.name,bytes:bytes.length,sha256,publicHashVerified:true});console.log(receipts.at(-1));
}
await writeFile(`${prefix}/published-source.json`,JSON.stringify(receipts,null,2));
if(process.argv.includes('--prune-old')){
 const manifest=JSON.parse((await curl([`${base}/storage/v1/object/public/updates/version.json?check=${Date.now()}`])).body);
 if(manifest.latestVersion!==version)throw Error('Current channel differs; no old release removed');
 const auth=`header = "Authorization: Bearer ${key}"\nheader = "Content-Type: application/json"\n`;
 const listPath=`${prefix}/storage-list-request.json`;await writeFile(listPath,JSON.stringify({prefix:'',limit:1000,offset:0}));
 const listing=await curl(['--config','-','--request','POST','--data-binary','@'+listPath,`${base}/storage/v1/object/list/updates`],auth);
 if(listing.status!==200)throw Error('Storage inventory failed; no old release removed');
 const keep=new Set([`kauriram-v${version}.apk`,...assets.map(a=>a.name)]);
 const old=JSON.parse(listing.body).map(o=>o.name).filter(name=>/^(?:kauriram-v\d+\.\d+\.\d+\.apk|Kauriram-Codebase-v\d+\.\d+\.\d+\.zip|RELEASE_\d+\.\d+\.\d+\.md)$/.test(name)&&!keep.has(name));
 if(old.length){const deletePath=`${prefix}/storage-prune-request.json`;await writeFile(deletePath,JSON.stringify({prefixes:old}));const removed=await curl(['--config','-','--request','DELETE','--data-binary','@'+deletePath,`${base}/storage/v1/object/updates`],auth);if(removed.status!==200)throw Error('Old-release cleanup failed: '+removed.status);}
 await writeFile(`${prefix}/storage-cleanup.json`,JSON.stringify({removed:old,preserved:[...keep,'version.json','WORKLOG-MASTER.md'],operationalDatabaseModified:false},null,2));console.log({oldReleaseObjectsRemoved:old.length,operationalDatabaseModified:false});
}
