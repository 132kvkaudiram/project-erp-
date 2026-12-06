import {detectWithDeskew} from './gridDeskew.js';
import {detectWithPerspective} from './gridPerspective.js';
// Locate the 28-row station table from repeated printed rules, not its fixed
// position in a camera photo. No OCR/provider calls and no reading inference.
const median=a=>{const s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length/2)]||0};
function peaks(scores,threshold=.4){
 const out=[];let group=[];
 const flush=()=>{if(group.length){const total=group.reduce((s,p)=>s+scores[p],0);out.push({p:group.reduce((s,p)=>s+p*scores[p],0)/total,score:Math.max(...group.map(p=>scores[p]))});group=[]}};
 for(let i=0;i<scores.length;i++){if(scores[i]>=threshold){if(group.length&&i-group.at(-1)>2)flush();group.push(i)}else if(group.length&&i-group.at(-1)>2)flush()}flush();return out;
}
function rowSequence(points,height,minPitch=.007,allowGap=false){
 const required=allowGap?28:29;
 if(points.length<required)return null;
 let best=null;const chains=[];
 // Perspective and a bent sheet make row spacing change gradually. A local
 // 29-rule chain is therefore stronger evidence than a constant pitch.
 for(let i=0;i+28<points.length;i++){
  const chain=points.slice(i,i+29),gaps=chain.slice(1).map((p,n)=>p.p-chain[n].p),step=median(gaps);
  if(step<height*minPitch||step>height*.035||gaps.some((g,n)=>g<step*.72||g>step*1.3||n&&Math.abs(g-gaps[n-1])>step*.22))continue;
  const start=chain[0].p,end=chain.at(-1).p,next=points[i+29]?.p-end;
  const value=200+chain.reduce((s,p)=>s+p.score,0)+(i===0||start-points[i-1].p>step*1.3?4:0)+(i+29===points.length||next>step*1.3?4:0)-(next>step*.65&&next<step*1.3?20:0);
  const found={start,end,step:(end-start)/28,matched:29,value,fractions:chain.map(p=>(p.p-start)/(end-start))};chains.push(found);
  if(!best||value>best.value)best=found;
 }
 // A printed line just above or below the table (a neighbouring box) gives a
 // second, one-row-shifted chain. Keep it as an alternate: which one is the
 // table is decided across all bands, not inside a single band.
 if(best)return {...best,alternates:chains.filter(c=>c!==best&&Math.abs(c.start-best.start)>best.step*.5).sort((a,b)=>b.value-a.value).slice(0,3)};
 for(let i=0;i+required<=points.length;i++)for(let j=i+1;j<Math.min(points.length,i+5);j++)for(let div=1;div<=3;div++){
  const step=(points[j].p-points[i].p)/div;if(step<height*minPitch||step>height*.035||points[i].p+28*step>height-1)continue;
  let cursor=i,score=0,error=0,missing=0;
  const found=[];
  for(let r=0;r<=28;r++){
   const ideal=points[i].p+r*step;
   // The rows and their peaks are both ordered. A single forward cursor
   // finds the nearest rule without rescanning every peak for every row.
   while(cursor+1<points.length&&Math.abs(points[cursor+1].p-ideal)<Math.abs(points[cursor].p-ideal))cursor++;
   const point=points[cursor],distance=Math.abs(point.p-ideal);
   if(distance>=step*.23){
    if(!allowGap||missing||r===0||r===28)break;
    found.push(null);
    missing++;
    continue;
   }
   score+=point.score;error+=distance/step;found.push(point.p);
  }
  if(found.length!==29)continue;
  const matched=found.length-missing,value=matched*4+score-error*.4;
  if(!best||value>best.value){
   const start=found[0],end=found[28],span=end-start;
   // Use the measured rows even when an extra ink stroke broke the simple
   // chain. Equal spacing would move a bent row into the adjacent hour.
   best={start,end,step:span/28,matched,value,fractions:found.map(y=>y===null?null:(y-start)/span)};
  }
 }
 return best;
}
function bestRowSequence(peakSets,height,minPitch,allowGap=false){
 let best=null;
 for(const points of peakSets){
  const candidate=rowSequence(points,height,minPitch,allowGap);
  if(candidate&&(!best||candidate.value>best.value))best=candidate;
 }
 return best;
}
function fit(points){const n=points.length,sx=points.reduce((s,p)=>s+p[0],0),sy=points.reduce((s,p)=>s+p[1],0),sxx=points.reduce((s,p)=>s+p[0]*p[0],0),sxy=points.reduce((s,p)=>s+p[0]*p[1],0),b=(n*sxy-sx*sy)/(n*sxx-sx*sx||1);return {a:(sy-b*sx)/n,b}}
function outsideRule(binary,w,h,line,step){
 const radius=Math.max(4,Math.round(step*.6)),n=radius*2+1,dx=3,points=[];
 for(let x=0;x<w;x+=dx)points.push(x);
 const support=(x,y)=>{let hits=0,total=0;for(let xx=Math.max(0,x-15);xx<=Math.min(w-1,x+15);xx++){const yy=Math.round(y+line.b*(xx-x));if(yy<1||yy>=h-1)continue;hits+=binary[yy*w+xx]||binary[(yy-1)*w+xx]||binary[(yy+1)*w+xx]?1:0;total++}return total?hits/total:0};
 let prev=new Float32Array(n),next=new Float32Array(n);const paths=new Int16Array(points.length*n);
 for(let j=0;j<n;j++)prev[j]=support(0,Math.round(line.a)+j-radius)*2-Math.abs(j-radius)*.02;
 for(let i=1;i<points.length;i++)for(let j=0;j<n;j++){
  let best=-Infinity,kBest=j;for(let k=Math.max(0,j-2);k<=Math.min(n-1,j+2);k++){const value=prev[k]-Math.abs(j-k)*.13;if(value>best){best=value;kBest=k}}
  next[j]=best+support(points[i],Math.round(line.a+line.b*points[i])+j-radius)*2-Math.abs(j-radius)*.008;paths[i*n+j]=kBest;
  if(j===n-1)[prev,next]=[next,prev];
 }
 let j=0;for(let k=1;k<n;k++)if(prev[k]>prev[j])j=k;
 const curve=new Array(points.length);for(let i=points.length-1;i>=0;i--){const x=points[i],y=Math.round(line.a+line.b*x)+j-radius;curve[i]={x,y,score:support(x,y)};j=paths[i*n+j]}
 const center=Math.floor(curve.length*.5);let left=center,right=center,gap=0;
 for(let i=center;i>=0;i--){if(curve[i].score>.57){left=i;gap=0}else if(++gap>6)break}
 gap=0;for(let i=center;i<curve.length;i++){if(curve[i].score>.57){right=i;gap=0}else if(++gap>6)break}
 return {left:curve[left],right:curve[right],curve};
}
function rowConsensus(bands,w){
 // Every band offers its best chain plus one-row-shifted alternates.
 const entries=bands.flatMap((band,id)=>[{...band,id},...(band.alternates||[]).map(alt=>({...alt,x:band.x,id,alternate:true}))]);
 let best=[],bestValue=-Infinity;
 // Deterministic two-band hypotheses tolerate skew without treating the
 // absolute y coordinate as an outlier. Both top AND bottom must agree.
 for(let i=0;i<entries.length;i++)for(let j=i+1;j<entries.length;j++){
  const a=entries[i],b=entries[j];if(b.x-a.x<w*.2)continue;
  const top=fit([[a.x,a.start],[b.x,b.start]]),bottom=fit([[a.x,a.end],[b.x,b.end]]);
  if(Math.max(Math.abs(top.b),Math.abs(bottom.b))>.2)continue;
  const byBand=new Map();
  for(const p of entries){
   const error=Math.max(Math.abs(p.start-top.a-top.b*p.x),Math.abs(p.end-bottom.a-bottom.b*p.x));
   if(error<p.step*.55&&(!byBand.has(p.id)||error<byBand.get(p.id).error))byBand.set(p.id,{p,error});
  }
  const good=[...byBand.values()].map(v=>v.p).sort((p,q)=>p.x-q.x),value=good.reduce((s,p)=>s+p.value,0);
  const span=good.length?good.at(-1).x-good[0].x:0,bestSpan=best.length?best.at(-1).x-best[0].x:0;
  if(good.length>best.length||good.length===best.length&&(span>bestSpan||span===bestSpan&&value>bestValue)){best=good;bestValue=value}
 }
 return best;
}
function tableExtent(binary,w,h,upper,lower,fractions){
 const valid=[],curve=upper.curve,allLines=[],allGaps=[];
 const ink=(x,y)=>{let sum=0,n=0;for(let dx=-5;dx<=5;dx++){const xx=x+dx,yy=Math.round(y);if(xx<0||xx>=w||yy<1||yy>=h-1)continue;sum+=binary[yy*w+xx]||binary[(yy-1)*w+xx]||binary[(yy+1)*w+xx]?1:0;n++}return n?sum/n:0};
 for(let i=0;i<curve.length;i++){
  const {x,y}=curve[i],span=lower.curve[i].y-y,lines=[],gaps=[];
  for(let r=0;r<fractions.length;r++){
   lines.push(ink(x,y+span*fractions[r]));
   if(r)gaps.push(ink(x,y+span*(fractions[r-1]+fractions[r])/2));
  }
  allLines.push(lines);allGaps.push(gaps);valid.push(median(lines)>.52&&median(lines)-median(gaps)>.19);
 }
 // A desk shadow is dark at the row rules AND inside the cells. It cannot
 // extend the table just because its top/bottom trace has high ink support.
 const spanOf=flags=>{
  let centre=Math.floor(flags.length/2);if(!flags[centre]){centre=flags.findIndex((v,i)=>v&&i>flags.length*.3&&i<flags.length*.7);if(centre<0)return null}
  let left=centre,right=centre;
  for(const dir of [-1,1]){let gap=0;for(let i=centre;i>=0&&i<flags.length;i+=dir){if(flags[i]){if(dir<0)left=i;else right=i;gap=0}else if(++gap>7)break}}
  return {left:Math.max(0,left-1),right:Math.min(curve.length-1,right+1)};
 };
 const whole=spanOf(valid);if(!whole)return null;
 const boundary=side=>{
  const samples=[];
  for(let r=0;r<=24;r+=4){
   const span=spanOf(allLines.map((lines,i)=>{const a=median(lines.slice(r,r+5)),b=median(allGaps[i].slice(r,r+4));return a>.52&&a-b>.19}));
   if(span&&Math.abs(span[side]-whole[side])<w*.04/3)samples.push([fractions[r+2],curve[span[side]].x]);
  }
  if(samples.length<4)return {a:curve[whole[side]].x,b:0};
  const line=fit(samples),errors=samples.map(([f,x])=>Math.abs(x-line.a-line.b*f)),limit=Math.max(4,median(errors)*2.5),good=samples.filter((s,i)=>errors[i]<=limit);
  return good.length>=4?fit(good):line;
 };
 const right=boundary('right'),left=boundary('left');
 const point=(trace,line,f)=>{const x=Math.max(0,Math.min(w-1,line.a+line.b*f)),i=Math.min(trace.length-1,Math.round(x/3));return {x,y:trace[i].y}};
 // The traced outer rule can run on past the table through a shadow, a
 // neighbouring box or the paper edge. The row-rule pattern stops at the table,
 // but it is only believed where a printed border rule really joins the two
 // left corners there: handwriting in the first column can fool the pattern.
 const borderInk=(p,q)=>{
  const n=Math.max(8,Math.round(Math.abs(q.y-p.y)/2));let hit=0;
  for(let i=1;i<n;i++){
   const t=i/n,x=Math.round(p.x+(q.x-p.x)*t),y=Math.round(p.y+(q.y-p.y)*t);
   if(x<1||x>=w-1||y<0||y>=h)continue;
   if(binary[y*w+x]||binary[y*w+x-1]||binary[y*w+x+1])hit++;
  }
  return hit/(n-1);
 };
 const ends={upper:upper.left,lower:lower.left},bounds={upper:point(upper.curve,left,0),lower:point(lower.curve,left,1)};
 const near=k=>ends[k].x<bounds[k].x-3&&bounds[k].x-ends[k].x<w*.04;
 let leftEdge=ends,support=borderInk(ends.upper,ends.lower);
 for(const candidate of [{upper:bounds.upper,lower:ends.lower,ok:near('upper')},{upper:ends.upper,lower:bounds.lower,ok:near('lower')},{upper:bounds.upper,lower:bounds.lower,ok:near('upper')&&near('lower')}]){
  if(!candidate.ok)continue;
  const score=borderInk(candidate.upper,candidate.lower);
  if(score>.6&&score>support+.2){leftEdge=candidate;support=score}
 }
 // A sheet printed without a left border rule has nothing to confirm either
 // candidate; there the row pattern is the only evidence of where the table ends.
 if(leftEdge===ends&&support<.3){
  leftEdge={upper:near('upper')?bounds.upper:ends.upper,lower:near('lower')?bounds.lower:ends.lower};
 }
 return {upper:{left:leftEdge.upper,right:point(upper.curve,right,0)},lower:{left:leftEdge.lower,right:point(lower.curve,right,1)}};
}

function outsideHeaderSupport(binary,w,h,left,right,step,dir){
 const scores=[];
 for(let offset=step*.9;offset<=step*5.5;offset+=.7){
  let hits=0;
  const count=100;
  for(let i=0;i<count;i++){
   const fraction=.08+.84*i/(count-1),x=Math.round(left.x+(right.x-left.x)*fraction),y=Math.round(left.y+(right.y-left.y)*fraction+dir*offset);
   if(x<0||x>=w||y<2||y>=h-2)continue;
   if(binary[(y-2)*w+x]||binary[(y-1)*w+x]||binary[y*w+x]||binary[(y+1)*w+x]||binary[(y+2)*w+x])hits++;
  }
  scores.push(hits/count);
 }
 return Math.max(0,...scores);
}
export function detectErpTableQuad(binary,w,h,{expanded=false,narrow=false}={}){
 if(!binary||binary.length!==w*h)return {ok:false,reason:'फोटो की लाइनें नहीं मिलीं।'};
 const bands=[],incompleteBands=[];
 const bandCount=narrow?21:13;
 const minPitch=expanded?.0045:.007;
 for(let b=0;b<bandCount;b++){
  const x0=Math.round(w*(.055+b*.84/(bandCount-1))),x1=Math.min(w,Math.round(x0+w*(narrow?.027:.058))),scores=new Float32Array(h);
  for(let y=Math.round(h*.025);y<h-1;y++){
   let ink=0;for(let x=x0;x<x1;x++)ink+=binary[y*w+x]||binary[Math.max(0,y-1)*w+x]||binary[Math.min(h-1,y+1)*w+x]?1:0;
   scores[y]=ink/(x1-x0);
  }
  const x=(x0+x1)/2,peakSets=[.76,.66,.56].map(threshold=>peaks(scores,threshold));
  const sequence=bestRowSequence(peakSets,h,minPitch);
  if(sequence)bands.push({x,...sequence});
  else if(narrow)incompleteBands.push({x,peakSets});
 }
 let good=rowConsensus(bands,w),recovered=false;
 if(good.length<3&&incompleteBands.length){
  // A fold can hide different row segments in different strips of the sheet.
  // Recover only if each of the 29 rules is actually seen across multiple
  // strips. A rule missing across the photo must still go to manual alignment.
  const candidates=[...bands];
  for(const {x,peakSets} of incompleteBands){
   const best=bestRowSequence(peakSets,h,minPitch,true);
   if(best)candidates.push({x,...best});
  }
  const agreed=rowConsensus(candidates.sort((a,b)=>a.x-b.x),w);
  if(agreed.length>=5&&agreed.at(-1).x-agreed[0].x>=w*.4){
   recovered=agreed[0].fractions.every((_,row)=>{
    const seen=agreed.filter(b=>Number.isFinite(b.fractions[row]));
    return seen.length>=3&&seen.at(-1).x-seen[0].x>=w*.12;
   });
   if(recovered)good=agreed;
  }
 }
 if(bands.length<3&&!recovered)return {ok:false,reason:'28 पंक्तियों की पूरी टेबल साफ़ नहीं मिली। चार कोने मिलाएँ।',bands:bands.length};
 if(good.length<3)return {ok:false,reason:'फोटो का झुकाव अधिक है। टेबल के चार कोने मिलाएँ।'};
 const step=median(good.map(b=>b.step));
 const top=fit(good.map(b=>[b.x,b.start])),bottom=fit(good.map(b=>[b.x,b.end]));
 const rowFractions=Array.from({length:29},(_,r)=>median(good.map(b=>b.fractions[r]).filter(Number.isFinite)));
 const tracedUpper=outsideRule(binary,w,h,top,step),tracedLower=outsideRule(binary,w,h,bottom,step);
 const extent=tableExtent(binary,w,h,tracedUpper,tracedLower,rowFractions);
 if(!extent)return {ok:false,reason:'टेबल और गहरी परछाई की सीमा स्पष्ट नहीं है। चार कोने मिलाएँ।'};
 const {upper,lower}=extent;
 if(Math.min(upper.right.x-upper.left.x,lower.right.x-lower.left.x)>w*(expanded?.37:.55)){
  const limit=p=>({x:Math.max(0,Math.min(w,p.x)),y:Math.max(0,Math.min(h,p.y))});
  const quad=[upper.left,upper.right,lower.right,lower.left].map(limit);
  const orientationEvidence={above:outsideHeaderSupport(binary,w,h,quad[0],quad[1],step,-1),below:outsideHeaderSupport(binary,w,h,quad[3],quad[2],step,1)};
  return {ok:true,quad,bands:good.length,rowRules:29,rowFractions,method:recovered?'printed-rule-consensus+cross-band-rows':'printed-rule-consensus',orientationEvidence,edgeClipped:upper.left.x<4||lower.left.x<4||upper.right.x>w-5||lower.right.x>w-5};
 }
 return {ok:false,reason:'टेबल की बाहरी लाइन अधूरी है। चार कोने मिलाएँ।'};

}

// Tilt-tolerant entry point used by the alignment screen.
// Pass the grey image when available: the upright copy is then rotated
// before thresholding, which keeps thin printed rules intact.
export function detectErpTableQuadTilted(binary,w,h,{gray,threshold,wide=false,perspective=true,convergence}={}){
 const detect=(b,bw,bh,frame)=>{
  const expanded=!!frame?.extended;
  const result=detectErpTableQuad(b,bw,bh,{expanded});
  if(result.ok||!wide)return result;
  const narrow=detectErpTableQuad(b,bw,bh,{expanded,narrow:true});
  return narrow.ok?narrow:result;
 };
 // Roll is levelled by rotation; pitch/yaw (converging rules) by a homography first.
 const run=(b,bw,bh,g)=>detectWithDeskew(detect,b,bw,bh,{gray:g,threshold,extendedMaxDeg:wide?45:0});
 return perspective===false?run(binary,w,h,gray):detectWithPerspective(run,binary,w,h,{gray,threshold,convergence});
}
