#!/usr/bin/env node
// Owner-authorized release upload. Server credential stays in local env only.
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { normalizeManifest } from '../src/lib/updater.js';
import { setDefaultResultOrder } from 'node:dns';
import { spawn } from 'node:child_process';
setDefaultResultOrder('ipv4first');
const [,,apkPath,version,...noteArgs]=process.argv;
if(!apkPath||!/^\d+\.\d+\.\d+$/.test(version||''))throw Error('Usage: node scripts/upload_update.mjs <apk-path> <version> "notes"');
let env='';try{env=await readFile(new URL('../.env',import.meta.url),'utf8')}catch{}
const key=process.env.SUPABASE_SERVICE_ROLE_KEY||env.match(/^SUPABASE_SERVICE_ROLE_KEY=(.*)$/m)?.[1]?.trim();
if(!key)throw Error('SUPABASE_SERVICE_ROLE_KEY is required in local env');
const payload=JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString());
if(payload.role!=='service_role')throw Error('Release credential is not service_role');
const base=(process.env.VITE_SUPABASE_URL||env.match(/^VITE_SUPABASE_URL=(.*)$/m)?.[1]||'').trim().replace(/\/+$/,'');
if(!base)throw Error('VITE_SUPABASE_URL is required in local env');
const filename=`kauriram-v${version}.apk`;
const publicUrl=`${base}/storage/v1/object/public/updates/${filename}`;
const bytes=await readFile(apkPath);
const sha256=createHash('sha256').update(bytes).digest('hex');
const releaseNotes=noteArgs.join(' ')||`v${version}`;
const manifest={latestVersion:version,apkUrl:publicUrl,releaseNotes,force:false,
  version,apk_url:publicUrl,release_notes:releaseNotes,released_at:new Date().toISOString(),size:bytes.length,sha256};
if(!normalizeManifest(manifest).ok)throw Error('Manifest incompatible with installed app');
const curl = (args, config = '') => new Promise((resolve,reject) => {
  const child=spawn('curl.exe',['-4','--silent','--show-error','--max-time','300','--write-out','\n%{http_code}',...args],{stdio:['pipe','pipe','pipe']});
  let out='',err='';child.stdout.on('data',d=>out+=d);child.stderr.on('data',d=>err+=d);
  child.on('error',reject);child.on('close',code=>code?reject(Error(`Transfer failed (${code}): ${err.slice(0,200)}`)):resolve({status:Number(out.trim().slice(-3)),body:out.trim().slice(0,-3).trim()}));
  child.stdin.end(config);
});
const put=async(path,body,type)=>{
  console.log(`Uploading ${path} (${body.length} bytes)…`);
  const inputPath=path==='version.json'?`verification/mobile-keys-${version}/upload-manifest.json`:apkPath;
  if(path==='version.json')await writeFile(inputPath,body);
  const res=await curl(['--config','-','--request','POST','--data-binary','@'+inputPath,`${base}/storage/v1/object/updates/${path}`],
    `header = "Authorization: Bearer ${key}"\nheader = "Content-Type: ${type}"\nheader = "x-upsert: true"\n`);
  if(res.status<200||res.status>=300)throw Error(`Upload ${path}: HTTP ${res.status} — ${res.body.slice(0,180)}`);
};
await mkdir(`verification/mobile-keys-${version}`,{recursive:true});
// An interrupted verification may resume without retransmitting an unchanged APK.
// The full public bytes still have to match before the manifest can change.
if(process.env.VERIFY_UPLOADED_APK!=='1')await put(filename,bytes,'application/vnd.android.package-archive');
console.log('APK uploaded; checking public download hash…');
const remotePath=`verification/mobile-keys-${version}/remote.apk`;
// Small ranged transfers avoid restarting a 38 MB download on a slow link.
const partSize=4*1024*1024,parts=new Array(Math.ceil(bytes.length/partSize));let nextPart=0;
const downloadUrl=`${publicUrl}?verify=${Date.now()}`;
await Promise.all(Array.from({length:4},async()=>{
 while(nextPart<parts.length){
  const i=nextPart++,start=i*partSize,end=Math.min(bytes.length-1,start+partSize-1);
  const path=`verification/mobile-keys-${version}/remote-${i}.part`;
  const downloaded=await curl(['--max-time','180','--range',`${start}-${end}`,'--output',path,downloadUrl]);
  if(downloaded.status!==206)throw Error(`Public APK range ${i}: HTTP ${downloaded.status}; manifest not changed`);
  const data=await readFile(path);if(data.length!==end-start+1)throw Error('Incomplete APK range; manifest not changed');
  parts[i]=data;console.log(`Verified download part ${i+1}/${parts.length}`);
 }
}));
const remote=Buffer.concat(parts);await writeFile(remotePath,remote);
if(createHash('sha256').update(remote).digest('hex')!==sha256)throw Error('Remote APK hash mismatch; manifest not changed');
await put('version.json',JSON.stringify(manifest,null,2),'application/json');
const checked=JSON.parse((await curl([`${base}/storage/v1/object/public/updates/version.json?t=${Date.now()}`])).body);
if(checked.latestVersion!==version||checked.sha256!==sha256||!normalizeManifest(checked).ok)throw Error('Published manifest verification failed');
await mkdir(`verification/mobile-keys-${version}`,{recursive:true});
await writeFile(`verification/mobile-keys-${version}/published-manifest.json`,JSON.stringify(checked,null,2));
console.log(JSON.stringify({published:true,version,bytes:bytes.length,sha256,apkUrl:publicUrl,manifestCompatible:true},null,2));
