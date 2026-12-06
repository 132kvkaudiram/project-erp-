import {readFile,writeFile} from 'node:fs/promises';
const notes=await readFile('RELEASE_1.3.78.md','utf8');
for(const path of ['MOBILE_OCR_WEBGUI_CHANGE_REPORT_2026-10-13.md','MOBILE_OCR_IMPLEMENTATION_PLAN_2026-10-13.md','CLOUD_GRID_OCR_IMPLEMENTATION_2026-10-14.md']){
 const t=await readFile(path,'utf8');if(!t.includes('## v1.3.78 —'))await writeFile(path,t+'\n\n'+notes.replace(/^# /,'## '));
}
console.log('v1.3.78 implementation, cause and validation limits appended to all three reports.');
