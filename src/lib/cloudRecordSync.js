import localforage from 'localforage';
import { cloudFailure, cloudRequest } from './cloudSyncStatus.js';

const store = localforage.createInstance({name:'SubstationEnergyLog',storeName:'cloud_revisions_v1'});
const mirrors = new Map();
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const timestampFields = new Set(['savedAt','updated_at']);
export function recordContent(value) {
  if (Array.isArray(value)) return value.map(recordContent);
  if (!object(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().filter(k=>!timestampFields.has(k)).map(k=>[k,recordContent(value[k])]));
}
const equal = (a,b) => JSON.stringify(recordContent(a)) === JSON.stringify(recordContent(b));

/** Three-way merge: independent field edits combine; competing edits stay visible. */
export function mergeCloudRecord(base,local,remote,path='') {
  if (equal(local,remote)) return {value:clone(local),conflicts:[]};
  if (base !== undefined && equal(local,base)) return {value:clone(remote),conflicts:[]};
  if (base !== undefined && equal(remote,base)) return {value:clone(local),conflicts:[]};
  if (object(local) && object(remote)) {
    const value={}, conflicts=[];
    for (const key of new Set([...Object.keys(local),...Object.keys(remote)])) {
      if (timestampFields.has(key)) continue;
      const result=mergeCloudRecord(base?.[key],local[key],remote[key],path?`${path}.${key}`:key);
      if(result.value!==undefined)value[key]=result.value;
      conflicts.push(...result.conflicts);
    }
    return {value,conflicts};
  }
  // Without a baseline, an absent field may safely be added by either device.
  if (base === undefined && local === undefined) return {value:clone(remote),conflicts:[]};
  if (base === undefined && remote === undefined) return {value:clone(local),conflicts:[]};
  return {value:clone(local),conflicts:[{field:path,local:clone(local),remote:clone(remote)}]};
}

const notify=()=>{if(typeof window!=='undefined')window.dispatchEvent(new Event('kauriram:cloud-conflicts'));};
export async function getCloudConflicts(){
  const rows=[];await store.iterate((value,key)=>{if(key.startsWith('conflict:')&&!value.resolvedAt)rows.push(value)});return rows;
}
export async function resolveCloudConflict(id,choice){
  const conflict=await store.getItem(`conflict:${id}`),mirror=mirrors.get(conflict?.table);
  if(!mirror)throw new Error('रिकॉर्ड का sync adapter उपलब्ध नहीं है। ऐप फिर खोलें।');
  return mirror.resolve(conflict.key,choice);
}
const nextStamp=(...values)=>new Date(Math.max(Date.now(),...values.map(v=>(Date.parse(v)||0)+1))).toISOString();

/** Optimistic writes use the server revision in the UPDATE predicate. No upsert
 * can replace a row that changed after it was read. Baselines survive reloads. */
export function createCloudRecordMirror({client,table,stationId,keyColumn,keyOf,toRow,fromRow,loadLocal,saveLocal,mergeRecord=mergeCloudRecord,stateStore=store}) {
  const lanes=new Map(),idFor=key=>`${table}:${stationId}:${key}`;
  const serial=(key,fn)=>{const next=(lanes.get(key)||Promise.resolve()).then(fn,fn);lanes.set(key,next.catch(()=>{}));return next;};
  const query=key=>{let q=client.from(table).select('*').eq('station_id',stationId);return keyColumn?q.eq(keyColumn,key):q;};
  async function request(q){
    return cloudRequest(q);
  }
  const project=record=>record?fromRow(toRow(record)):null;
  const baseline=key=>stateStore.getItem(`base:${idFor(key)}`);
  async function remember(key,row){await stateStore.setItem(`base:${idFor(key)}`,{stamp:row.updated_at,record:fromRow(row)});}
  async function conflict(key,local,row,fields){
    await stateStore.setItem(`conflict:${idFor(key)}`,{id:idFor(key),table,key,local:clone(local),remote:fromRow(row),stamp:row.updated_at,fields,at:new Date().toISOString()});notify();
    return {ok:false,conflict:true,count:0,message:`${key}: इस फोन और Supabase की readings अलग हैं। Settings → डेटा मिलान में सही अंक चुनें।`};
  }
  async function closeConflict(key){
    const stateKey=`conflict:${idFor(key)}`,old=await stateStore.getItem(stateKey);
    if(old&&!old.resolvedAt){
      await stateStore.setItem(stateKey,{...old,resolvedAt:new Date().toISOString()});
      notify();
    }
  }
  async function updateLocal(key,initial,value){
    const current=await loadLocal(key);
    if(equal(project(current),project(initial))){await saveLocal(key,{...current,...value});return;}
    // The operator may save another edit while the request is in flight.
    const combined=mergeCloudRecord(project(initial),project(current),project(value));
    if(!combined.conflicts.length)await saveLocal(key,{...current,...combined.value,savedAt:nextStamp(current?.savedAt,value.savedAt)});
    // If it conflicts, leave the new local edit untouched; its next push will
    // compare against the newly saved remote baseline and preserve the edit.
  }
  async function pushInner(record){
    const key=keyOf(record),initial=clone(record),local=project(record);
    if(!local||record.demoData)return {ok:true,count:0,message:'Sample data cloud में नहीं भेजी गई।'};
    const known=await baseline(key);
    if(known&&equal(local,known.record))return {ok:true,count:0,message:'Cloud में कोई नया बदलाव नहीं है।'};
    for(let attempt=0;attempt<3;attempt++){
      const row=await request(query(key).maybeSingle());
      let merged=local;
      if(row){
        const remote=fromRow(row),base=await baseline(key);
        if(equal(local,remote)){await remember(key,row);await closeConflict(key);return {ok:true,count:0,message:'Cloud पहले से मिला हुआ है।'};}
        const result=mergeRecord(base?.record,local,remote);
        if(result.conflicts.length)return conflict(key,initial,row,result.conflicts);
        merged=result.value;
        if(equal(merged,remote)){
          await updateLocal(key,initial,remote);
          await remember(key,row);
          await closeConflict(key);
          return {ok:true,count:0,message:'Supabase की readings मिल गईं।'};
        }
      }
      const savedAt=nextStamp(record.savedAt,row?.updated_at),payload={...merged,savedAt};
      const values={...toRow(payload),station_id:stationId,updated_at:savedAt};
      try{
        let written;
        if(!row)written=await request(client.from(table).insert(values).select('*'));
        else {
          let q=client.from(table).update(values).eq('station_id',stationId);
          if(keyColumn)q=q.eq(keyColumn,key);
          q=row.updated_at==null?q.is('updated_at',null):q.eq('updated_at',row.updated_at);
          written=await request(q.select('*'));
        }
        if(!written?.length)continue; // Another phone won the conditional write.
        const saved=written[0];await remember(key,saved);await updateLocal(key,initial,fromRow(saved));
        await closeConflict(key);
        return {ok:true,count:1,message:'Cloud में बदलाव सुरक्षित मिल गए ✓'};
      }catch(e){if(e.code==='23505')continue;throw e;}
    }
    return {ok:false,count:0,message:'दूसरे फोन से रिकॉर्ड बदल रहा है; स्थानीय बदलाव सुरक्षित हैं, फिर sync करें।'};
  }
  async function pullInner(row){
    const remote=fromRow(row),key=keyOf(remote),initial=await loadLocal(key),local=project(initial),base=await baseline(key);
    // The bulk SELECT can finish before a queued push. By the time this row
    // enters its per-record lane, a later revision may already be recorded.
    if(initial?.savedAt&&base&&Number.isFinite(Date.parse(base.stamp))&&Number.isFinite(Date.parse(row.updated_at))&&Date.parse(row.updated_at)<Date.parse(base.stamp))return {ok:true,count:0};
    if(!initial || !initial.savedAt){await saveLocal(key,{...initial,...remote});await remember(key,row);await closeConflict(key);return {ok:true,count:1};}
    if(equal(local,remote)){await remember(key,row);await closeConflict(key);return {ok:true,count:0};}
    const merged=mergeRecord(base?.record,local,remote);
    if(merged.conflicts.length)return conflict(key,initial,row,merged.conflicts);
    const value={...merged.value,savedAt:equal(merged.value,remote)?remote.savedAt:nextStamp(initial.savedAt,remote.savedAt)};
    await updateLocal(key,initial,value);await remember(key,row);await closeConflict(key);return {ok:true,count:1};
  }
  const api={
    push:record=>serial(keyOf(record),()=>pushInner(record)).catch(error=>({ ...cloudFailure('', error), ok:false, count:0 })),
    pull:row=>serial(keyOf(fromRow(row)),()=>pullInner(row)).catch(error=>({ ...cloudFailure('', error), ok:false, count:0 })),
    async resolve(key,choice){return serial(key,async()=>{
      if(!['local','remote'].includes(choice))throw new Error('डेटा का विकल्प चुनें।');
      const item=await stateStore.getItem(`conflict:${idFor(key)}`),row=await request(query(key).maybeSingle());
      if(!item||!row)throw new Error('डेटा फिर sync करके समीक्षा खोलें।');
      if(row.updated_at!==item.stamp){await conflict(key,await loadLocal(key),row,mergeCloudRecord(undefined,item.local,fromRow(row)).conflicts);throw new Error('Cloud में नया बदलाव आया है; नई values देखकर चुनें।');}
      const current=await loadLocal(key);
      if(!equal(project(current),project(item.local)))throw new Error('फोन पर नया बदलाव आया है; पहले फिर sync करें।');
      await remember(key,row);
      const value=choice==='remote'?fromRow(row):{...item.local,savedAt:nextStamp(item.local.savedAt,row.updated_at)};
      await saveLocal(key,{...current,...value});
      await stateStore.setItem(`conflict:${idFor(key)}`,{...item,resolvedAt:new Date().toISOString(),choice});notify();
      return choice==='local'?pushInner(value):{ok:true,count:1,message:'Cloud वाली reading चुनी गई।'};
    })},
  };
  mirrors.set(table,api);return api;
}
