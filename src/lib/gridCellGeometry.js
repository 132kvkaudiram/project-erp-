// Spare rows share a logical reading with the preceding meter. Compare that
// combined height to the median physical pitch of this photograph.
export function shortDailySpareRows(ys,alignment){
 const pitch=alignment?.medianPhysicalHeight,boundaries=alignment?.rowBoundaries;
 if(!(pitch>0)||!Array.isArray(boundaries))return [];
 const rows=[];
 for(let i=0;i<ys.length-1;i++){
  if(boundaries[i+1]-boundaries[i]===2&&ys[i+1]-ys[i]<=1.6*pitch)rows.push(i);
 }
 return rows;
}

// Trace local printed rules near the confirmed guide. A slightly tilted sheet
// has different x/y rule positions in each row; a global rectangle clips ink.
function peakRule(bin,w,h,axis,ideal,lo,hi,radius){
 let best=Math.round(ideal),bestScore=-1;
 for(let p=Math.max(0,Math.round(ideal-radius));p<=Math.min((axis==='x'?w:h)-1,Math.round(ideal+radius));p++){
  let ink=0,total=0;
  for(let q=Math.max(0,Math.ceil(lo));q<Math.min(axis==='x'?h:w,hi);q++){
   ink+=bin[axis==='x'?q*w+p:p*w+q]||0;total++;
  }
  const score=total?ink/total:0;
  // A printed rule covers almost the full cell height/width. Prefer the
  // nearest equally strong line, never a merely plausible digit stroke.
  if(score>=.8&&(score>bestScore+.02||Math.abs(score-bestScore)<=.02&&Math.abs(p-ideal)<Math.abs(best-ideal))){best=p;bestScore=score;}
 }
 return bestScore<0?ideal:best;
}

// A traced guide describes the centre of a printed rule. Include that rule's
// complete ink band, and recover a small outward displacement when a confirmed
// guide lies inside its box. The search must find a long printed rule, not the
// edge of a digit: support is required both inside this cell and across nearby
// cells. Never grow a crop just because handwriting touches its current edge.
function outlineEdge(cal,axis,index,ideal,lo,hi,direction){
 const mesh=cal.alignment?.mesh,physicalIndex=axis==='ys'?(cal.dailyAlignment?.rowBoundaries?.[index]??index):index;
 const rules=mesh?.[axis],rule=(axis==='xs'?mesh?.columns:mesh?.rows)?.[physicalIndex];
 if(!rules||physicalIndex<=0||physicalIndex>=rules.length-1||rule?.weak)return ideal;
 const uncertain=mesh.uncertainSegments||cal.alignment?.uncertainSegments||[];
 if(uncertain.some(s=>s.axis===axis&&s.index===physicalIndex&&s.from<hi&&s.to>lo))return ideal;
 if((mesh.weakLines||cal.alignment?.weakLines||[]).some(s=>s.axis===axis&&s.index===physicalIndex))return ideal;
 const spacing=Math.min(rules[physicalIndex]-rules[physicalIndex-1],rules[physicalIndex+1]-rules[physicalIndex]);
 // Even a grouped Daily row uses its PHYSICAL neighbours here. A spare row or
 // peak half-hour therefore cannot turn into permission to cross another cell.
 const radius=Math.min(16,spacing*.22),limit=axis==='xs'?cal.w:cal.h,extent=axis==='xs'?cal.h:cal.w;
 if(radius<1||!Number.isFinite(radius))return ideal;
 const start=Math.max(0,Math.floor(ideal-(direction<0?radius:1))),end=Math.min(limit-1,Math.ceil(ideal+(direction>0?radius:1)));
 const a=Math.max(0,Math.ceil(lo)),b=Math.min(extent,Math.floor(hi));if(b-a<8)return ideal;
 const span=b-a,extendedA=Math.max(0,Math.floor(a-span)),extendedB=Math.min(extent,Math.ceil(b+span));
 const score=(p,from,to)=>{let ink=0;for(let q=from;q<to;q++)ink+=cal.binary[axis==='xs'?q*cal.w+p:p*cal.w+q]||0;return ink/Math.max(1,to-from);};
 const supported=p=>p>=0&&p<limit&&score(p,a,b)>=.78&&score(p,extendedA,extendedB)>=.72;
 const bands=[];let first=-1;
 for(let p=start;p<=end+1;p++){
  if(p<=end&&supported(p)){if(first<0)first=p;}
  else if(first>=0){
   const last=p-1,width=last-first+1;
   // Very wide ink and a band continuing out of our safe corridor are not a
   // verified border. This also prevents dense/crossed-out numbers being rules.
   if(width<=Math.min(6,spacing*.2)&&!(first===start&&supported(first-1))&&!(last===end&&supported(last+1)))bands.push({first,last});
   first=-1;
  }
 }
 const candidates=bands.map(band=>direction<0?band.first:band.last+1).filter(p=>direction<0?p<ideal:p>ideal);
 if(!candidates.length)return ideal;
 const edge=direction<0?Math.max(...candidates):Math.min(...candidates);
 return Math.abs(edge-ideal)<=radius?edge:ideal;
}

function includePrintedOutline(cal,col,row,rect){
 // Legacy/manual-only crops have no trusted line identity. Keep their exact
 // operator boundary; a missing/weak line still needs visible manual review.
 if(!cal.alignment?.mesh||!(cal.binary instanceof Uint8Array)||cal.binary.length!==cal.w*cal.h)return rect;
 const {x0,x1,y0,y1}=rect;
 return {
  x0:outlineEdge(cal,'xs',col,x0,y0,y1,-1),
  x1:outlineEdge(cal,'xs',col+1,x1,y0,y1,1),
  y0:outlineEdge(cal,'ys',row,y0,x0,x1,-1),
  y1:outlineEdge(cal,'ys',row+1,y1,x0,x1,1),
 };
}
export function localGridCellRect(cal,col,row){
 let x0=cal.xs[col],x1=cal.xs[col+1],y0=cal.ys[row],y1=cal.ys[row+1];
 // Confirmed guides never shrink or move to a digit stroke. A supported rule
 // can only add its enclosing edge band, shared with the visible cell outline.
 if(cal.manualGrid)return includePrintedOutline(cal,col,row,{x0,x1,y0,y1});
 const bin=cal.binary;if(!bin)return {x0,x1,y0,y1};
 const w=cal.w,h=cal.h,cw=x1-x0,rh=y1-y0;
 const xr=Math.min(cw*.4,16),yr=Math.min(rh*.4,16);
 const lx=col?peakRule(bin,w,h,'x',x0,y0+rh*.18,y1-rh*.18,xr):x0;
 const rx=col<cal.xs.length-2?peakRule(bin,w,h,'x',x1,y0+rh*.18,y1-rh*.18,xr):x1;
 if(rx-lx>=cw*.5){x0=lx;x1=rx}
 const ty=row?peakRule(bin,w,h,'y',y0,x0+cw*.16,x1-cw*.16,yr):peakRule(bin,w,h,'y',y0,x0+cw*.16,x1-cw*.16,yr);
 const by=peakRule(bin,w,h,'y',y1,x0+cw*.16,x1-cw*.16,yr);
 if(by-ty>=rh*.5){y0=ty;y1=by}
 return {x0,x1,y0,y1};
}
