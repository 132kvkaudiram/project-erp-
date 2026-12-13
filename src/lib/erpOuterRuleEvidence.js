import {quadProjection,projectGridPoint,validGridQuad} from './erpGridAlignment.js';

const median=values=>{const sorted=[...values].sort((a,b)=>a-b);return sorted.length?sorted[Math.floor(sorted.length/2)]:0;};

// Some station forms have open ends on the outside of the time/capacitor
// columns. A vertical ink trace alone cannot prove those edges. Measure the
// repeated horizontal rule endpoints in the original photograph instead.
export function measureErpOuterEndpoints(binary,w,h,quad,rowFractions){
 if(binary?.length!==w*h||quad?.length!==4||rowFractions?.length!==29)return null;
 let projection;try{projection=quadProjection(quad)}catch{return null;}
 const ink=(x,y)=>{
  x=Math.round(x);y=Math.round(y);
  return x>=0&&x<w&&y>=1&&y<h-1?Math.max(binary[(y-1)*w+x],binary[y*w+x],binary[(y+1)*w+x]):0;
 };
 const sides={};
 for(const [name,edge] of [['left',0],['right',1]]){
  const samples=[];
  for(let row=1;row<28;row++){
   const v=rowFractions[row];if(!Number.isFinite(v))continue;
   const start=projectGridPoint(projection,edge,v),opposite=projectGridPoint(projection,1-edge,v);
   const span=Math.hypot(opposite.x-start.x,opposite.y-start.y),pitch=span/64;
   if(pitch<5)continue;
   const dx=(opposite.x-start.x)/span,dy=(opposite.y-start.y)/span;
   const window=Math.max(5,Math.min(12,Math.round(pitch*.6))),search=Math.max(2,Math.min(8,Math.round(pitch*.35)));
   const previous=projectGridPoint(projection,edge,rowFractions[row-1]),next=projectGridPoint(projection,edge,rowFractions[row+1]);
   const verticalRange=Math.max(1,Math.min(4,Math.floor(Math.hypot(next.x-previous.x,next.y-previous.y)*.14)));
   let best=null;
   for(let yy=-verticalRange;yy<=verticalRange;yy++){
    const at=t=>ink(start.x+dx*t,start.y+dy*t+yy);
    for(let offset=-search;offset<=search;offset++){
     let interior=0,exterior=0;
     for(let n=2;n<=window;n++){interior+=at(offset+n);exterior+=at(offset-n);}
     interior/=window-1;exterior/=window-1;
     if(interior<.65||exterior>.25)continue;
     const score=interior-exterior-Math.abs(offset)*.02-Math.abs(yy)*.012;
     if(!best||score>best.score)best={offset,score,interior,exterior};
    }
   }
   if(best?.score>=.42)samples.push({...best,row});
  }
  const offset=median(samples.map(s=>s.offset));
  const agreement=samples.filter(s=>Math.abs(s.offset-offset)<=3).length;
  const support=samples.length/27,coherence=samples.length?agreement/samples.length:0;
  sides[name]={support,coherence,offset,matched:samples.length,
   // A row must actually terminate near the detected outline. A large
   // negative offset indicates the crop may have cut off part of the cell.
   supported:support>=.78&&coherence>=.8&&offset>=-2&&Math.abs(offset)<=4};
 }
 return sides;
}

// A repeated endpoint outside the crop may indicate a cut outer cell. Move
// only outward, by less than the search corridor, and keep the old corners
// unless the corrected edge has independently supported endpoints.
export function refineErpOuterEndpoints(binary,w,h,quad,rowFractions){
 let corners=quad,evidence=measureErpOuterEndpoints(binary,w,h,corners,rowFractions);
 if(!evidence)return {quad:corners,boundaryEvidence:evidence};
 for(const [name,indices,opposite] of [['left',[0,3],[1,2]],['right',[1,2],[0,3]]]){
  const e=evidence[name];
  if(e.support<.8||e.coherence<.8||e.offset>=-2)continue;
  const trial=corners.map(p=>({...p}));
  for(let i=0;i<2;i++){
   const p=corners[indices[i]],q=corners[opposite[i]],length=Math.hypot(q.x-p.x,q.y-p.y);
   trial[indices[i]]={x:p.x+(q.x-p.x)/length*e.offset,y:p.y+(q.y-p.y)/length*e.offset};
  }
  if(!validGridQuad(trial,w,h))continue;
  const measured=measureErpOuterEndpoints(binary,w,h,trial,rowFractions);
  if(measured?.[name]?.supported&&measured[name].support>=e.support-.04){corners=trial;evidence=measured;}
 }
 return {quad:corners,boundaryEvidence:evidence};
}

// Boundary evidence is independent of the mesh trace. Require strong
// registration and the neighboring printed rule as further confirmation.
// A clipped image, missing metadata or weak registration retains review.
export function erpOuterBoundarySupported(alignment,index){
 const {mesh,outerDetection}=alignment||{},columns=mesh?.columns;
 if(columns?.length!==65||outerDetection?.edgeClipped!==false||!Number.isFinite(index)||index!==0&&index!==64)return false;
 const evidence=outerDetection.boundaryEvidence?.[index===0?'left':'right'];
 const neighbor=columns[index===0?1:63];
 if(!evidence?.supported||!neighbor||neighbor.weak||!(neighbor.confidence>=.85)||!(neighbor.coverage>=.75))return false;
 if(mesh.templateColumns&&!(mesh.columnRegistration?.support>=.9))return false;
 return true;
}
