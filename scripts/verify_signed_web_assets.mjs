// Use after apksigner verify and aapt dump badging. Compare the installed-test
// build's embedded web files to the signed APK and the compiled source.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import yauzl from 'yauzl';

const version=JSON.parse(await fs.readFile('package.json','utf8')).version;
const directory=`verification/mobile-keys-${version}`;
const apk=`releases/kauriram-v${version}.apk`;
const debug='android/app/build/outputs/apk/debug/app-debug.apk';
const sha=b=>createHash('sha256').update(b).digest('hex');
async function assets(p){
 const zip=await new Promise((res,rej)=>yauzl.open(p,{lazyEntries:true},(e,z)=>e?rej(e):res(z)));
 const map=new Map();
 await new Promise((res,rej)=>{
  zip.on('error',rej);zip.on('end',res);
  zip.on('entry',e=>{
   if(!e.fileName.startsWith('assets/public/')||e.fileName.endsWith('/'))return zip.readEntry();
   zip.openReadStream(e,(err,s)=>{
    if(err)return rej(err);
    const chunks=[];s.on('data',b=>chunks.push(b));s.on('error',rej);
    s.on('end',()=>{map.set(e.fileName.slice('assets/public/'.length),Buffer.concat(chunks));zip.readEntry()});
   });
  });
  zip.readEntry();
 });
 return map;
}
const [a,b,bytes,metadata,signature]=await Promise.all([
 assets(apk),assets(debug),fs.readFile(apk),fs.readFile(`${directory}/apk-badging.txt`,'utf8'),fs.readFile(`${directory}/apk-signature.log`,'utf8')
]);
let checked=0;
for(const [name,buffer] of a){
 let d;try{d=await fs.readFile(path.join('dist',name))}catch(e){if(e.code==='ENOENT')continue;throw e}
 assert.equal(sha(buffer),sha(d),name);assert.ok(b.has(name));assert.equal(sha(buffer),sha(b.get(name)),name);checked++;
}
assert(checked>=25);assert(metadata.includes(`versionName='${version}'`)&&metadata.includes('application-icon-')&&!metadata.includes('application-debuggable'));
const versionCode=Number(metadata.match(/versionCode='(\d+)'/)?.[1]);assert(Number.isInteger(versionCode));
assert(signature.includes('Verified using v2 scheme (APK Signature Scheme v2): true'));
let admin=false;
for(const [name,buf] of a){
 if(!/\.(js|json|html)$/.test(name))continue;
 for(const m of buf.toString().matchAll(/eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g)){
  try{if(JSON.parse(Buffer.from(m[0].split('.')[1],'base64url')).role==='service_role')admin=true}catch{}
 }
}
assert(!admin,'Service-role JWT must not be embedded');
const receipt={apk:path.resolve(apk),bytes:bytes.length,sha256:sha(bytes),assetsCompared:checked,assetsIdentical:true,debugAssetsIdentical:true,serviceRolePresent:admin,version,versionCode,signed:true,debuggable:false,deviceAcceptance:'pending'};
await fs.writeFile(`${directory}/apk-verification.json`,JSON.stringify(receipt,null,2));console.log(receipt);
