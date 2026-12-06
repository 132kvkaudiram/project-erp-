import { createHash } from 'node:crypto';
import { readFile, readdir, mkdir, copyFile, writeFile } from 'node:fs/promises';
import yauzl from 'yauzl';
const source='android/app/build/outputs/apk/debug/app-debug.apk';
const version=JSON.parse(await readFile('package.json','utf8')).version;
const destination=`releases/Kauriram-Energy-v${version}.apk`;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const zip=await new Promise((resolve,reject)=>yauzl.open(source,{lazyEntries:true},(e,z)=>e?reject(e):resolve(z)));
const checks=[];
await new Promise((resolve,reject)=>{
  zip.on('error',reject);zip.on('end',resolve);
  zip.on('entry',async entry=>{
    try {
      if(!entry.fileName.startsWith('assets/public/')||entry.fileName.endsWith('/')){zip.readEntry();return;}
      const local='dist/'+entry.fileName.slice('assets/public/'.length);
      let bytes;try{bytes=await readFile(local)}catch{zip.readEntry();return;}
      const stream=await new Promise((r,j)=>zip.openReadStream(entry,(e,s)=>e?j(e):r(s)));
      const archived = await new Promise((r,j)=>{
        const chunks=[]; stream.on('data',chunk=>chunks.push(chunk));
        stream.on('end',()=>r(Buffer.concat(chunks)));stream.on('error',j);
      });
      const matches=digest(bytes)===digest(archived);checks.push({path:local,matches});
      if(!matches)throw Error('Stale APK asset: '+local);
      zip.readEntry();
    }catch(e){reject(e);zip.close()}
  });zip.readEntry();
});
const assets=await readdir('dist/assets');
if(checks.length<assets.length+1)throw Error('APK missing dist assets');
await mkdir('releases',{recursive:true});await copyFile(source,destination);
const bytes=await readFile(destination);
const report={apk:destination,bytes:bytes.length,sha256:digest(bytes),assetsCompared:checks.length,assetsIdentical:true,packageVersion:JSON.parse(await readFile('package.json','utf8')).version};
await mkdir(`verification/mobile-keys-${version}`,{recursive:true});
await writeFile(`verification/mobile-keys-${version}/apk-verification.json`,JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
