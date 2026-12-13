import {meshCellPoint} from './erpGridMesh.js';
import {quadProjection,projectGridPoint,validGridBoundaries} from './erpGridAlignment.js';
import {localGridCellRect,shortDailySpareRows} from './gridCellGeometry.js';
import {erpOuterBoundarySupported} from './erpOuterRuleEvidence.js';

// Review geometry never reads, repairs, or invents a number. Coordinates here
// are the rectified picture's coordinates, also used by the editable overlay.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const ordered=lines=>Array.isArray(lines)&&lines.length>=2&&lines.every((n,i)=>Number.isFinite(n)&&(!i||n>lines[i-1]));
function reviewResult(warnings,errors){
 const boundaryCount=new Set(warnings.map(issue=>`${issue.axis}:${issue.index}`)).size;
 // This is a review state derived from observed rule evidence, not an OCR
 // accuracy percentage. Weak lines remain weak after an operator accepts them.
 return {warnings,errors,issues:[...errors,...warnings],canConfirm:errors.length===0,
  requiresManualReview:warnings.length>0,
  evidence:{state:errors.length?'invalid':warnings.length?'review':'supported',boundaryCount}};
}
function interval(lines,value){
 if(!ordered(lines)||!Number.isFinite(value)||value<lines[0]||value>lines.at(-1))return -1;
 if(value===lines.at(-1))return lines.length-2;
 let low=0,high=lines.length-1;
 while(high-low>1){const middle=(low+high)>>1;if(lines[middle]<=value)low=middle;else high=middle;}
 return low;
}

/** Internal boundaries belong to the cell on their right/bottom; the final
 * outside boundary belongs to the last cell. Outside/non-finite points fail. */
export function findGridCell(xs,ys,x,y){
 const col=interval(xs,x),row=interval(ys,y);
 return col<0||row<0?null:{col,row,u:(x-xs[col])/(xs[col+1]-xs[col]),v:(y-ys[row])/(ys[row+1]-ys[row])};
}

/** Target checks to the requested OCR rows, without comparing unequal printed
 * columns against a global average width. Faint outer print is a warning. */
export function assessGridReview(cal,{rowIndices,selectedHours,enforceAuditRules=false,feederBlockShift=false}={}){
 const warnings=[],errors=[],seenWarnings=new Set(),seenErrors=new Set(),xs=cal?.xs,ys=cal?.ys,w=cal?.w,h=cal?.h;
 const push=(list,issue)=>{
  const seen=list===errors?seenErrors:seenWarnings;
  if(!seen.has(issue.id)){seen.add(issue.id);list.push(issue);}
 };
 // Calibration can leave sub-pixel residue at the outer edge. Treat an edge
 // within half a pixel as the same boundary while still rejecting real gaps.
 if(!validGridBoundaries(xs,xs?.length-1,w)||!validGridBoundaries(ys,ys?.length-1,h)){
  errors.push({id:'invalid-grid',axis:'xs',index:0,x:0,y:0,reason:'ग्रिड की सीमाएँ सही क्रम या फोटो के आकार में नहीं हैं।',kind:'invalid-grid'});
  return reviewResult(warnings,errors);
 }
 // selectedHours is a numeric-row-index alias; UI should resolve SHEET_ROWS
 // labels itself so this pure module does not load OCR/provider dependencies.
 const mesh=cal.alignment?.mesh,rowBoundaries=cal.dailyAlignment?.rowBoundaries;
 // Daily Energy traces every printed row first, then groups spare rows with
 // their meter. Review must address the SAME logical boundaries the UI edits;
 // an internal spare rule cannot be mistaken for the next meter's boundary.
 let physicalToLogical=null,logicalReferenceYs=null;
 if(rowBoundaries&&mesh?.ys){
  const valid=Array.isArray(rowBoundaries)&&rowBoundaries.length===ys.length&&rowBoundaries[0]===0&&rowBoundaries.at(-1)===mesh.ys.length-1&&rowBoundaries.every((index,i)=>Number.isInteger(index)&&index>=0&&index<mesh.ys.length&&(!i||index>rowBoundaries[i-1]));
  if(!valid){
   errors.push({id:'invalid-daily-row-map',axis:'ys',index:0,x:w/2,y:0,reason:'मीटर की पंक्तियाँ और छपे खानों का क्रम मेल नहीं खाता। फोटो का ग्रिड फिर मिलाएँ।',kind:'invalid-grid'});
   return reviewResult(warnings,errors);
  }
  physicalToLogical=new Map(rowBoundaries.map((physical,logical)=>[physical,logical]));
  logicalReferenceYs=rowBoundaries.map(index=>mesh.ys[index]);
 }
 const logicalIndex=(axis,index)=>axis==='ys'&&physicalToLogical?(physicalToLogical.get(index)??-1):index;
 const requested=rowIndices??selectedHours,rows=Array.isArray(requested)?[...new Set(requested.filter(i=>Number.isInteger(i)&&i>=0&&i<ys.length-1))].sort((a,b)=>a-b):[];
 const selected=rows.length?rows:ys.slice(1).map((_,i)=>i),selectedSet=new Set(selected);
 const relevantBoundary=index=>selectedSet.has(index)||selectedSet.has(index-1);
 const focusRow=selected[Math.floor(selected.length/2)],focusY=(ys[focusRow]+ys[focusRow+1])/2;
 if(cal.alignment?.outerDetection?.edgeClipped)push(warnings,{id:'photo-edge',axis:'xs',index:xs.length-1,x:w,y:focusY,kind:'clipped-photo-edge',reason:'टेबल फोटो के किनारे तक है; आखिरी कॉलम के पूरे अंक और बॉर्डर जाँचें।'});
 const reference=axis=>(axis==='ys'&&logicalReferenceYs)||mesh?.[axis]||cal.alignment?.[axis==='xs'?'referenceXs':'referenceYs']||cal[axis==='xs'?'referenceXs':'referenceYs'];
 for(const axis of ['xs','ys']){
  const lines=cal[axis],prior=reference(axis),hasPrior=ordered(prior)&&prior.length===lines.length;
  for(let cell=0;cell<lines.length-1;cell++){
   // Malformed geometry is always checked, including rows outside this scan.
   const gap=lines[cell+1]-lines[cell],expected=hasPrior?prior[cell+1]-prior[cell]:null,ratio=expected?gap/expected:null;
   const narrow=gap<3||(ratio!==null&&ratio<.22),wide=ratio!==null&&ratio>3.5;
   let index;
   if(cell===0)index=1;
   else if(cell===lines.length-2)index=cell;
   else if(!hasPrior)index=cell+1;
   else index=Math.abs(lines[cell]-prior[cell])>Math.abs(lines[cell+1]-prior[cell+1])?cell:cell+1;
   const location=axis==='xs'?{x:lines[index],y:focusY}:{x:w/2,y:lines[index]};
   if(narrow||wide)push(errors,{id:`gap:${axis}:${cell}`,axis,index,...location,kind:narrow?'narrow-cell':'wide-cell',cell,gap,ratio,reason:narrow?'खाना बहुत सँकरा हो गया है; उसके अंक कट सकते हैं। दोनों सीमाएँ मिलाएँ।':'खाने की चौड़ाई/ऊँचाई मूल ग्रिड से बहुत बदल गई है। दोनों सीमाएँ मिलाएँ।'});
   else if(ratio!==null&&(ratio<.5||ratio>1.8)&&(axis==='xs'||selectedSet.has(cell)))push(warnings,{id:`spacing:${axis}:${cell}`,axis,index,...location,kind:'changed-spacing',cell,gap,ratio,reason:'इस खाने का आकार काफी बदला है; पड़ोसी खाने का अंक इसमें न आए, जाँचें।'});
  }
 }
 const weakLines=mesh?.weakLines||cal.alignment?.weakLines||[];
 // New severity thresholds remain advisory during field acceptance. The same
 // scan can be replayed with enforcement to count false blocks.
 const severityList=enforceAuditRules?errors:warnings;
 for(const row of shortDailySpareRows(ys,cal.dailyAlignment)){
  if(selectedSet.has(row))push(severityList,{id:`daily-spare-row:${row}`,kind:'DAILY_SPARE_ROW_MISMATCH',axis:'ys',index:row+1,x:w/2,y:ys[row+1],reason:'मीटर और उसके खाली खाने की कुल ऊँचाई कम है। दोनों खानों की सीमाएँ मिलाएँ।'});
 }
 const crossesScan=({from,to})=>Number.isFinite(from)&&Number.isFinite(to)&&selected.some(row=>Math.min(to,ys[row+1])>Math.max(from,ys[row]));
 const unsupportedOuter=[0,xs.length-1].find(i=>!erpOuterBoundarySupported(cal.alignment,i)&&(
  weakLines.some(l=>l.axis==='xs'&&l.index===i)||
  mesh?.columns?.[i]?.unsupportedRanges?.some(crossesScan)||
  mesh?.uncertainSegments?.some(s=>s.axis==='xs'&&s.index===i&&crossesScan(s))));
 const shiftSuspected=mesh?.weakColumnRegistration&&unsupportedOuter!==undefined;
 if(mesh?.templateColumns){
  push(warnings,{id:'column-template',kind:'column-template',axis:'xs',index:0,x:0,y:focusY,reason:'कुछ कॉलम छपे नमूने से मिले हैं। ट्रांसफॉर्मर और फीडर के कॉलम फोटो से मिलाएँ।'});
 }
 if(shiftSuspected){
  push(severityList,{id:'column-shift-suspected',kind:'column-shift-suspected',axis:'xs',index:unsupportedOuter,x:xs[unsupportedOuter],y:focusY,reason:'नमूने का मिलान कमजोर है और बाहरी कॉलम की लाइन अस्पष्ट है। टेबल के चार कोने फिर मिलाएँ।'});
 }
 if(mesh?.columnPatternOffset){
  const issue={id:'column-pattern-shift',kind:'column-pattern-shift',axis:'xs',index:0,x:0,y:focusY,offset:mesh.columnPatternOffset,reason:'छपे कॉलम की चौड़ाइयाँ पड़ोसी कॉलम से अधिक मेल खाती हैं। ट्रांसफॉर्मर वाले कॉलम जाँचें।'};
  push(warnings,issue);
  if(enforceAuditRules&&(shiftSuspected||feederBlockShift))push(errors,issue);
 }
 for(const weak of weakLines){
  const {axis}=weak,index=logicalIndex(axis,weak.index),lines=cal[axis];
  if(!['xs','ys'].includes(axis)||!Number.isInteger(index)||index<0||index>=lines.length||axis==='ys'&&!relevantBoundary(index))continue;
  if(axis==='xs'&&erpOuterBoundarySupported(cal.alignment,index))continue;
  const outer=index===0||index===lines.length-1;
  const prior=reference(axis);
  const adjacentMismatch=prior?.length===lines.length&&[index-1,index].some(cell=>{
   if(cell<0||cell>=lines.length-1||axis==='ys'&&!selectedSet.has(cell))return false;
   const expected=prior[cell+1]-prior[cell];
   if(!(expected>0))return false;
   const ratio=(lines[cell+1]-lines[cell])/expected;
   return ratio<.5||ratio>1.8;
  });
  // Vertical interruptions have a length in row coordinates. A horizontal
  // gap is measured along x, so comparing it to a row height would be spurious.
  const segments=axis==='xs'?[
   ...(mesh?.columns?.[weak.index]?.unsupportedRanges||[]),
   ...(mesh?.uncertainSegments||[]).filter(s=>s.axis==='xs'&&s.index===weak.index),
  ]:[];
  const interrupted=segments.some(s=>selected.some(row=>Math.min(s.to,ys[row+1])-Math.max(s.from,ys[row])>.4*(ys[row+1]-ys[row])));
  const severe=!outer&&(Number.isFinite(weak.confidence)&&weak.confidence<.35||interrupted||adjacentMismatch);
  push(severe?severityList:warnings,{id:`weak:${axis}:${index}`,axis,index,physicalIndex:weak.index,x:axis==='xs'?lines[index]:w/2,y:axis==='ys'?lines[index]:focusY,kind:'weak-line',outer,confidence:weak.confidence,reason:outer?'बाहरी किनारे की छपी लाइन साफ नहीं मिली; पहला/आखिरी अंक पूरा अंदर हो, जाँचें।':'यह छपी लाइन साफ नहीं मिली; लाइन और उसके दोनों तरफ के अंक जाँचें।'});
 }
 for(const segment of mesh?.uncertainSegments||[]){
  const {axis}=segment,index=logicalIndex(axis,segment.index),lines=cal[axis];
  if(!['xs','ys'].includes(axis)||!Number.isInteger(index)||index<0||index>=lines.length||!Number.isFinite(segment.from)||!Number.isFinite(segment.to))continue;
  if(axis==='xs'&&erpOuterBoundarySupported(cal.alignment,index))continue;
  if(axis==='ys'&&!relevantBoundary(index))continue;
  const extent=axis==='xs'?h:w,a=clamp(Math.min(segment.from,segment.to),0,extent),b=clamp(Math.max(segment.from,segment.to),0,extent);
  if(b<=a)continue;
  const overlap=axis==='xs'?selected.map(row=>[Math.max(a,ys[row]),Math.min(b,ys[row+1])]).filter(([lo,hi])=>hi>lo):[[a,b]];
  if(!overlap.length)continue;
  const longest=overlap.reduce((best,next)=>next[1]-next[0]>best[1]-best[0]?next:best),along=(longest[0]+longest[1])/2;
  // A globally weak line already prompts review; do not duplicate every gap.
  if(seenWarnings.has(`weak:${axis}:${index}`)||seenErrors.has(`weak:${axis}:${index}`))continue;
  push(warnings,{id:`segment:${axis}:${index}:${Math.round(a*100)/100}:${Math.round(b*100)/100}`,axis,index,physicalIndex:segment.index,x:axis==='xs'?lines[index]:along,y:axis==='ys'?lines[index]:along,kind:'unsupported-segment',from:a,to:b,outer:index===0||index===lines.length-1,detail:segment.reason,reason:'लाइन का यह हिस्सा टूटा या अस्पष्ट है; ऊपर/नीचे और दोनों तरफ के अंक पूरे अंदर हों, जाँचें।'});
 }
 return reviewResult(warnings,errors);
}

function perimeterPositions(start,end,breaks,samples){
 const out=new Set([start,end]);
 for(let i=1;i<samples;i++)out.add(start+(end-start)*i/samples);
 for(const value of breaks)if(value>start&&value<end)out.add(value);
 return [...out].sort((a,b)=>a-b);
}

/** Locate the current editable box in the immutable warp, then project back
 * to original camera pixels. This also works after a manual boundary crosses
 * an original mesh cell. Returned bounds are for a RAW crop, not another warp. */
export function sourceCellPreview(cal,col,row,{sourceWidth,sourceHeight,context=.12,samplesPerEdge=16}={}){
 const xs=cal?.xs,ys=cal?.ys,alignment=cal?.alignment,mesh=alignment?.mesh;
 if(!ordered(xs)||!ordered(ys)||!Number.isInteger(col)||!Number.isInteger(row)||col<0||row<0||col>=xs.length-1||row>=ys.length-1||!mesh||!ordered(mesh.xs)||!ordered(mesh.ys)||!Number.isFinite(mesh.w)||!Number.isFinite(mesh.h)||mesh.w<=0||mesh.h<=0)return null;
 const sw=sourceWidth??alignment.sourceWidth,sh=sourceHeight??alignment.sourceHeight;
 if(!Number.isFinite(sw)||!Number.isFinite(sh)||sw<=0||sh<=0||!Array.isArray(alignment.corners)||alignment.corners.length!==4||alignment.corners.some(p=>!Number.isFinite(p?.x)||!Number.isFinite(p?.y)))return null;
 let projection;try{projection=quadProjection(alignment.corners);}catch{return null;}
 // The green outline must show exactly the complete printed border included
 // in OCR, including any evidence-backed outward edge recovery.
 const {x0,x1,y0,y1}=localGridCellRect(cal,col,row),samples=clamp(Math.round(samplesPerEdge)||16,4,64);
 const xx=perimeterPositions(x0,x1,mesh.xs,samples),yy=perimeterPositions(y0,y1,mesh.ys,samples);
 const perimeter=[...xx.map(x=>({x,y:y0})),...yy.slice(1).map(y=>({x:x1,y})),...xx.slice(0,-1).reverse().map(x=>({x,y:y1})),...yy.slice(1,-1).reverse().map(y=>({x:x0,y}))];
 const polygon=[];
 try{
  for(const p of perimeter){
   const cell=findGridCell(mesh.xs,mesh.ys,p.x,p.y);if(!cell)return null;
   const mapped=meshCellPoint(mesh,cell.col,cell.row,cell.u,cell.v),raw=projectGridPoint(projection,mapped.x/mesh.w,mapped.y/mesh.h);
   if(!Number.isFinite(raw.x)||!Number.isFinite(raw.y))return null;
   polygon.push(raw);
  }
 }catch{return null;}
 const minX=Math.min(...polygon.map(p=>p.x)),maxX=Math.max(...polygon.map(p=>p.x)),minY=Math.min(...polygon.map(p=>p.y)),maxY=Math.max(...polygon.map(p=>p.y));
 if(maxX<=minX||maxY<=minY||maxX<0||maxY<0||minX>sw||minY>sh)return null;
 const padding=clamp(Number.isFinite(context)?context:.12,0,.5),padX=(maxX-minX)*padding,padY=(maxY-minY)*padding;
 const left=clamp(Math.floor(minX-padX),0,sw),top=clamp(Math.floor(minY-padY),0,sh),right=clamp(Math.ceil(maxX+padX),0,sw),bottom=clamp(Math.ceil(maxY+padY),0,sh);
 if(right<=left||bottom<=top)return null;
 return {polygon,bounds:{x:left,y:top,width:right-left,height:bottom-top},rectifiedBounds:{x:x0,y:y0,width:x1-x0,height:y1-y0},sourceWidth:sw,sourceHeight:sh};
}

export function sourceCellOutline(cal,col,row,options){
 const preview=sourceCellPreview(cal,col,row,options);
 return preview?{...preview,points:preview.polygon,rect:preview.bounds,rectifiedRect:preview.rectifiedBounds}:null;
}
