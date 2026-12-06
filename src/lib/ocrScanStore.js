import localforage from 'localforage';

// Full-resolution review photographs belong in IndexedDB, not the small
// localStorage quota shared with settings and provider/page caches.
const database=localforage.createInstance({name:'KauriramOcrReview',storeName:'scans'});
export function compactOcrScan(record){
 return JSON.parse(JSON.stringify(record,(key,value)=>['photo','imageUrl','uri','traceUri'].includes(key)?undefined:value));
}
export function createOcrScanStore(db,storage){
 return {
  async save(key,record){
   try{await db.setItem(key,record);}catch(error){
    // A device without usable IndexedDB can still keep a small full record.
    try{storage?.setItem(key,JSON.stringify(record));if(storage)return;}catch{}
    throw Error('OCR मिल गया, लेकिन फोन में scan सहेज नहीं पाए। इस खुले preview में अंक जाँचें।');
   }
   try{storage?.setItem(key,JSON.stringify({...compactOcrScan(record),__photoInIndexedDb:true}));}catch{
    // Clear only this obsolete scan cache; never remove settings/business data.
    try{storage?.removeItem(key);}catch{}
   }
  },
  async load(key){
   let full=null,legacy=null;
   try{full=await db.getItem(key);}catch{}
   try{legacy=JSON.parse(storage?.getItem(key)||'null');}catch{}
   if(full&&(!legacy||Number(full.at)>=Number(legacy.at)))return full;
   if(legacy?.__photoInIndexedDb)throw Error('पिछली scan की फोटो नहीं खुली। फोन में जगह जाँचकर फोटो फिर चुनें।');
   return legacy||full;
  }
 };
}
const store=createOcrScanStore(database,typeof localStorage==='undefined'?null:localStorage);
export const saveOcrScan=(key,record)=>store.save(key,record);
export const loadOcrScan=key=>store.load(key);
