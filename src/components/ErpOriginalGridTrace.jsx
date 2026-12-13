import {uncertainRulePoints} from '../lib/erpGridMesh.js';
import React,{useLayoutEffect,useMemo,useRef} from 'react';
import {projectGridPoint,quadProjection} from '../lib/erpGridAlignment.js';
import {erpOuterBoundarySupported} from '../lib/erpOuterRuleEvidence.js';

// Display the oriented source canvas directly. Only the traced coordinates
// travel through the homography. The photograph never takes a second warp.
export default function ErpOriginalGridTrace({source,alignment,opacity}){
 const {mesh,corners}=alignment;
 const view=useMemo(()=>{
  const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y);
  return [Math.min(...xs),Math.min(...ys),Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)].join(' ');
 },[corners]);
 const curves=useMemo(()=>{
  const projection=quadProjection(corners);
  const project=points=>points.map(({x,y})=>{
   const p=projectGridPoint(projection,x/mesh.w,y/mesh.h);
   return p.x.toFixed(2)+','+p.y.toFixed(2);
  }).join(' ');
  return [['xs',mesh.columns],['ys',mesh.rows]].flatMap(([axis,rules])=>rules.flatMap((rule,index)=>{
   const id=axis+':'+index;
   const supported=axis==='xs'&&erpOuterBoundarySupported(alignment,index);
   const boundary={id,color:rule.weak&&!supported?'#fbbf24':axis==='xs'?'#4ade80':'#38bdf8',points:project(rule.points)};
   const uncertain=(rule.uncertainSegments||[]).map(segment=>({id:id+':'+segment.from,color:'#fbbf24',points:project(uncertainRulePoints(rule,axis,segment))}));
   return [boundary,...uncertain];
  }));
 },[mesh,corners,alignment.outerDetection]);
 const holder=useRef(null);
 useLayoutEffect(()=>{
  const host=holder.current;
  host.appendChild(source.el);
  return ()=>{if(source.el.parentNode===host)host.removeChild(source.el);};
 },[source.el]);
 return <svg data-grid-original-trace width={mesh.w} height={mesh.h} viewBox={view} style={{pointerEvents:'none'}}>
  <foreignObject x="0" y="0" width={source.w} height={source.h}><div ref={holder}/></foreignObject>
  <g opacity={opacity}>{curves.map(line=><polyline key={line.id} data-grid-line={line.id} points={line.points} fill="none" stroke={line.color} strokeWidth="1" vectorEffect="non-scaling-stroke"/>)}</g>
 </svg>;
}
