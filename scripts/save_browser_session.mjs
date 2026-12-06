#!/usr/bin/env node
// Explicit diagnostic import; never distribute a captured operator session.
import {writeFile} from 'node:fs/promises';
const source=process.env.APPSAVY_SESSION_JSON;
if(!source)throw Error('Set APPSAVY_SESSION_JSON privately before running this utility.');
const session=JSON.parse(source);
if(!session.mobileNo||!session.token)throw Error('Session mobileNo/token missing.');
await writeFile(new URL('./.live_session.json',import.meta.url),JSON.stringify(session,null,2));
console.log('Private local session saved.');
if(process.argv.includes('--write-vault')){
 const {upsertSession}=await import('../src/lib/appsavySessionVault.js');
 await upsertSession(session);console.log('Vault session updated.');
}
