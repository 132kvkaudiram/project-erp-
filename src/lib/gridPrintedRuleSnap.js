// Conservative, local boundary correction. These are image-evidence scores,
// never OCR confidence probabilities. The input pixels are read only.
const finitePoint=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y);
const cross=(a,b)=>a.x*b.y-a.y*b.x;
const subtract=(a,b)=>({x:a.x-b.x,y:a.y-b.y});

export function findPrintedRuleSnap({gray,w,h,a,b,radius=10}){
 if(!gray||gray.length!==w*h||!finitePoint(a)||!finitePoint(b)||!Number.isFinite(radius)||radius<1)return {ok:false,reason:'invalid-input'};
 const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
 if(length<24)return {ok:false,reason:'short-rule'};
 const normal={x:-dy/length,y:dx/length},limit=Math.min(14,Math.floor(radius));
 const sample=(x,y)=>{x=Math.round(x);y=Math.round(y);return x<0||y<0||x>=w||y>=h?null:gray[y*w+x]};
 const candidates=[];
 for(let offset=-limit;offset<=limit;offset++){
  let supported=0,valid=0,contrastSum=0,bands=0;
  for(let band=0;band<12;band++){
   let bandSupport=0;
   for(let j=0;j<5;j++){
    // Avoid corner intersections; a digit stroke has to survive 12 independent
    // portions of the rule before it can move an OCR boundary.
    const t=.06+.88*(band+(j+.5)/5)/12,x=a.x+dx*t+normal.x*offset,y=a.y+dy*t+normal.y*offset;
    const mid=sample(x,y),left=sample(x-normal.x*5,y-normal.y*5),right=sample(x+normal.x*5,y+normal.y*5);
    if(mid===null||left===null||right===null)continue;
    valid++;
    const contrast=Math.min(left-mid,right-mid);
    // Requiring light paper on BOTH sides rejects table shadows and page edges.
    if(mid<190&&contrast>=20){supported++;bandSupport++;contrastSum+=contrast;}
   }
   if(bandSupport>=3)bands++;
  }
  candidates.push({offset,supported,valid,bands,score:contrastSum/60});
 }
 const eligible=candidates.filter(c=>c.valid>=54&&c.supported>=38&&c.bands>=9).sort((a,b)=>b.score-a.score||Math.abs(a.offset)-Math.abs(b.offset));
 if(!eligible.length)return {ok:false,reason:'weak-rule'};
 const best=eligible[0];
 // Treat adjacent pixels of a thick printed stroke as one ridge. A second
 // independently supported rule is ambiguous: do not pick the darker one.
 const other=eligible.find(c=>Math.abs(c.offset-best.offset)>3&&c.score>=best.score*.75);
 if(other)return {ok:false,reason:'ambiguous-rules'};
 const ridge=eligible.filter(c=>Math.abs(c.offset-best.offset)<=3&&c.score>=best.score*.85);
 const offset=ridge.reduce((s,c)=>s+c.offset*c.score,0)/ridge.reduce((s,c)=>s+c.score,0);
 const shift=p=>({x:p.x+normal.x*offset,y:p.y+normal.y*offset});
 return {ok:true,offset,a:shift(a),b:shift(b),evidence:{supportedSamples:best.supported,totalSamples:60,supportedBands:best.bands,totalBands:12}};
}

export function snapPrintedGridBoundary({gray,w,h,lines,index,axis}){
 if(!['xs','ys'].includes(axis)||!Array.isArray(lines)||!Number.isInteger(index)||index<=0||index>=lines.length-1||lines.some((v,i)=>!Number.isFinite(v)||(i&&v<=lines[i-1])))return {ok:false,reason:'invalid-boundary'};
 const value=lines[index],gap=Math.min(value-lines[index-1],lines[index+1]-value),radius=Math.min(12,gap*.22);
 const a=axis==='xs'?{x:value,y:0}:{x:0,y:value},b=axis==='xs'?{x:value,y:h-1}:{x:w-1,y:value};
 const result=findPrintedRuleSnap({gray,w,h,a,b,radius});
 if(!result.ok)return result;
 const next=axis==='xs'?result.a.x:result.a.y;
 if(next<=lines[index-1]+2||next>=lines[index+1]-2)return {ok:false,reason:'neighbor-boundary'};
 return {...result,value:next};
}

export function snapPrintedGridCorner({gray,w,h,quad,index,radius=10}){
 if(!Array.isArray(quad)||quad.length!==4||quad.some(p=>!finitePoint(p))||!Number.isInteger(index)||index<0||index>3)return {ok:false,reason:'invalid-corner'};
 const origin=quad[index];
 const edges=[quad[(index+3)%4],quad[(index+1)%4]].map(end=>{
  const length=Math.hypot(end.x-origin.x,end.y-origin.y),part=Math.min(.55,400/length);
  return findPrintedRuleSnap({gray,w,h,a:origin,b:{x:origin.x+(end.x-origin.x)*part,y:origin.y+(end.y-origin.y)*part},radius});
 });
 if(edges.some(edge=>!edge.ok))return {ok:false,reason:edges.find(edge=>!edge.ok).reason};
 const [first,second]=edges,u=subtract(first.b,first.a),v=subtract(second.b,second.a),denominator=cross(u,v);
 if(Math.abs(denominator)<1e-8)return {ok:false,reason:'parallel-edges'};
 const t=cross(subtract(second.a,first.a),v)/denominator,point={x:first.a.x+t*u.x,y:first.a.y+t*u.y};
 if(!finitePoint(point)||point.x<0||point.y<0||point.x>=w||point.y>=h||Math.hypot(point.x-origin.x,point.y-origin.y)>Math.min(14,radius)*1.7)return {ok:false,reason:'unsafe-corner'};
 return {ok:true,point,evidence:edges.map(edge=>edge.evidence)};
}
