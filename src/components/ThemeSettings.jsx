import React,{useEffect,useState} from 'react';
import {getTheme,setTheme,THEME_OPTIONS,THEME_CHANGE_EVENT} from '../config/themePalette.js';

export default function ThemeSettings(){
  const [selected,select]=useState(getTheme);
  useEffect(()=>{const update=()=>select(getTheme());window.addEventListener(THEME_CHANGE_EVENT,update);return()=>window.removeEventListener(THEME_CHANGE_EVENT,update)},[]);
  return <fieldset className="card p-4" data-theme-settings>
    <legend className="px-1 font-bold text-teal-900">ऐप की थीम</legend>
    <div className="grid grid-cols-2 gap-3">
      {THEME_OPTIONS.map(theme=><label key={theme.id} className={`cursor-pointer rounded-xl border-2 p-3 flex flex-col gap-2 ${selected===theme.id?'border-teal-600 bg-teal-50':'border-slate-200 bg-white'}`}>
        <span className="flex items-center gap-2"><input type="radio" name="appearance-theme" value={theme.id} checked={selected===theme.id} onChange={()=>select(setTheme(theme.id))}/><span className="h-5 w-5 rounded-full shrink-0" style={{background:theme.swatch}} aria-hidden="true"/><strong className="text-sm text-slate-800">{theme.label}</strong></span>
        <span className="text-xs text-slate-600">{theme.description}</span>
      </label>)}
    </div>
    <p className="mt-3 text-xs text-slate-600">इस फोन पर आपकी पसंद याद रहेगी। नए फोटो, PDF और प्रिंट भी इसी थीम में बनेंगे।</p>
  </fieldset>;
}
