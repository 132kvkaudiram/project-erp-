import React from 'react';
import {gridMagnifierView} from '../lib/gridMagnifier.js';

export default function GridEdgeMagnifier({focus,imageSrc,imageWidth,imageHeight,pose,lines,screenScale}){
 const view=gridMagnifierView(focus?.point,screenScale);if(!view||!imageSrc)return null;
 const r=4/view.scale,gap=3/view.scale,arm=12/view.scale;
 return <div data-grid-magnifier data-focus-x={focus.point.x} data-focus-y={focus.point.y} data-focus-kind={focus.kind} className="absolute z-10 pointer-events-none overflow-hidden rounded-xl border-2 border-amber-300 shadow-xl bg-slate-950" style={{width:'min(200px, 47vw)',...(focus.right?{right:8}:{left:8}),...(focus.bottom?{bottom:8}:{top:8})}}>
  <p className="px-2 py-1 text-[11px] text-amber-100 bg-slate-950">{focus.label} · चयन बिंदु</p>
  <svg data-grid-magnifier-view viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} style={{width:'100%',aspectRatio:'200 / 136',display:'block',background:'#e2e8f0'}} aria-label="खींचे जा रहे किनारे का बड़ा दृश्य">
   <image href={imageSrc} width={imageWidth} height={imageHeight} transform={pose?`translate(${pose.x} ${pose.y}) scale(${pose.scale})`:undefined}/>
   <g opacity=".8">{lines.map((l,i)=><line key={i} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} stroke={l.axis==='xs'?'#16a34a':'#0284c7'} strokeWidth="1" vectorEffect="non-scaling-stroke"/>)}</g>
   <g data-grid-magnifier-point fill="none" stroke="#f97316" strokeWidth={1.5/view.scale}>
    <circle cx={focus.point.x} cy={focus.point.y} r={r}/>
    <path d={`M${focus.point.x-arm},${focus.point.y}h${arm-gap} M${focus.point.x+gap},${focus.point.y}h${arm-gap} M${focus.point.x},${focus.point.y-arm}v${arm-gap} M${focus.point.x},${focus.point.y+gap}v${arm-gap}`}/>
   </g>
  </svg>
 </div>;
}
