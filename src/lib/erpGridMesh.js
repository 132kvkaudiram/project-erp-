import {createOcrPixelSampler} from './ocrImageQuality.js';
import {quadProjection,projectGridPoint,validGridQuad} from './erpGridAlignment.js';
// Printed-rule geometry only: no readings or provider requests are involved.
// Each rule owns an ordered corridor, so a digit or a missing rule cannot
// silently renumber the following columns/rows.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const median=values=>{const s=[...values].sort((a,b)=>a-b);return s.length?s[Math.floor(s.length/2)]:0;};
const cancelled=signal=>{if(signal?.aborted)throw new DOMException('Cancelled','AbortError');};
const yieldFrame=()=>new Promise(resolve=>setTimeout(resolve,0));
const ordered=(values,length)=>Array.isArray(values)&&values.length>=2&&Math.abs(values[0])<1e-6&&Math.abs(values.at(-1)-length)<1e-6&&values.every((v,i)=>Number.isFinite(v)&&(!i||v>values[i-1]));

function axisPixel(binary,w,h,axis,p,q){
 const x=axis==='xs'?p:q,y=axis==='xs'?q:p;
 return x>=0&&x<w&&y>=0&&y<h?binary[y*w+x]:0;
}

// A complete, clearly printed lattice can recover poor initial spacing.
// Partial/digit-like projections never replace the expected boundary order.
function completeLattice(binary,w,h,axis,priors){
 const cross=axis==='xs'?w:h,extent=axis==='xs'?h:w;
 const typical=median(priors.slice(1).map((p,i)=>p-priors[i]));
 const candidateLattice=candidates=>{
  const internal=candidates.filter(p=>p>typical*.32&&p<cross-typical*.32);
  if(internal.length!==priors.length-2)return null;
  const next=[0,...internal,cross],ratios=next.slice(1).map((p,i)=>(p-next[i])/(priors[i+1]-priors[i]));
  return ratios.some(r=>r<.4||r>2)||next.some((p,i)=>Math.abs(p-priors[i])>typical*1.15)?null:next;
 };
 const from=Math.floor(extent*.05),to=Math.ceil(extent*.95),scores=new Float32Array(cross);
 for(let p=0;p<cross;p++){
  let count=0;
  for(let q=from;q<to;q+=2)count+=axisPixel(binary,w,h,axis,p,q);
  scores[p]=count/Math.max(1,Math.ceil((to-from)/2));
 }
 const candidates=[];let start=-1;
 for(let p=0;p<=cross;p++){
  if(p<cross&&scores[p]>=.58){if(start<0)start=p;}
  else if(start>=0){let sum=0,weight=0;for(let n=start;n<p;n++){sum+=n*scores[n];weight+=scores[n];}candidates.push(sum/weight);start=-1;}
 }
 const full=candidateLattice(candidates);if(full)return full;
 // On a tilted page, a vertical rule drifts across several x coordinates, so
 // full-height projection misses it. Require complete ordered families in at
 // least TWO separate bands; never infer missing columns from a partial band.
 const bands=[];
 for(const centre of [.2,.4,.6,.8]){
  const a=Math.floor(extent*(centre-.08)),b=Math.floor(extent*(centre+.08));let run=[];const peaks=[];
  for(let p=0;p<=cross;p++){
   let ink=0;if(p<cross)for(let q=a;q<b;q++)ink+=Math.max(axisPixel(binary,w,h,axis,p-1,q),axisPixel(binary,w,h,axis,p,q),axisPixel(binary,w,h,axis,p+1,q));
   if(p<cross&&ink/Math.max(1,b-a)>=.7)run.push(p);
   else if(run.length){peaks.push(run.reduce((sum,n)=>sum+n,0)/run.length);run=[];}
  }
  const family=candidateLattice(peaks);if(family)bands.push(family);
 }
 let agreed=[];
 for(const band of bands){const matches=bands.filter(other=>band.every((p,i)=>Math.abs(p-other[i])<=typical*.25));if(matches.length>agreed.length)agreed=matches;}
 return agreed.length>=2?priors.map((_,i)=>median(agreed.map(b=>b[i]))):priors;
}

// Handwriting touching a printed rule can wobble its measured centre by a
// pixel. Fit the local direction using symmetric spans on either side. Limit
// displacement and retain ink support so real bends and narrow cells survive.
function stabilizePrintedRule(values,along,trusted,spacing,step,inkNear){
 const span=clamp(Math.round(spacing*.35/step),2,12);
 return values.map((v,i)=>{
  if(!trusted[i])return v;
  const chords=[];
  for(let d=1;d<=span&&i-d>=0&&i+d<values.length;d++){
   if(!trusted[i-d]||!trusted[i+d])break;
   const t=(along[i]-along[i-d])/(along[i+d]-along[i-d]);
   chords.push(values[i-d]+t*(values[i+d]-values[i-d]));
  }
  if(chords.length<2)return v;
  const target=median(chords);
  if(Math.abs(target-v)>1.25||!inkNear(target,along[i]))return v;
  return (target*3+v)/4;
 });
}

function bandSeedAt(bands,index,q){
 let left=0,right=bands.length-1;
 if(q<=bands[0].y)right=1;
 else if(q>=bands[right].y)left=right-1;
 else while(right-left>1){const mid=(left+right)>>1;if(bands[mid].y<=q)left=mid;else right=mid;}
 const a=bands[left],b=bands[right],t=(q-a.y)/(b.y-a.y);
 return a.xs[index]+(b.xs[index]-a.xs[index])*t;
}

function traceRule(binary,w,h,axis,seeds,index,otherSpacing,stabilizeRules,bandSeeds=null){
 const cross=axis==='xs'?w:h,extent=axis==='xs'?h:w,ideal=seeds[index];
 const step=Math.max(2,Math.ceil(extent/900)),along=[];for(let q=0;q<extent;q+=step)along.push(q);if(along.at(-1)!==extent-1)along.push(extent-1);
 // Unequal-width columns need asymmetric corridors. Using the smaller gap
 // on BOTH sides prevented a displaced rule beside a narrow column being found.
 // Leave a small gap between adjacent corridors. At the midpoint a strong
 // handwritten stroke can otherwise attract BOTH traces and collapse a cell.
 // On a curved sheet, move this entire corridor with the same numbered
 // boundary in successive observed bands; never widen it across a neighbour.
 const seedAt=(i,q)=>bandSeeds?bandSeedAt(bandSeeds,i,q):seeds[i];
 const corridors=along.map(q=>{
  const centre=seedAt(index,q),before=index?seedAt(index-1,q):centre-(seedAt(1,q)-centre),after=index<seeds.length-1?seedAt(index+1,q):centre+(centre-seedAt(index-1,q));
  const low=Math.max(0,Math.ceil(centre-(centre-before)*.44)),high=Math.min(cross-1,Math.floor(centre+(after-centre)*.44));
  return {centre,low,high,radius:Math.max(2,centre-low,high-centre)};
 });
 const low=Math.min(...corridors.map(c=>c.low)),high=Math.max(...corridors.map(c=>c.high)),count=high-low+1;
 const half=Math.round(clamp(otherSpacing*.65,10,48)),stride=extent+1;
 const prefix=new Uint32Array(count*stride);
 for(let k=0;k<count;k++){
  const p=low+k,base=k*stride;let sum=0;
  for(let q=0;q<extent;q++){
   sum+=Math.max(axisPixel(binary,w,h,axis,p-1,q),axisPixel(binary,w,h,axis,p,q),axisPixel(binary,w,h,axis,p+1,q));
   prefix[base+q+1]=sum;
  }
 }
 const support=(k,q,span=half)=>{const a=Math.max(0,q-span),b=Math.min(extent,q+span+1),base=k*stride;return (prefix[base+b]-prefix[base+a])/(b-a);};
 let previous=new Float32Array(count).fill(-Infinity),current=new Float32Array(count).fill(-Infinity);
 const path=new Int16Array(count*along.length),maxMove=Math.max(1,Math.ceil(step*.45));
 const first=corridors[0];
 for(let k=first.low-low;k<=first.high-low;k++)previous[k]=support(k,along[0])*2-.035*Math.abs(low+k-first.centre)/first.radius;
 for(let n=1;n<along.length;n++){
  current.fill(-Infinity);
  const corridor=corridors[n];
  for(let k=corridor.low-low;k<=corridor.high-low;k++){
   let best=-Infinity,from=k;
   for(let j=Math.max(0,k-maxMove);j<=Math.min(count-1,k+maxMove);j++){
    const delta=Math.abs(j-k),score=previous[j]-.16*delta-.025*delta*delta;
    if(score>best){best=score;from=j;}
   }
   current[k]=best+support(k,along[n])*2-.035*Math.abs(low+k-corridor.centre)/corridor.radius;path[n*count+k]=from;
  }
  [previous,current]=[current,previous];
 }
 let chosen=0;for(let k=1;k<count;k++)if(previous[k]>previous[chosen])chosen=k;
 const values=new Array(along.length);
 if(!Number.isFinite(previous[chosen])){
  const points=along.map((q,n)=>axis==='xs'?{x:corridors[n].centre,y:q}:{x:q,y:corridors[n].centre});
  const last=points.at(-1);points.push(axis==='xs'?{x:last.x,y:extent}:{x:extent,y:last.y});
  return {points,confidence:0,coverage:0,weak:true,detected:false,seed:ideal,uncertainSegments:[],unsupportedRanges:[{from:0,to:extent}]};
 }
 for(let n=along.length-1;n>=0;n--){values[n]=low+chosen;chosen=path[n*count+chosen];}
 // Median smoothing removes single-pixel print specks without flattening bends.
 const smooth=values.map((v,i)=>median(values.slice(Math.max(0,i-2),Math.min(values.length,i+3))));
 // The ±1-pixel support used for tracing deliberately tolerates faint/broken
 // rules. It also creates a flat score plateau on BOTH sides of a solid rule.
 // Centre the accepted path on actual ink, without letting nearby handwriting
 // pull it across its corridor. A short directional window follows local bends;
 // the longer support still decides whether that ink belongs to a printed rule.
 const localHalf=Math.round(clamp(otherSpacing*.16,4,10));
 const refined=smooth.map((p,n)=>{
  const q=along[n],a=Math.max(0,q-localHalf),b=Math.min(extent,q+localHalf+1);
  let sum=0,weight=0;
  for(let x=Math.max(corridors[n].low,Math.round(p)-3);x<=Math.min(corridors[n].high,Math.round(p)+3);x++){
   if(support(x-low,q)<.45)continue;
   let ink=0;for(let y=a;y<b;y++)ink+=axisPixel(binary,w,h,axis,x,y);
   const directional=ink/(b-a),strength=Math.max(0,directional-.2)**2;
   sum+=x*strength;weight+=strength;
  }
  return weight?sum/weight:p;
 });
 let total=0,covered=0;
 const localEvidence=refined.map((p,n)=>{
  const k=clamp(Math.round(p)-low,0,count-1),s=support(k,along[n]);total+=s;if(s>=.6)covered++;
  return {long:s,short:support(k,along[n],localHalf)};
 });
 const mean=total/along.length,coverage=covered/along.length,confidence=mean*.55+coverage*.45,weak=mean<.48||coverage<.5;
 // The perspective crop owns the outside edges. A clipped/faint outside rule
 // must not pull an edge inward across the first/last cell's other boundary.
 const outside=index===0||index===seeds.length-1;
 // A good average must not conceal one long missing/overwritten section. Join
 // only its two supported endpoints instead of following a digit in that gap,
 // and expose the uncertain interval for review. This is geometry only: no
 // pixels are erased, sharpened or reconstructed by the line detector.
 const trusted=localEvidence.map(e=>e.long>=.5&&e.short>=.4);
 // A short ink island between two unsupported stretches is often a written
 // digit/crossing. It cannot anchor two separate bridges. Require at least one
 // cell's worth of continuous support before using such an island as a rule.
 for(let i=0;i<trusted.length;){
  if(!trusted[i]){i++;continue;}
  const first=i;while(i<trusted.length&&trusted[i])i++;
  if(first>0&&i<trusted.length&&along[i-1]-along[first]+step<Math.max(half*2,otherSpacing*.9))for(let j=first;j<i;j++)trusted[j]=false;
 }
 const uncertainSegments=[],unsupportedRanges=[];let start=-1;
 for(let n=0;n<=along.length;n++){
  if(n<along.length&&!trusted[n]){if(start<0)start=n;continue;}
  if(start<0)continue;
  const end=n-1,duration=along[end]-along[start]+step;
  if((weak||outside)&&duration>=Math.max(10,otherSpacing*.25)){
   unsupportedRanges.push({from:along[start],to:Math.min(extent,along[end]+step)});
  }
  if(!weak&&!outside&&duration>=Math.max(10,otherSpacing*.25)){
   const before=Math.max(0,start-1),after=Math.min(along.length-1,n);
   const from=Math.max(0,along[start]-localHalf),to=Math.min(extent,along[end]+localHalf);
   uncertainSegments.push({from,to,reason:'interrupted-rule'});
   // Do not extrapolate an unsupported end from a single endpoint. The path is
   // retained there and still visibly marked for review.
   if(start>0&&n<along.length)for(let j=start;j<n;j++){
    const t=(along[j]-along[before])/(along[after]-along[before]);
    refined[j]=refined[before]+(refined[after]-refined[before])*t;
   }
  }
  start=-1;
 }
 const centred=stabilizeRules&&!weak&&!outside?stabilizePrintedRule(refined,along,trusted,otherSpacing,step,
  (p,q)=>[-1,0,1].some(d=>axisPixel(binary,w,h,axis,Math.round(p)+d,q))):refined;
 const points=along.map((q,i)=>{
  const p=weak||outside?corridors[i].centre:centred[i];
  return axis==='xs'?{x:p,y:q}:{x:q,y:p};
 });
 // Geometrical boundaries include width/height; pixel centres stop one before.
 const last=points.at(-1);points.push(axis==='xs'?{x:last.x,y:extent}:{x:extent,y:last.y});
 return {points,confidence,coverage,weak,detected:!weak,seed:ideal,uncertainSegments,unsupportedRanges};
}

function pointAt(points,axis,q){
 const along=axis==='xs'?'y':'x',cross=axis==='xs'?'x':'y';
 let lo=0,hi=points.length-1;
 while(hi-lo>1){const mid=(lo+hi)>>1;if(points[mid][along]<=q)lo=mid;else hi=mid;}
 const a=points[lo],b=points[hi],t=clamp((q-a[along])/Math.max(1e-9,b[along]-a[along]),0,1);
 return a[cross]+(b[cross]-a[cross])*t;
}

export function meshLinePoints(mesh,axis,index){return (axis==='xs'?mesh?.columns:axis==='ys'?mesh?.rows:null)?.[index]?.points||[];}

export function uncertainRulePoints(rule,axis,{from,to}){
 const path=rule.points,along=axis==='xs'?'y':'x';
 if(!path?.length||to<=from)return [];
 const at=q=>axis==='xs'?{x:pointAt(path,axis,q),y:q}:{x:q,y:pointAt(path,axis,q)};
 return [at(from),...path.filter(p=>p[along]>from&&p[along]<to),at(to)];
}
export function meshCellCorners(mesh,col,row){
 const a=mesh?.nodes?.[row],b=mesh?.nodes?.[row+1];
 return a?.[col]&&a?.[col+1]&&b?.[col]&&b?.[col+1]?[a[col],a[col+1],b[col+1],b[col]]:null;
}
export function validGridMesh(mesh){
 if(!mesh||!ordered(mesh.xs,mesh.w)||!ordered(mesh.ys,mesh.h)||mesh.nodes?.length!==mesh.ys.length||mesh.nodes.some(row=>row.length!==mesh.xs.length))return false;
 if(mesh.nodes.some(row=>row.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0||p.x>mesh.w||p.y>mesh.h)))return false;
 for(let row=0;row<mesh.ys.length-1;row++)for(let col=0;col<mesh.xs.length-1;col++){
  const q=meshCellCorners(mesh,col,row),minArea=(mesh.xs[col+1]-mesh.xs[col])*(mesh.ys[row+1]-mesh.ys[row])*.08;
  let twiceArea=0;
  for(let i=0;i<4;i++){const a=q[i],b=q[(i+1)%4],c=q[(i+2)%4];if((b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x)<=0)return false;twiceArea+=a.x*b.y-b.x*a.y;}
  if(twiceArea/2<minArea)return false;
 }
 return true;
}

/** Trace both axes in the already perspective-cropped reading table. */
function faintRuleInk(binary,gray,w,h,axis){
 const extra=binary.slice();
 const across=axis==='xs'?1:w, along=axis==='xs'?w:1;
 // A faded printed stroke is darker than BOTH shoulders and continues in
 // the direction of the rule. A shadow edge only has one bright shoulder.
 const ridge=i=>Math.min(gray[i-3*across],gray[i+3*across])-gray[i]>=6;
 for(let y=4;y<h-4;y++)for(let x=4;x<w-4;x++){
  const i=y*w+x;
  if(binary[i]||!ridge(i))continue;
  let votes=0;
  for(let d=-3;d<=3;d++)if(ridge(i+d*along))votes++;
  if(votes>=6)extra[i]=1;
 }
 return extra;
}

// Compare the same measured interior widths at every offset. Discard gaps
// with an unobserved edge: those widths simply echo the printed template.
export function measuredColumnOffset(widths,weights){
 if(widths.length!==64||weights?.length!==64)return 0;
 const indices=widths.map((v,i)=>Number.isFinite(v)&&v>0&&i>=2&&i<62?i:-1).filter(i=>i>=0);
 if(indices.length<32)return 0;
 const mean=indices.reduce((sum,i)=>sum+widths[i],0)/indices.length;
 function score(offset){
  const avg=indices.reduce((sum,i)=>sum+weights[i+offset],0)/indices.length;
  let dot=0,xx=0,yy=0;
  for(const i of indices){
   const x=widths[i]-mean,y=weights[i+offset]-avg;
   dot+=x*y;xx+=x*x;yy+=y*y;
  }
  return xx>0&&yy>0?dot/Math.sqrt(xx*yy):0;
 }
 let best=0,maximum=score(0);
 for(const offset of [-1,1,-2,2]){
  const candidate=score(offset);
  if(candidate>maximum+1e-8){best=offset;maximum=candidate;}
 }
 return best;
}

export async function detectGridMesh(cal,{signal,onProgress=()=>{},stabilizeRules=false,gray=null}={}){
 const {binary,w,h,xs,ys}=cal;
 if(!(binary instanceof Uint8Array)||binary.length!==w*h||!ordered(xs,w)||!ordered(ys,h))throw Error('ग्रिड पहचानने के लिए सही फोटो और क्रम में पंक्तियाँ/कॉलम चाहिए।');
 cancelled(signal);await yieldFrame();
 const bandSeeds=cal.columnDetection==='banded-rule-registration'&&Array.isArray(cal.columnBands)&&cal.columnBands.length>=2&&
  cal.columnBands.every((band,i)=>Number.isFinite(band.y)&&band.y>=0&&band.y<=h&&(!i||band.y>cal.columnBands[i-1].y)&&band.xs?.length===xs.length&&ordered(band.xs,w))?cal.columnBands:null;
 const xSeeds=bandSeeds?xs:completeLattice(binary,w,h,'xs',xs),ySeeds=completeLattice(binary,w,h,'ys',ys);
 const columns=[],rows=[],weakLines=[],uncertainSegments=[],total=xs.length+ys.length;
 const xSpace=median(xSeeds.slice(1).map((p,i)=>p-xSeeds[i])),ySpace=median(ySeeds.slice(1).map((p,i)=>p-ySeeds[i]));
 let done=0;
 for(const [axis,seeds,out,otherSpace] of [['xs',xSeeds,columns,ySpace],['ys',ySeeds,rows,xSpace]]){
  let faint=null;
  for(let i=0;i<seeds.length;i++){
   cancelled(signal);let line=traceRule(binary,w,h,axis,seeds,i,otherSpace,stabilizeRules,axis==='xs'?bandSeeds:null);
   if(stabilizeRules&&gray?.length===w*h&&(line.weak||line.uncertainSegments.length)){
    faint??=faintRuleInk(binary,gray,w,h,axis);
    const retry=traceRule(faint,w,h,axis,seeds,i,otherSpace,stabilizeRules,axis==='xs'?bandSeeds:null);
    const gapLength=rule=>rule.uncertainSegments.reduce((sum,s)=>sum+s.to-s.from,0);
    if(!retry.weak&&retry.coverage>=line.coverage&&retry.confidence>=line.confidence&&
       (line.weak||gapLength(retry)<gapLength(line)))line=retry;
   }
   out.push(line);
   if(line.weak)weakLines.push({axis,index:i,confidence:line.confidence});
   for(const segment of line.uncertainSegments)uncertainSegments.push({axis,index:i,...segment});
   onProgress(++done,total);if(done%3===0)await yieldFrame();
  }
 }
 cancelled(signal);
 const nodes=ySeeds.map((y,row)=>xSeeds.map((x,col)=>{
  let px=x,py=y;for(let n=0;n<8;n++){px=pointAt(columns[col].points,'xs',py);py=pointAt(rows[row].points,'ys',px);}
  return {x:clamp(px,0,w),y:clamp(py,0,h)};
 }));
 const columnDetection=cal.columnDetection||null;
 const columnRegistration=cal.columnRegistration||null;
 const templateColumns=columnDetection==='weighted-template'||columnDetection==='banded-rule-registration'||String(columnDetection||'').startsWith('global-rule-registration');
 const weakColumnRegistration=templateColumns&&Number.isFinite(columnRegistration?.support)&&columnRegistration.support<.75;
 const sampleRows=[.25,.5,.75].map(f=>nodes[Math.round((nodes.length-1)*f)]);
 const measuredWidths=columns.slice(1).map((line,i)=>line.weak||columns[i].weak?null:median(sampleRows.map(row=>row[i+1].x-row[i].x)));
 const columnPatternOffset=measuredColumnOffset(measuredWidths,cal.columnWeights);
 const mesh={version:2,w,h,xs:[...xs],ys:[...ys],columns,rows,nodes,weakLines,uncertainSegments,
  columnDetection,templateColumns,columnRegistration,weakColumnRegistration,columnPatternOffset,
  reviewRequired:weakLines.length>0||uncertainSegments.length>0||templateColumns||columnPatternOffset!==0,seedRecovery:{columns:xSeeds!==xs,rows:ySeeds!==ys}};
 if(!validGridMesh(mesh))throw Error('फोटो की कुछ लाइनें आपस में मिल रही हैं। टेबल के चार कोने और ग्रिड फिर जाँचें।');
 return mesh;
}

// A Coons patch follows all four traced edges, including bends BETWEEN the
// intersections. Corner-only bilinear interpolation loses those bends and can
// move ink from above/below a rule into the next OCR box.
function edgePoint(mesh,axis,index,a,b,t){
 const along=axis==='xs'?'y':'x',cross=axis==='xs'?'x':'y';
 const q=a[along]+(b[along]-a[along])*t,points=meshLinePoints(mesh,axis,index);
 if(points.length<2)return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
 const value=pointAt(points,axis,q);
 // Shared nodes may differ by a fraction after intersection iteration. Keep
 // neighbouring patches exactly joined without discarding the traced curve.
 const correction=(a[cross]-pointAt(points,axis,a[along]))*(1-t)+(b[cross]-pointAt(points,axis,b[along]))*t;
 return {[along]:q,[cross]:value+correction};
}
function blendEdges(tl,tr,br,bl,top,bottom,left,right,u,v){
 return {
  x:(1-v)*top.x+v*bottom.x+(1-u)*left.x+u*right.x-((1-v)*((1-u)*tl.x+u*tr.x)+v*((1-u)*bl.x+u*br.x)),
  y:(1-v)*top.y+v*bottom.y+(1-u)*left.y+u*right.y-((1-v)*((1-u)*tl.y+u*tr.y)+v*((1-u)*bl.y+u*br.y))
 };
}
export function meshCellPoint(mesh,col,row,u,v){
 const [tl,tr,br,bl]=meshCellCorners(mesh,col,row);
 return blendEdges(tl,tr,br,bl,edgePoint(mesh,'ys',row,tl,tr,u),edgePoint(mesh,'ys',row+1,bl,br,u),edgePoint(mesh,'xs',col,tl,bl,v),edgePoint(mesh,'xs',col+1,tr,br,v),u,v);
}

// Reject a locally folded curved patch too, not only a folded corner polygon.
export function validCurvedGridMesh(mesh){
 if(!validGridMesh(mesh))return false;
 for(let row=0;row<mesh.ys.length-1;row++)for(let col=0;col<mesh.xs.length-1;col++){
  let previous=null;
  for(let j=0;j<=8;j++){
   const current=[];
   for(let i=0;i<=8;i++){
    const p=meshCellPoint(mesh,col,row,i/8,j/8);current.push(p);
    if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<-.01||p.y<-.01||p.x>mesh.w+.01||p.y>mesh.h+.01)return false;
    if(previous&&i){const q=[previous[i-1],previous[i],p,current[i-1]];for(let k=0;k<4;k++){const a=q[k],b=q[(k+1)%4],c=q[(k+2)%4];if((b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x)<=0)return false;}}
   }
   previous=current;
  }
 }
 return true;
}

/** Flatten each curved cell, preserving its complete traced boundary. */
export async function rectifyMeshCanvas(source,mesh,{signal,originalSource,sourceQuad}={}){
 if(!validGridMesh(mesh)||source.width!==mesh.w||source.height!==mesh.h)throw Error('फोटो और लाइन ग्रिड का आकार मेल नहीं खाता।');
 const {w,h,xs,ys}=mesh;cancelled(signal);
 if(!validCurvedGridMesh(mesh))throw Error('कुछ टेढ़ी लाइनें आपस में कट रही हैं। टेबल के कोने फिर मिलाएँ।');
 // Trace on the perspective preview, but compose both maps and read original
 // camera pixels once. A second warp of the preview would blur small digits.
 if(!!originalSource!==!!sourceQuad||originalSource&&!validGridQuad(sourceQuad,originalSource.width,originalSource.height))throw Error('मूल फोटो और टेबल के कोने सही नहीं हैं।');
 const input=originalSource||source,projection=originalSource?quadProjection(sourceQuad):null;
 const data=input.getContext('2d',{willReadFrequently:true}).getImageData(0,0,input.width,input.height).data;
 const sample=createOcrPixelSampler(data,input.width,input.height);
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d'),output=ctx.createImageData(w,h),dst=output.data;
 // Cache boundary points once per output coordinate rather than doing binary
 // searches four times for every pixel on the phone.
 const patches=ys.slice(1).map((_,row)=>xs.slice(1).map((_,col)=>{
  const [tl,tr,br,bl]=meshCellCorners(mesh,col,row),xStart=Math.max(0,Math.ceil(xs[col]-.5)),xEnd=Math.min(w,Math.ceil(xs[col+1]-.5)),yStart=Math.max(0,Math.ceil(ys[row]-.5)),yEnd=Math.min(h,Math.ceil(ys[row+1]-.5));
  const top=[],bottom=[],left=[],right=[];
  for(let x=xStart;x<xEnd;x++){const u=(x+.5-xs[col])/(xs[col+1]-xs[col]);top.push(edgePoint(mesh,'ys',row,tl,tr,u));bottom.push(edgePoint(mesh,'ys',row+1,bl,br,u));}
  for(let y=yStart;y<yEnd;y++){const v=(y+.5-ys[row])/(ys[row+1]-ys[row]);left.push(edgePoint(mesh,'xs',col,tl,bl,v));right.push(edgePoint(mesh,'xs',col+1,tr,br,v));}
  return {tl,tr,br,bl,xStart,yStart,top,bottom,left,right};
 }));
 let row=0;
 for(let y=0;y<h;y++){
  if(y%32===0){cancelled(signal);await yieldFrame();}
  while(row<ys.length-2&&y+.5>=ys[row+1])row++;
  const v=clamp((y+.5-ys[row])/(ys[row+1]-ys[row]),0,1);let col=0;
  for(let x=0;x<w;x++){
   while(col<xs.length-2&&x+.5>=xs[col+1])col++;
   const u=clamp((x+.5-xs[col])/(xs[col+1]-xs[col]),0,1),p=patches[row][col];
   const mapped=blendEdges(p.tl,p.tr,p.br,p.bl,p.top[x-p.xStart],p.bottom[x-p.xStart],p.left[y-p.yStart],p.right[y-p.yStart],u,v);
   const pixel=projection?projectGridPoint(projection,mapped.x/w,mapped.y/h):mapped;
   sample(pixel.x-.5,pixel.y-.5,dst,(y*w+x)*4);
  }
 }
 ctx.putImageData(output,0,0);return canvas;
}
