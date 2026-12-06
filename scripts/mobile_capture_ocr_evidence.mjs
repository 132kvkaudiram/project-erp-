import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;await mkdir(out,{recursive:true});
const c=await connectMobile();try{
 const result=await c.evaluate(`JSON.parse(localStorage.getItem('kauriram_erp_cloud_grid_last')||'null')`);
 await writeFile(`${out}/focused-first-result.json`,JSON.stringify(result,null,2));
 console.log({hours:result?.hours,filled:result?.readings?.filter(r=>r.value!=='').length,total:result?.readings?.length,models:result?.models,errors:result?.errors,coverage:result?.coverage});
}finally{c.close()}
