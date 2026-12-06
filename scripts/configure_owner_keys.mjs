// Owner-authorized local configuration from environment variables. Never prints credentials.
import { readFile, writeFile } from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const file=new URL('.env',root);
let text='';try{text=await readFile(file,'utf8')}catch{}
const keys=[
  'GEMINI_PRIMARY_KEY',
  'GEMINI_SECONDARY_KEY',
  'GEMINI_PREMIUM_KEY_2',
  'GEMINI_PREMIUM_KEY_3',
  'GEMINI_GENERAL_KEY_4',
  'GEMINI_GENERAL_KEY_5',
  'OPENCODE_API_KEY_ADDITIONAL',
];
const values=Object.fromEntries(keys.map(k=>[k,process.env[k]||'']).filter(([,v])=>v));
for(const [name,value]of Object.entries(values)){
  const pattern=new RegExp('^'+name+'=.*$','m');
  text=pattern.test(text)?text.replace(pattern,name+'='+value):text.trimEnd()+'\n'+name+'='+value+'\n';
}
await writeFile(file,text);
console.log(`Configured ${Object.keys(values).length} key(s) from environment into .env; values hidden.`);
