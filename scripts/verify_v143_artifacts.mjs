import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import yauzl from 'yauzl';
const version=JSON.parse(await readFile('package.json','utf8')).version,dir=`verification/mobile-keys-${version}`;
const gradle=await readFile('android/app/build.gradle','utf8');
const versionCode=Number(gradle.match(/\bversionCode\s+(\d+)/)?.[1]);
assert(Number.isInteger(versionCode) && versionCode>0);
const path='android/app/build/outputs/apk/release/app-release.apk',sdk='C:/Users/Sandeep/AppData/Local/Android/Sdk/build-tools/36.0.0/';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const zip=await new Promise((resolve,reject)=>yauzl.open(path,{lazyEntries:true},(e,z)=>e?reject(e):resolve(z)));
let assets=0;
await new Promise((resolve,reject)=>{
 zip.on('error',reject);zip.on('end',resolve);zip.on('entry',async entry=>{
  try{
   if(!entry.fileName.startsWith('assets/public/')||entry.fileName.endsWith('/')){zip.readEntry();return}
   const relative=entry.fileName.slice('assets/public/'.length);
   let expected;try{expected=await readFile('dist/'+relative)}catch(e){if(e.code!=='ENOENT'||!['cordova.js','cordova_plugins.js'].includes(relative))throw e;expected=await readFile('android/app/src/main/assets/public/'+relative)}
   const stream=await new Promise((r,j)=>zip.openReadStream(entry,(e,s)=>e?j(e):r(s)));
   const actual=await new Promise((r,j)=>{const chunks=[];stream.on('data',b=>chunks.push(b));stream.on('end',()=>r(Buffer.concat(chunks)));stream.on('error',j)});
   assert.equal(digest(actual),digest(expected),'Stale production APK asset: '+relative);assets++;
   for(const token of actual.toString('utf8').match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g)||[]){let payload;try{payload=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString())}catch{continue}assert.notEqual(payload.role,'service_role','Server credential in production APK')}
   zip.readEntry();
  }catch(e){zip.close();reject(e)}
 });zip.readEntry();
});
const badging=execFileSync(sdk+'aapt.exe',['dump','badging',path],{encoding:'utf8'});
assert(badging.includes("name='com.kauriram.energy' versionCode='"+versionCode+"' versionName='"+version+"'"));assert(!badging.includes('application-debuggable'));
const manifest=execFileSync(sdk+'aapt.exe',['dump','xmltree',path,'AndroidManifest.xml'],{encoding:'utf8'});
assert(/allowBackup[^\n]*0x0\b/.test(manifest));assert(!manifest.includes('REQUEST_INSTALL_PACKAGES'));
const cmd=(sdk+'apksigner.bat').replaceAll('/','\\')+' verify --print-certs '+path;
const signing=execFileSync('cmd.exe',['/d','/s','/c',cmd],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
const signature=signing.match(/certificate SHA-256 digest: (\w+)/)?.[1];
assert.equal(signature,'bac635c24a3327d1e7c04f62fb585727e1195d8af781cfd73df82b20d15a8260');
const parseEnv=s=>Object.fromEntries(s.split(/\r?\n/).filter(s=>/^[A-Z_]+=/.test(s)).map(s=>{const i=s.indexOf('=');return [s.slice(0,i),s.slice(i+1)]}));const env=parseEnv(await readFile('.env','utf8')),priorEnv=parseEnv(await readFile(new URL('../../Archive/Kauriram-v1.4.1-work/.env',import.meta.url),'utf8'));for(const [k,v] of Object.entries(priorEnv))assert.equal(env[k],v,'Existing configuration changed: '+k);assert(env.COARENA_API_KEY&&env.EURON_API_KEY,'New provider configuration absent');
const bytes=await readFile(path);await mkdir('releases',{recursive:true});await copyFile(path,`releases/kauriram-v${version}.apk`);await mkdir(dir,{recursive:true});
const report={version,versionCode,package:'com.kauriram.energy',bytes:bytes.length,sha256:digest(bytes),signingCertificateSha256:signature,assetsCompared:assets,assetsIdentical:true,debuggable:false,allowBackup:false,installPackagesPermission:false,existingOcrKeysUnchanged:true,compatibleVisionProviders:2,serverRoleBundled:false};
await writeFile(`${dir}/apk-verification.json`,JSON.stringify(report,null,2));console.log(report);
