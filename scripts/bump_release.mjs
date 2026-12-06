import {readFile,writeFile} from 'node:fs/promises';
const version=process.argv[2],code=Number(process.argv[3]);if(!/^\d+\.\d+\.\d+$/.test(version)||!Number.isInteger(code))throw Error('Version and Android code required');
for(const path of ['package.json','package-lock.json']){const data=JSON.parse(await readFile(path,'utf8'));data.version=version;if(data.packages?.[''])data.packages[''].version=version;await writeFile(path,JSON.stringify(data,null,2)+'\n')}
let gradle=await readFile('android/app/build.gradle','utf8');gradle=gradle.replace(/versionCode \d+/,`versionCode ${code}`).replace(/versionName "[\d.]+"/,`versionName "${version}"`);await writeFile('android/app/build.gradle',gradle);
let ocr=await readFile('src/lib/ocr.js','utf8');ocr=ocr.replace(/(APP_VERSION\s*=\s*)'[^']+'/ ,`$1'${version}'`);await writeFile('src/lib/ocr.js',ocr);console.log({version,code});
