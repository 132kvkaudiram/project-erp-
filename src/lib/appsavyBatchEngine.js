// Durable write-ahead journal. Unknown write outcomes ONLY enter read/reconcile;
// a timeout, reload or expired session can never replay a business POST.
export const BATCH_JOURNAL_KEY='kauriram_appsavy_batch_v2';
export const CREATE_GAP_MS=5000, RESTORE_DELAY_MS=30000;
export function createAppSavyBatchEngine(api){
 const now=api.now||Date.now,sleep=api.sleep||(ms=>new Promise(r=>setTimeout(r,ms)));
 const blank=()=>({phase:'idle',items:[],results:[],groups:[],idx:-1,lastCreateAt:null});
 let state=blank(),running=null;
 try{const old=api.load?.();if(old?.version===2){state=old;if(['running','paused'].includes(state.phase))state={...state,phase:'paused',pauseReason:'सुरक्षित चरण से जारी करें; पहले सर्वर की स्थिति जाँची जाएगी।'};}}catch{/* no journal yet */}
 const snapshot=()=>structuredClone(state);
 const save=()=>{api.save({...state,version:2});api.onChange?.(snapshot())};
 const pause=(message,login=false)=>{state.phase='paused';state.pauseReason=message;state.needLogin=login;save();return false};
 const alive=()=>state.phase==='running';
 async function session(){const r=await api.session();if(!alive())return null;if(r.state!=='ready'){pause('लॉगिन करें; इसी चरण से बैच जारी होगी।',true);return null}return r.session}
 async function list(s){let r;try{r=await api.list(s)}catch(e){pause('स्थिति जाँच नहीं सकी: '+e.message);return null}if(!alive())return null;if(!r.ok){pause(r.message||'सर्वर की स्थिति अस्पष्ट है।',r.status===401);return null}return r.outages}
 const matches=(rows,j)=>api.matches(rows,j.ev||j.item,j.scanDate||j.item.scanDate);
 function result(idx,extra){state.results=state.results.filter(r=>r.idx!==idx);state.results.push({idx,kind:state.items[idx].kind,label:state.items[idx].label,...extra});save()}
 async function waitUntil(time){while(alive()&&now()<time){state.currentPhase='wait';api.onChange?.(snapshot());await sleep(Math.min(1000,time-now()))}return alive()}
 async function remember(member){
  const j=state.items[member.idx],ev=j.ev||j.item;
  await api.addPending({...ev,scanDate:j.scanDate||ev.scanDate,outageId:member.id,createdAt:member.createdAt});
 }
 async function createGroup(group){
  state.idx=group.members[0].idx;state.currentPhase=group.stage==='verify'?'verify':'outage';save();
  let s=await session();if(!s)return false;
  const rows=await list(s);if(!rows)return false;
  for(const m of group.members){
   if(m.id)continue;
   const j=state.items[m.idx];
   let hits=matches(rows,j);
   if(!hits.length&&group.stage==='verify'&&group.baselineIds)hits=rows.filter(o=>o.eventTimeKnown===false&&!group.baselineIds.includes(String(o.id))&&api.sameFeeder?.(o,j.ev));
   if(hits.length>1)return pause('एक से अधिक समान Outage मिलीं; ID की समीक्षा चाहिए।');
   if(hits.length===1){m.id=hits[0].id;m.createdAt=now();m.linkedBy=hits[0].eventTimeKnown===false?'new-server-id':'exact';save();await remember(m)}
  }
  const missing=group.members.filter(m=>!m.id);
  if(!missing.length){group.stage='created';save();return true}
  if(group.stage==='verify'&&!group.authRejected)return pause('Create का जवाब अस्पष्ट है। वही एंट्री फिर नहीं भेजी जाएगी; स्थिति फिर जाँचें।');
  if(group.stage==='preflight'&&missing.some(m=>rows.some(o=>o.eventTimeKnown===false&&api.sameFeeder?.(o,state.items[m.idx].ev)&&!state.groups.some(g=>g.members.some(member=>String(member.id)===String(o.id))))))return pause('इस feeder की पुरानी खुली ID का वास्तविक trip समय उपलब्ध नहीं है। पहले उसकी पहचान/बहाली जाँचें; duplicate Create रोका गया।');
  if(!await waitUntil((state.lastCreateAt??-CREATE_GAP_MS)+CREATE_GAP_MS))return false;
  // Refresh login after the wait, then persist uncertainty BEFORE posting.
  s=await session();if(!s)return false;
  group.baselineIds=rows.map(o=>String(o.id));group.stage='verify';group.authRejected=false;group.sentAt=now();state.lastCreateAt=group.sentAt;save();
  let reply;try{reply=await api.create(missing.map(m=>state.items[m.idx]),s)}catch(e){reply={ok:false,message:e.message}}
  if(!alive())return false;
  if(reply?.status===401||reply?.needLogin){group.authRejected=reply.status===401;return pause('Create के बाद session टूटी। लॉगिन के बाद पहले ID जाँची जाएगी।',true)}
  // Even "success" must be linked to EACH feeder's own verified server ID.
  return createGroup(group);
 }
 async function restoreMember(m){
  const j=state.items[m.idx],ev=j.ev||j.item;
  state.idx=m.idx;state.currentPhase=m.stage==='verifyRestore'?'verify':'restoration';save();
  if(m.stage==='done')return true;
  if(!api.hasRestoration(ev)){
   await remember(m);m.stage='done';result(m.idx,{ok:true,outageSaved:true,restorationSaved:false,pendingRestoration:true,outageId:m.id,verified:true,pendingAdded:true,message:'Open outage; वास्तविक बहाली pending सूची में भरें।'});return true;
  }
  if(!await waitUntil(m.createdAt+RESTORE_DELAY_MS))return false;
  const s=await session();if(!s)return false;
  const rows=await list(s);if(!rows)return false;
  if(!m.id){const hits=matches(rows,j);if(hits.length!==1)return pause('इस feeder की एक स्पष्ट Outage ID नहीं मिली; मूल एंट्री जाँचें।');m.id=hits[0].id;save();await remember(m)}
  const present=rows.find(o=>String(o.id)===String(m.id));
  if(!present){
   await api.removePending(m.id,ev.id);m.stage='done';result(m.idx,{ok:true,outageSaved:true,restorationSaved:true,outageId:m.id,verified:true,restorationVerified:true,message:'बहाली की पुष्टि: यह Outage ID अब खुली सूची में नहीं है।'});return true;
  }
  if(!matches([present],j).length&&!((m.linkedBy==='new-server-id'||j.kind==='restoration'&&j.item.outageId===m.id)&&api.sameFeeder?.(present,ev)))return pause('Outage ID का feeder/date/time मेल नहीं खाता; restoration रोकी गई।');
  if(m.stage==='verifyRestore'&&!m.authRejected)return pause('Restoration का जवाब अस्पष्ट है; ID अभी खुली है। दोबारा भेजने से पहले स्थिति फिर जाँचें।');
  m.stage='verifyRestore';m.authRejected=false;save();
  let reply;try{reply=await api.restore(j,m.id,s)}catch(e){reply={ok:false,message:e.message}}
  if(!alive())return false;
  if(reply?.status===401||reply?.needLogin){m.authRejected=reply.status===401;return pause('Restoration के बाद session टूटी; लॉगिन के बाद इसी ID की स्थिति जाँची जाएगी।',true)}
  return restoreMember(m);
 }
 async function loop(){
  try{
   for(const group of state.groups){if(!alive())return;if(group.stage!=='created'&&!await createGroup(group))return;}
   for(const group of state.groups)for(const m of group.members){if(!alive())return;if(m.stage!=='done'&&!await restoreMember(m))return;}
   if(alive()){state.phase='done';state.finishedAt=new Date(now()).toISOString();save()}
  }catch(e){if(alive()){state.phase='paused';state.pauseReason='बैच सुरक्षित रुकी: '+e.message;try{save()}catch{api.onChange?.(snapshot())}}}
 }
 const run=()=>{if(!running)running=loop().finally(()=>{running=null});return running};
 function start(items,{label='AppSavy बैच'}={}){
  if(['running','paused'].includes(state.phase)||running||uncertain())return {ok:false,reason:'busy'};
  if(!items.length)return {ok:false,reason:'empty'};
  const groups=[];
  for(const [idx,j] of items.entries()){
   if(j.kind==='restoration'){groups.push({stage:'created',members:[{idx,id:j.item.outageId,createdAt:Number(j.item.createdAt)||now()}]});continue}
   const key=api.groupKey(j),feeder=api.feeder(j.ev);
   let g=groups.find(g=>g.key===key&&!g.members.some(m=>api.feeder(items[m.idx].ev)===feeder));
   if(!g){g={key,stage:'preflight',members:[]};groups.push(g)}g.members.push({idx});
  }
  const lastCreateAt=state.lastCreateAt;
  state={...blank(),phase:'running',label,items,groups,lastCreateAt,startedAt:new Date(now()).toISOString()};
  try{save()}catch(e){state.phase='paused';return {ok:false,reason:'storage',message:e.message}}
  run();return {ok:true,count:items.length};
 }
 const uncertain=()=>state.groups.some(g=>g.stage==='verify'||g.members.some(m=>m.stage==='verifyRestore'));
 return {snapshot,start,drain:()=>running,
  resume(){if(state.phase!=='paused'||running)return {ok:false,reason:'not-paused'};state.phase='running';state.needLogin=false;state.pauseReason=null;save();run();return {ok:true}},
  cancel(){if(!['running','paused'].includes(state.phase))return {ok:false};state.phase=uncertain()?'paused':'cancelled';state.pauseReason='रोक दिया गया। अस्पष्ट भेजी गई एंट्री की स्थिति जाँचे बिना नया बैच नहीं भेजा जाएगा।';save();return {ok:true}},
  dismiss(){if(['running','paused'].includes(state.phase)||running||uncertain())return {ok:false};state={...blank(),lastCreateAt:state.lastCreateAt};save();return {ok:true}},
 };
}
