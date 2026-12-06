import {detectWithDeskew,boxToUpright} from './gridDeskew.js';
import {detectWithPerspective} from './gridPerspective.js';
// Locate this station's DAILY ENERGY form from printed rules. Coordinates are
// measured in the input image; no OCR, inferred readings, or photo percentages.
// The asymmetric column signature disambiguates Previous/Present from Diff/MF
// and from the large, regular ERP grid elsewhere on the same page.
const median=a=>{const s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length/2)]||0};
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function peaks(values,threshold,gap=1){
 const out=[];let group=[];
 const flush=()=>{if(!group.length)return;const total=group.reduce((s,i)=>s+values[i],0);out.push({p:group.reduce((s,i)=>s+i*values[i],0)/total,score:Math.max(...group.map(i=>values[i]))});group=[]};
 for(let i=0;i<values.length;i++){if(values[i]>=threshold){if(group.length&&i-group.at(-1)>gap+1)flush();group.push(i)}else if(group.length&&i-group.at(-1)>gap)flush()}flush();return out;
}
function fit(points){
 const n=points.length,sx=points.reduce((s,p)=>s+p[0],0),sy=points.reduce((s,p)=>s+p[1],0),sxx=points.reduce((s,p)=>s+p[0]*p[0],0),sxy=points.reduce((s,p)=>s+p[0]*p[1],0),b=(n*sxy-sx*sy)/(n*sxx-sx*sx||1);
 return {a:(sy-b*sx)/n,b};
}
function rowChains(points,h,count){
 const out=[];
 for(let i=0;i+count<points.length;i++){
  const chain=points.slice(i,i+count+1),gaps=chain.slice(1).map((p,j)=>p.p-chain[j].p),step=median(gaps);
  if(step<3.2||step>h*.075||gaps.some((g,j)=>g<step*.65||g>step*1.4||j&&Math.abs(g-gaps[j-1])>step*.36))continue;
  // A complete 25-row family must terminate at both ends. Taking 25 rows out
  // of the 28-row ERP table is not evidence of a Daily Energy table.
  const extendsFamily=gap=>gap>step*.65&&gap<step*1.4;
  if(i&&extendsFamily(chain[0].p-points[i-1].p)||i+count+1<points.length&&extendsFamily(points[i+count+1].p-chain.at(-1).p))continue;
  out.push({start:chain[0].p,end:chain.at(-1).p,step,chain,value:chain.reduce((s,p)=>s+p.score,0)});
 }
 return out;
}
function verticalRules(binary,w,h,top,bottom){
 const y0=Math.max(1,Math.ceil(top)),y1=Math.min(h-2,Math.floor(bottom)),mid=(y0+y1)/2;
 const scores=new Float32Array(w),slopes=new Float32Array(w),samples=Math.min(96,Math.max(40,Math.round((y1-y0)/2)));
 for(let x=1;x<w-1;x++)for(let si=-16;si<=16;si++){
  const slope=si*.01;let hits=0;
  for(let i=0;i<samples;i++){const y=Math.round(y0+(y1-y0)*(i+.5)/samples),xx=Math.round(x+slope*(y-mid));if(xx>0&&xx<w-1&&(binary[y*w+xx-1]||binary[y*w+xx]||binary[y*w+xx+1]))hits++}
  const score=hits/samples;if(score>scores[x]){scores[x]=score;slopes[x]=slope}
 }
 // A slightly bent/thick printed stroke can create two projection maxima.
 // Keep one rule per narrow corridor before matching the column signature.
 const raw=peaks(scores,.68),merged=[];
 for(const point of raw){const previous=merged.at(-1);if(previous&&point.p-previous.p<Math.max(3,(y1-y0)*.012)){if(point.score>previous.score)merged[merged.length-1]=point}else merged.push(point)}
 return merged.map(p=>{
  const rough={...p,slope:slopes[Math.round(p.p)],mid},points=[],radius=Math.max(5,Math.ceil((y1-y0)*.018)),half=Math.max(8,Math.round((y1-y0)/30));
  // Refine using actual ink at many heights. The coarse slope sweep above is
  // only discovery; actual ink refinement protects first/last digit edges.
  for(let band=0;band<11;band++){
   const cy=y0+(y1-y0)*(band+.5)/11,expected=rough.p+rough.slope*(cy-mid),x0=Math.max(1,Math.floor(expected-radius)),x1=Math.min(w-2,Math.ceil(expected+radius)),local=new Float32Array(x1-x0+1);
   for(let x=x0;x<=x1;x++){let hits=0,n=0;for(let y=Math.max(1,Math.round(cy-half));y<=Math.min(h-2,Math.round(cy+half));y++){hits+=binary[y*w+x]?1:0;n++}local[x-x0]=hits/n}
   const choices=peaks(local,.45).map(q=>({...q,p:q.p+x0})).filter(q=>q.score>=.55);
   if(!choices.length)continue;
   const point=choices.reduce((a,b)=>b.score-Math.abs(b.p-expected)*.008>a.score-Math.abs(a.p-expected)*.008?b:a);points.push([cy,point.p]);
  }
  if(points.length<7)return rough;
  const line=fit(points),errors=points.map(([y,x])=>Math.abs(x-line.a-line.b*y)),residual=median(errors),good=points.filter((point,i)=>errors[i]<=Math.max(2,residual*2.5));
  if(good.length<7)return rough;
  const refined=fit(good);return {...rough,p:refined.a+refined.b*mid,slope:refined.b};
 });
}
const columnSignature=[3.3,1,1,1,1,.77,1.56,1.6];
function matchColumns(rules,w){
 const matches=[];
 for(let firstNarrow=1;firstNarrow+7<rules.length;firstNarrow++)for(let left=0;left<firstNarrow;left++){
  // Extra strokes inside the wide NAME column may look vertical. The eight
  // measured boundaries from the blank/category column onward stay adjacent.
  const cols=[rules[left],...rules.slice(firstNarrow,firstNarrow+8)],gaps=cols.slice(1).map((p,j)=>p.p-cols[j].p),unit=median(gaps.slice(1,5));
  if(unit<9||cols.at(-1).p-cols[0].p<w*.12)continue;
  const errors=gaps.map((gap,j)=>Math.abs(gap/unit-columnSignature[j])/columnSignature[j]);
  if(errors.some((e,j)=>e>(j===0?.3:.25)))continue;
  // The four adjoining narrow columns include a blank/category column then
  // Previous, Present and Difference. MF is narrower; the unit columns wider.
  matches.push({cols,unit,error:errors.reduce((s,e)=>s+e,0)/errors.length});
 }
 return matches;
}
function measuredNameEdge(binary,w,h,rowLines,rules){
 // Some forms have no vertical border at the left of feeder names. Measure
 // the ends of the printed horizontal rules instead; do not invent a border
 // from the column ratio or use the book fold as the edge of the form.
 const added=[];
 for(let i=0;i+7<rules.length;i++){
  const narrow=rules.slice(i,i+8),unit=median(narrow.slice(1,5).map((p,j)=>p.p-narrow[j].p));
  if(unit<9)continue;
  const ends=[];
  for(const line of rowLines){
   let last=null,gap=0;
   for(let x=Math.floor(narrow[0].p-unit*.5);x>=narrow[0].p-unit*4.4;x--){
    let ink=0,n=0;for(let dx=-3;dx<=3;dx++){const xx=x+dx,y=Math.round(line.a+line.b*xx);if(xx<1||xx>=w-1||y<1||y>=h-1)continue;ink+=binary[y*w+xx]||binary[(y-1)*w+xx]||binary[(y+1)*w+xx]?1:0;n++}
    if(n&&ink/n>.58){last=x;gap=0}else if(++gap>8)break;
   }
   if(last!==null){const ratio=(narrow[0].p-last)/unit;if(ratio>2.5&&ratio<4.2)ends.push([line.a+line.b*last,last])}
  }
  // Incoming/outgoing rows share a feeder-name cell, so only their outer
  // rules reach this edge. Require six consistent ends spanning the body.
  let supported=[];
  for(let a=0;a<ends.length;a++)for(let b=a+1;b<ends.length;b++){
   if(ends[b][0]-ends[a][0]<unit*2)continue;const line=fit([ends[a],ends[b]]);
   if(Math.abs(line.b)>.16)continue;
   const good=ends.filter(([y,x])=>Math.abs(x-line.a-line.b*y)<3);
   if(good.length>supported.length)supported=good;
  }
  if(supported.length<6||supported.at(-1)[0]-supported[0][0]<unit*3.5)continue;
  const border=fit(supported),mid=median(supported.map(p=>p[0])),p=border.a+border.b*mid;
  if(!rules.some(r=>Math.abs(r.p-p)<unit*.25))added.push({p,slope:border.b,mid,measuredHorizontalEnds:supported.length});
 }
 return [...rules,...added].sort((a,b)=>a.p-b.p);
}
function intersect(horizontal,vertical){
 const x=(vertical.p+vertical.slope*(horizontal.a-vertical.mid))/(1-vertical.slope*horizontal.b);
 return {x,y:horizontal.a+horizontal.b*x};
}
function supportOnRule(binary,w,h,line,x0,x1){
 let hits=0,total=0;for(let x=Math.ceil(x0);x<=Math.floor(x1);x++){const y=Math.round(line.a+line.b*x);if(y>0&&y<h-1){hits+=binary[y*w+x]||binary[(y-1)*w+x]||binary[(y+1)*w+x]?1:0;total++}}return total?hits/total:0;
}
function validHeaderBox(box){
 return box&&['x','y','w','h'].every(k=>Number.isFinite(box[k]))&&box.x>=0&&box.y>=0&&box.w>0&&box.h>0&&box.x+box.w<=1&&box.y+box.h<=1;
}
// On a close photo the page bows locally. A row fitted across the surrounding
// columns can miss the ink inside Previous/Present by several pixels.
function refinePairRows(binary,w,h,rows,left,right,step){
 const radius=Math.min(12,Math.max(2,Math.round(step*.20)));
 return rows.map(line=>{
  const pts=[];
  for(let band=0;band<8;band++){
   const x0=left+(right-left)*(band+.1)/8,x1=left+(right-left)*(band+.9)/8;
   let best=0,offset=0;
   for(let dy=-radius;dy<=radius;dy++){
    const score=supportOnRule(binary,w,h,{a:line.a+dy,b:line.b},x0,x1)-Math.abs(dy)*.008;
    if(score>best){best=score;offset=dy}
   }
   const x=(x0+x1)/2;
   if(best>.62)pts.push([x,line.a+line.b*x+offset]);
  }
  if(pts.length<6)return line;
  const refined=fit(pts);
  return supportOnRule(binary,w,h,refined,left,right)>supportOnRule(binary,w,h,line,left,right)?refined:line;
 });
}

// The printed heading spanning both reading columns ends at their two outside
// borders. Its lower rule crosses the pair, but stops before Difference.
function mergedReadingHeader(binary,w,h,first,left,right,step){
 const width=right-left;
 for(let offset=step*1.1;offset<=step*2.6;offset+=.5){
  const line={a:first.a-offset,b:first.b};
  if(supportOnRule(binary,w,h,line,left+width*.04,right-width*.04)<.85)continue;
  const probes=[[left-width*.10,left-width*.035],[right+width*.035,right+width*.10]].filter(([lo,hi])=>lo>=1&&hi<w-1);
  if(probes.length&&probes.every(([lo,hi])=>supportOnRule(binary,w,h,line,lo,hi)<.32))return true;
 }
 return false;
}
function headerMatchesPair(hint,cols,first,step,w,h){
 // Printed words locate only their own cells. They never supply a line or a
 // reading: the entire measured 25-row form must still pass independently.
 const inside=(box,left,right,maxGap=3.5)=>{
  const x=(box.x+box.w/2)*w,y=(box.y+box.h/2)*h,lo=left.p+left.slope*(y-left.mid),hi=right.p+right.slope*(y-right.mid),gap=first.a+first.b*x-y;
  const overlap=Math.max(0,Math.min((box.x+box.w)*w,hi)-Math.max(box.x*w,lo));
  return x>lo+(hi-lo)*.07&&x<hi-(hi-lo)*.07&&box.w*w<(hi-lo)*1.3&&overlap/(box.w*w)>.7&&gap>box.h*h*.2&&gap<step*maxGap;
 };
 if(!inside(hint.previous,cols[0],cols[1])||!inside(hint.present,cols[1],cols[2]))return false;
 const previousY=(hint.previous.y+hint.previous.h/2)*h,presentY=(hint.present.y+hint.present.h/2)*h;
 if(Math.abs(previousY-presentY)>step*1.1)return false;
 if(!hint.difference)return true;
 // The Difference border may be outside a cropped photo. Its printed word
 // must still lie beyond Present, on the same header row, never in the pair.
 if(cols[3])return inside(hint.difference,cols[2],cols[3],4.8);
 const box=hint.difference,x=(box.x+box.w/2)*w,y=(box.y+box.h/2)*h,right=cols[2].p+cols[2].slope*(y-cols[2].mid),gap=first.a+first.b*x-y;
 return box.x*w>=right&&Math.abs(y-presentY)<step*1.1&&gap>box.h*h*.2&&gap<step*4.8;
}
const headerMatches=(hint,cols,first,step,w,h)=>headerMatchesPair(hint,cols.slice(2,6),first,step,w,h);

export function detectDailyReadingTable(binary,w,h,{physicalRows=25,headerHints=[],allowCroppedPair=false}={}){
 const fail=(reason,extra={})=>({ok:false,reason,method:'daily-printed-column-signature',...extra});
 if(!binary||binary.length!==w*h||w<100||h<100)return fail('फोटो की टेबल की लाइनें नहीं मिलीं।');
 if(physicalRows!==25)return fail('इस रजिस्टर की पंक्तियाँ स्टेशन के 25 खाने वाले फॉर्म से अलग हैं। दोनों कॉलम खुद चुनें।');
 const suppliedHints=Array.isArray(headerHints)?headerHints:[],hints=suppliedHints.filter(p=>validHeaderBox(p?.previous)&&validHeaderBox(p?.present)&&(!p.difference||validHeaderBox(p.difference)));
 if(suppliedHints.length&&!hints.length)return fail('पिछली और वर्तमान के शीर्षक स्पष्ट नहीं मिले। दोनों कॉलम खुद चुनें।',{headerConflict:true});
 const groups=[],bandCount=48,bandWidth=Math.max(18,Math.round(w/64));
 for(let band=0;band<bandCount;band++){
  const centre=Math.round(w*(band+.5)/bandCount),x0=Math.max(0,centre-bandWidth/2|0),x1=Math.min(w,x0+bandWidth),scores=new Float32Array(h);
  for(let y=1;y<h-1;y++){let ink=0;for(let x=x0;x<x1;x++)ink+=binary[y*w+x]||binary[(y-1)*w+x]||binary[(y+1)*w+x]?1:0;scores[y]=ink/(x1-x0)}
  const chains=[];for(const threshold of [.86,.74,.62])chains.push(...rowChains(peaks(scores,threshold),h,physicalRows));
  for(const c of chains){
   let group=groups.find(g=>Math.abs(g.start-c.start)<c.step*.8&&Math.abs(g.end-c.end)<c.step*.8);
   if(!group){group={start:c.start,end:c.end,members:[]};groups.push(group)}
   const old=group.members.find(m=>m.band===band);if(old&&old.value>=c.value)continue;
   if(old)group.members.splice(group.members.indexOf(old),1);group.members.push({...c,x:centre,band});
  }
 }
 const candidates=[];
 for(const group of groups){
  const members=group.members;if(members.length<3)continue;
  const rowLines=Array.from({length:physicalRows+1},(_,r)=>fit(members.map(m=>[m.x,m.chain[r].p]))),top=rowLines[0],bottom=rowLines.at(-1),step=median(members.map(m=>m.step));
  // First locate the complete form signature across its body, then measure
  // precisely the three boundaries around Previous and Present.
  const midx=median(members.map(m=>m.x)),rules=measuredNameEdge(binary,w,h,rowLines,verticalRules(binary,w,h,top.a+top.b*midx+step*.35,bottom.a+bottom.b*midx-step*.35));
  const fullMatches=matchColumns(rules,w);
  for(const match of fullMatches){
   const [left,divider,right]=match.cols.slice(2,5),bodyMembers=members.filter(m=>m.x>match.cols[0].p&&m.x<match.cols.at(-1).p);
   if(bodyMembers.length<3)continue;
   const localRows=Array.from({length:physicalRows+1},(_,r)=>fit(bodyMembers.map(m=>[m.x,m.chain[r].p])));
   const first=localRows[0],last=localRows.at(-1),quad=[intersect(first,left),intersect(first,right),intersect(last,right),intersect(last,left)];
   if(quad.some(p=>p.x<1||p.x>w-2||p.y<1||p.y>h-2))continue;
   const rowSupport=localRows.map(line=>supportOnRule(binary,w,h,line,left.p,right.p));
   if(rowSupport.filter(s=>s>=.55).length<physicalRows||rowSupport[0]<.6||rowSupport.at(-1)<.6)continue;
   // The form has a two-tier header ABOVE the body. Without its top border
   // evidence the lower 25 rows of another table must remain manual.
   const headerScores=[];
   for(let offset=step*1.45;offset<=step*5.3;offset+=.5)headerScores.push(supportOnRule(binary,w,h,{a:first.a-offset,b:first.b},left.p,right.p));
   if(Math.max(...headerScores)<.67)continue;
   const centre=(left.p+right.p)/2,ys=localRows.map(l=>l.a+l.b*centre),span=ys.at(-1)-ys[0],rowFractions=ys.map(y=>(y-ys[0])/span),middle=(divider.p-left.p)/(right.p-left.p);
   if(middle<.38||middle>.62||rowFractions.some((v,i)=>i&&v<=rowFractions[i-1]))continue;
   const headerAnchored=hints.some(hint=>headerMatches(hint,match.cols,first,step,w,h));
   // A readable but contradictory heading must not be overridden by the
   // station's familiar geometry. Ask for manual selection in that case.
   if(hints.length&&!headerAnchored)continue;
   candidates.push({ok:true,quad,rowFractions,columnFractions:[0,middle,1],rowRules:physicalRows+1,columnRules:9,bands:bodyMembers.length,method:'daily-printed-column-signature',headerAnchored,confidence:clamp(1-match.error,0,1),minimumRuleSupport:Math.min(...rowSupport),tableQuad:[intersect(first,match.cols[0]),intersect(first,match.cols.at(-1)),intersect(last,match.cols.at(-1)),intersect(last,match.cols[0])]});
  }
  // Printed headings can identify a cropped form even when the MF/unit
  // columns to the right are missing. All three reading borders and all 26
  // horizontal rules must still be measured; words never invent geometry.
  if(!hints.length&&!allowCroppedPair)continue;
  for(let i=0;i+2<rules.length;i++){
   const [left,divider,right]=rules.slice(i,i+3),width=right.p-left.p,middle=(divider.p-left.p)/width;
   if(width<18||middle<.38||middle>.62)continue;
   // If this pair lies inside a complete known form, that signature already
   // fixes its identity. A mislabeled Present/Difference pair must not become
   // Previous/Present through the cropped-form fallback.
   if(fullMatches.some(match=>left.p<match.cols.at(-1).p&&right.p>match.cols[0].p))continue;
   // Handwriting may hide a short horizontal stroke inside a reading cell.
   // Nearby blank cells can locate the same measured row family; the test
   // below then requires actual ink support across this selected pair for
   // every row, so neighboring rows cannot supply invented boundaries.
   const bodyMembers=members.filter(m=>m.x>left.p-width&&m.x<right.p+width);
   if(bodyMembers.length<3)continue;
   const roughRows=Array.from({length:physicalRows+1},(_,r)=>fit(bodyMembers.map(m=>[m.x,m.chain[r].p])));
   const localRows=refinePairRows(binary,w,h,roughRows,left.p,right.p,step),first=localRows[0],last=localRows.at(-1);
   const headerAnchored=hints.some(hint=>headerMatchesPair(hint,rules.slice(i,i+4),first,step,w,h));
   const printedPair=!hints.length&&allowCroppedPair&&mergedReadingHeader(binary,w,h,first,left.p,right.p,step);
   const tightPair=!hints.length&&allowCroppedPair&&rules.length===3&&width>w*.66&&last.a-first.a>h*.6;
   if(!headerAnchored&&!printedPair&&!tightPair)continue;
   const quad=[intersect(first,left),intersect(first,right),intersect(last,right),intersect(last,left)];
   if(quad.some(p=>p.x<1||p.x>w-2||p.y<1||p.y>h-2))continue;
   const rowSupport=localRows.map(line=>supportOnRule(binary,w,h,line,left.p,right.p));
   // Cropped identity relies on the headings, so keep every physical row
   // supported instead of accepting a gap which could mix two meter rows.
   if(rowSupport.some(s=>s<.55)||rowSupport[0]<.6||rowSupport.at(-1)<.6)continue;
   const centre=(left.p+right.p)/2,ys=localRows.map(l=>l.a+l.b*centre),span=ys.at(-1)-ys[0],rowFractions=ys.map(y=>(y-ys[0])/span);
   if(rowFractions.some((v,index)=>index&&v<=rowFractions[index-1]))continue;
   candidates.push({ok:true,quad,rowFractions,columnFractions:[0,middle,1],rowRules:physicalRows+1,columnRules:3,bands:bodyMembers.length,method:headerAnchored?'daily-printed-heading-pair':printedPair?'daily-merged-heading':'daily-cropped-pair',headerAnchored,needsPairCheck:!headerAnchored&&!printedPair,confidence:clamp(.85+.1*Math.min(...rowSupport),0,1),minimumRuleSupport:Math.min(...rowSupport),tableQuad:quad});
  }
 }
 const unique=[];for(const c of candidates){const old=unique.find(p=>Math.abs(p.quad[0].x-c.quad[0].x)<4&&Math.abs(p.quad[0].y-c.quad[0].y)<4);if(!old)unique.push(c);else if(c.confidence>old.confidence)Object.assign(old,c)}
 if(unique.length!==1)return fail(unique.length?'एक से अधिक रीडिंग टेबल मिलीं। पिछली और वर्तमान के दोनों कॉलम मिलाएँ।':'पूरी 25 पंक्तियाँ और पिछली/वर्तमान का कॉलम क्रम स्पष्ट नहीं मिला। दोनों कॉलम खुद चुनें।',{rowFamilies:groups.filter(g=>g.members.length>=3).length,candidates:unique.length,...(hints.length?{headerConflict:true}:{})});
 return unique[0];
}

// Tilt-tolerant entry point: header hints are moved into the upright frame,
// so they still only confirm the printed geometry measured there.
export function detectDailyReadingTableTilted(binary,w,h,{gray,threshold,wide=false,perspective=true,convergence,...options}={}){
 // Header hints are boxes in the photo as taken; move them into whichever
 // corrected frame (perspective, then rotation) the detector is looking at.
 const moveHints=(hints,move)=>hints.map(hint=>Object.fromEntries(Object.entries(hint).map(([k,v])=>[k,v&&typeof v==='object'&&'x' in v?move(v):v])));
 const run=(b,bw,bh,g,pframe)=>{
  const hints=Array.isArray(options.headerHints)?(pframe?moveHints(options.headerHints,box=>boxToUpright(box,pframe)):options.headerHints):null;
  const detect=(db,dw,dh,frame)=>detectDailyReadingTable(db,dw,dh,hints?{...options,headerHints:frame?moveHints(hints,box=>boxToUpright(box,frame)):hints}:options);
  return detectWithDeskew(detect,b,bw,bh,{gray:g,threshold,extendedMaxDeg:wide?45:0});
 };
 return perspective===false?run(binary,w,h,gray,null):detectWithPerspective(run,binary,w,h,{gray,threshold,convergence});
}
