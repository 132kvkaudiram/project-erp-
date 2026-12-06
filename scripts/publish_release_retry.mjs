// Same release validation as publish_release; tolerate HTTP/2/proxy resets.
import childProcess from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
const original=childProcess.spawn;
childProcess.spawn=function(command,args,options){
 if(command==='curl.exe')args=['--http1.1','--header','Expect:','--connect-timeout','20','--retry','2','--retry-all-errors',...args];
 return original(command,args,options);
};
syncBuiltinESMExports();
await import('./publish_release.mjs');
