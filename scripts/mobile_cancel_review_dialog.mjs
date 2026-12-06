import {connectMobile} from './mobile_cdp.mjs';
const c=await connectMobile();try{await c.send('Page.handleJavaScriptDialog',{accept:false});console.log('Incomplete-reading dialog cancelled; no SAP execute occurred.')}finally{c.close()}
