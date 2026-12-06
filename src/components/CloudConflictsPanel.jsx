import React,{useEffect,useRef,useState} from 'react';
import {getCloudConflicts,resolveCloudConflict} from '../lib/cloudRecordSync.js';
import {DEFAULT_FEEDERS} from '../config/feeders.js';
const section={energy_days:'Daily Energy',supply_days:'Supply Position',tripping_records:'Max/Min & Tripping',energy_meta:'Station / Feeders'};
const value=v=>v==null||v===''?'खाली':typeof v==='object'?JSON.stringify(v):String(v);
const feeders=new Map(DEFAULT_FEEDERS.map(feeder=>[feeder.id,feeder.name]));
function fieldLabel(path){
  const cell=/^rows\.([^:]+)::(import|export)\.(curr|prev|mf)$/.exec(path);
  if(!cell)return path;
  const [,feeder,direction,field]=cell;
  return `${feeders.get(feeder)||feeder} · ${direction==='import'?'Import':'Export'} · ${{curr:'वर्तमान',prev:'पिछली',mf:'MF'}[field]}`;
}
export default function CloudConflictsPanel({onChanged,reveal}){
  const panel=useRef(null);
  useEffect(()=>{
    if(!reveal||!panel.current)return;
    panel.current.open=true;
    panel.current.scrollIntoView({block:'center'});
  },[reveal]);
  const [items,setItems]=useState([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const refresh=()=>getCloudConflicts().then(setItems).catch(e=>setMessage(e.message));
  useEffect(()=>{refresh();window.addEventListener('kauriram:cloud-conflicts',refresh);return()=>window.removeEventListener('kauriram:cloud-conflicts',refresh)},[]);
  async function choose(item,choice){setBusy(true);setMessage('');try{const result=await resolveCloudConflict(item.id,choice);setMessage(result.message||'चयन सहेजा गया।');await refresh();onChanged?.()}catch(e){setMessage(e.message);await refresh()}finally{setBusy(false)}}
  return <details ref={panel} className="card p-4" data-cloud-conflicts>
    <summary className="font-bold cursor-pointer">डेटा मिलान {items.length?`· ${items.length} समीक्षा बाकी`:'· कोई टकराव नहीं'}</summary>
    <p className="text-xs mt-2">इस फोन और Supabase की reading फोटो या रजिस्टर से मिलाकर सही प्रति चुनें। दोनों प्रतियाँ जाँच रिकॉर्ड में रहेंगी।</p>
    {message&&<p role="status" className="text-sm mt-2">{message}</p>}
    {items.map(item=><div className="border rounded-lg p-3 mt-3" key={item.id}>
      <strong>{section[item.table]||item.table} · {item.key}</strong>
      <div className="overflow-auto my-2"><table className="text-xs w-full"><thead><tr><th>Reading</th><th>इस फोन पर</th><th>Supabase</th></tr></thead><tbody>
        {(item.fields||[]).map((field,i)=><tr key={i}><td className="p-1">{fieldLabel(field.field)}</td><td className="p-1 whitespace-nowrap">{value(field.local)}</td><td className="p-1 whitespace-nowrap">{value(field.remote)}</td></tr>)}
      </tbody></table></div>
      <div className="flex flex-wrap gap-2"><button disabled={busy} className="btn-ghost" onClick={()=>choose(item,'local')}>इस फोन की प्रति रखें</button><button disabled={busy} className="btn-ghost" onClick={()=>choose(item,'remote')}>Cloud की प्रति रखें</button></div>
    </div>)}
  </details>;
}
