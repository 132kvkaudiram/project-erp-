import {connectMobile} from './mobile_cdp.mjs';
const c=await connectMobile();try{
 console.log(await c.evaluate(`(()=>{const stop=[...document.querySelectorAll('button')].find(b=>b.innerText.includes('⏹ रोकें'));if(stop)stop.click();window.Capacitor.nativePromise('InAppBrowser','close',{}).catch(()=>{});return {stopped:!!stop,visible:document.visibilityState}})()`,5000));
}finally{c.close()}
