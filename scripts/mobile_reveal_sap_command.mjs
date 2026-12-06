// Apply the diagnosed responsive-toolbar visibility fix to the current APK
// run. The running controller alone decides navigation, file and Execute.
import {connectMobile} from './mobile_cdp.mjs';
const s=await connectMobile({match:'https://dashboard.upptcl.org'});try{
console.log(await s.evaluate(`(()=>{for(const id of ['ToolbarOkCode-r','ToolbarOkCode-tr']){const e=document.getElementById(id);if(e){e.style.setProperty('display','inline-flex','important');e.style.setProperty('visibility','visible','important');e.classList.remove('lsControl--invisible')}}const f=document.getElementById('ToolbarOkCode');return {width:f?.getBoundingClientRect().width,onlyVisibilityChanged:true}})()`));
}finally{s.close()}
