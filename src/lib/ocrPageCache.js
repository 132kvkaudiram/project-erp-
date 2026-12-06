const CACHE_KEY='kauriram_ocr_page_cache_v1';
const MAX_AGE=30*86400000;
export function createOcrPageCache({storage=null,now=Date.now,crypto=globalThis.crypto}={}){
  let rows=[];try{rows=JSON.parse(storage?.getItem(CACHE_KEY)||'[]').filter(r=>r?.hash&&r.at>now()-MAX_AGE)}catch{}
  const hash=async(value)=>{if(!crypto?.subtle)return null;const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('')};
  return {
    key:async(image,options)=>hash(JSON.stringify(['page-v2',options.provider,options.preferredModel||'default',options.reasoningEffort||'none',options.maxTokens||4096,options.prompt,image])),
    get:key=>{const r=rows.find(r=>key&&r.hash===key&&r.at>now()-MAX_AGE);return r?JSON.parse(JSON.stringify(r.result)):null},
    set:(key,result)=>{if(!key)return;rows=[{hash:key,at:now(),result},...rows.filter(r=>r.hash!==key&&r.at>now()-MAX_AGE)].slice(0,200);let encoded=rows.map(r=>JSON.stringify(r)),size=encoded.reduce((n,r)=>n+r.length+1,2);while(size>600000&&encoded.length){size-=encoded.pop().length+1;rows.pop()}try{storage?.setItem(CACHE_KEY,'['+encoded.join(',')+']')}catch{}},
  };
}
