import React from 'react';

export default function GlassKpi({label,value,slot=0,tone,wide}){
  return <div className={`kpi-card glass-kpi ${wide?'lg:col-span-1':''}`} data-glass-kpi={slot} data-loss-tone={slot>=6?tone:undefined}>
    <div className="text-[10px] uppercase tracking-wide font-semibold">{label}</div>
    <div className="text-xl font-bold tabular-nums">{value}</div>
  </div>;
}
