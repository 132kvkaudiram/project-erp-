import {connectMobile} from './mobile_cdp.mjs';
const c=await connectMobile();
try{console.log(await c.evaluate(`({text:document.body.innerText.slice(0,6000),scans:Object.fromEntries(Object.keys(localStorage).filter(k=>/kauriram_(daily|erp)_cloud_grid_last/.test(k)).map(k=>{const r=JSON.parse(localStorage.getItem(k));return[k,{at:r.at,filled:r.readings?.filter(v=>v.value!=='').length,total:r.readings?.length,errors:r.errors,models:r.models,statuses:r.readings?.reduce((a,v)=>(a[v.status]=(a[v.status]||0)+1,a),{})}]}))})`));}finally{c.close()}
