import {rotateOcrCanvas,assertPhotoCanvas} from '../lib/ocrCanvasRotation.js';
import {createGridPhotoResources,gridCanvasDataUrl,gridBlobDataUrl,gridAlignmentFailure} from '../lib/gridPhotoResources.js';
import {recordOcrIssue} from '../lib/ocrIssues.js';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {makeCanvas,toGray,binarise} from '../lib/erpStripScan.js';
import {findErpPhotoPose} from '../lib/erpPhotoPose.js';
import {erpOuterBoundarySupported} from '../lib/erpOuterRuleEvidence.js';
import InfoDisclosure from './InfoDisclosure.jsx';
import {detectDailyReadingTableTilted} from '../lib/dailyTableDetection.js';
import {readDailyHeaderHints,rotateDailyHeaderHints} from '../lib/dailyHeaderHints.js';
import {detectGridMesh,rectifyMeshCanvas,meshLinePoints,uncertainRulePoints} from '../lib/erpGridMesh.js';
import {assessGridReview,findGridCell} from '../lib/erpGridReview.js';
import {snapPrintedGridBoundary,snapPrintedGridCorner} from '../lib/gridPrintedRuleSnap.js';
import ErpGridCellReview from './ErpGridCellReview.jsx';
import ErpOriginalGridTrace from './ErpOriginalGridTrace.jsx';
import GridEdgeMagnifier from './GridEdgeMagnifier.jsx';
import {calibrateOfflineGrid,SHEET_COL_WEIGHTS,SHEET_ROWS} from '../lib/offlineGrid.js';
import {dailyAlignmentLayout,groupDailyAlignedRows} from '../lib/dailyGridAlignment.js';
import {defaultGridQuad,gridFractions,quadProjection,projectGridPoint,validGridQuad,moveGridBoundary,validGridBoundaries,rectifyGridCanvas,sourceGridQuad,scaleGridPhotoPose} from '../lib/erpGridAlignment.js';

const corners=['ऊपर बायाँ','ऊपर दायाँ','नीचे दायाँ','नीचे बायाँ'];
const groups=[[0,1,'TIME'],[1,4,'बरहुआ'],[4,7,'गोला'],[7,10,'132 kV'],[10,19,'63 MVA T/F'],[19,28,'40 MVA T/F'],[28,31,'Jack I'],[31,34,'गोयल'],[34,37,'बाँसगाँव'],[37,40,'तहसील'],[40,43,'ग्रामीण'],[43,46,'उनवल'],[46,49,'गजपुर'],[49,52,'Jack II'],[52,55,'10 MVA I'],[55,58,'10 MVA II'],[58,60,'मौसम/DC'],[60,64,'Capacitor']];
const fields={10:'63 MVA • TAP',11:'63 MVA • WIND',12:'63 MVA • kV',13:'63 MVA • R Amp',14:'63 MVA • Y Amp',15:'63 MVA • B Amp',16:'63 MVA • OIL',17:'63 MVA • MW',18:'63 MVA • MVA',19:'40 MVA • TAP',20:'40 MVA • WIND',21:'40 MVA • kV',22:'40 MVA • R Amp',23:'40 MVA • Y Amp',24:'40 MVA • B Amp',25:'40 MVA • OIL',26:'40 MVA • MW',27:'40 MVA • MVA'};
const columnLabel=i=>fields[i]||`${groups.find(([a,b])=>i>=a&&i<b)?.[2]||''} • कॉलम ${i+1}`;
const xs0=gridFractions(SHEET_COL_WEIGHTS),ys0=gridFractions(SHEET_ROWS.map(()=>1));

// Quarter turns use integer pixel positions. Detection thumbnails never replace
// this source canvas, so locating a small table in a whole page cannot blur OCR.
const quarterTurn=rotateOcrCanvas;

export default function ErpGridAlignModal({imageSrc,onAligned,onCancel,initialCalibration=null,dailyRows=null,dailyPreviousKeys=[],dailyReadPrevious=false,onDailyReadPreviousChange,selectedHours=[]}){
 const daily=!!dailyRows,layout=daily?dailyAlignmentLayout(dailyRows,dailyPreviousKeys):null;
 const columnCount=daily?layout.columnWeights.length:64,rowCount=daily?dailyRows.length:28;
 const initialXs=daily?gridFractions(layout.columnWeights):xs0,initialYs=daily?gridFractions(layout.weights):ys0;
 const defaultQuad=(w,h,full)=>defaultGridQuad(w,h,daily?true:full);
 const rowTitle=i=>daily?`${i+1}. ${dailyRows[i]?.label||''}`:`${SHEET_ROWS[i]} बजे`;
 const colTitle=i=>daily?(columnCount===1?'वर्तमान':i===0?'पिछली':'वर्तमान'):columnLabel(i);
 const svg=useRef(null),pane=useRef(null),drag=useRef(null),abort=useRef(null),resources=useRef(null);
 const [source,setSource]=useState(null),[quad,setQuad]=useState(null),[cal,setCal]=useState(initialCalibration),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [zoom,setZoom]=useState(initialCalibration?4:2),[opacity,setOpacity]=useState(.5),[selectedCorner,setSelectedCorner]=useState('photo'),[axis,setAxis]=useState(daily?'ys':'xs'),[line,setLine]=useState(1),[pan,setPan]=useState(false);
 const [pose,setPose]=useState({scale:1,x:0,y:0});
 const [dailyBoundsChosen,setDailyBoundsChosen]=useState(!!initialCalibration);
 const [view,setView]=useState({w:400,h:320});
 const [status,setStatus]=useState(''),[showTrace,setShowTrace]=useState(false);
 const [inspect,setInspect]=useState(false),[cell,setCell]=useState(null),[issueCursor,setIssueCursor]=useState(-1);
 const [lens,setLens]=useState(null);
 const [snapStatus,setSnapStatus]=useState('');
 const snapPixels=useRef(new WeakMap());
 const selectedRows=useMemo(()=>SHEET_ROWS.map((hour,i)=>selectedHours.includes(hour)?i:-1).filter(i=>i>=0),[selectedHours.join(',')]);
 const review=useMemo(()=>cal?assessGridReview(cal,{rowIndices:daily?undefined:selectedRows}):{warnings:[],errors:[],issues:[],canConfirm:true},[cal,daily,selectedRows]);

 const reportAlignmentError=e=>{
  const failure=gridAlignmentFailure(e);
  setError(failure.message);
  recordOcrIssue({level:'error',flow:daily?'readings':'erp',stage:failure.oom?'grid-alignment-memory':'grid-alignment',message:failure.message,detail:failure.detail});
 };
 const showSource=async(el,scope,signal)=>{
  const old=scope.source;
  if(old?.el===el)return;
  let uri;
  try{uri=await scope.preview(el);}
  catch(e){scope.release(el);throw e;}
  if(signal.aborted){scope.revoke(uri);scope.release(el);return;}
  const next={el,w:el.width,h:el.height,uri};
  scope.source=next;setSource(next);
  if(old){scope.revoke(old.uri);snapPixels.current.delete(old.el);scope.release(old.el);}
 };
 const releaseAlignment=scope=>{
  const old=scope?.aligned;
  if(!old)return;
  scope.revoke(old.uri);scope.revoke(old.alignment?.traceUri);snapPixels.current.delete(old.canvas?.el);scope.release(old.canvas?.el);
  scope.aligned=null;
 };
 const showAlignment=(aligned,scope)=>{
  releaseAlignment(scope);scope.aligned=aligned;setCal(aligned);
 };
 const alignSource=async(el,sourceQuad,detection=null)=>{
  const signal=abort.current?.signal,scope=resources.current;
  if(!signal||signal.aborted||!scope)return;
  assertPhotoCanvas(el);
  let flat,c,corrected,traceUri,uri,displayed=false;
  try{
  setStatus('टेबल का तिरछापन ठीक कर रहे हैं…');
  flat=scope.own(await rectifyGridCanvas(el,sourceQuad,{signal}));if(signal.aborted)return;
  c=await calibrateOfflineGrid(flat,{includeUri:false,...(daily?{columnWeights:layout.columnWeights,rowCount:layout.physicalRows,rowWeights:Array(layout.physicalRows).fill(1)}:{})});
  scope.own(c.canvas.el);
  const physicalRows=daily?layout.physicalRows:28;
  if(detection?.rowFractions?.length===physicalRows+1)c.ys=detection.rowFractions.map((f,i)=>i===physicalRows?c.h:i===0?0:f*c.h);
  if(daily&&detection?.columnFractions?.length===columnCount+1)c.xs=detection.columnFractions.map((f,i)=>i===columnCount?c.w:i===0?0:f*c.w);
  const mesh=await detectGridMesh(c,{signal,stabilizeRules:!daily,gray:daily?null:toGray(c.canvas.ctx.getImageData(0,0,c.w,c.h).data,c.w,c.h),onProgress:(n,total)=>setStatus(`असली पंक्तियाँ और कॉलम पहचान रहे हैं… ${n}/${total}`)});
  setStatus('पहचानी हुई लाइनें सुरक्षित कर रहे हैं…');
  traceUri=await scope.preview(c.canvas.el);
  if(signal.aborted)return;
  setStatus('लाइन की पूरी वक्रता के साथ खाने सीधा कर रहे हैं…');await new Promise(r=>setTimeout(r,0));
  corrected=scope.own(await rectifyMeshCanvas(c.canvas.el,mesh,{signal,originalSource:el,sourceQuad}));if(signal.aborted)return;
  scope.release(c.canvas.el);scope.release(flat);
  const ctx=corrected.getContext('2d',{willReadFrequently:true});
  if(!ctx)throw Error('Canvas memory allocation failed');
  const binary=binarise(toGray(ctx.getImageData(0,0,c.w,c.h).data,c.w,c.h),c.w,c.h);
  uri=await scope.preview(corrected);if(signal.aborted)return;
  const totalLines=mesh.xs.length+mesh.ys.length;
  const aligned={...c,canvas:{el:corrected,ctx,w:c.w,h:c.h},binary,uri,manualGrid:true,alignment:{kind:'printed-line-mesh',warpVersion:4,sampling:'original-single-pass-cubic',sourceWidth:el.width,sourceHeight:el.height,originalCanvas:el,corners:sourceQuad,totalLines,detectedLines:totalLines-mesh.weakLines.length,weakLines:mesh.weakLines,uncertainSegments:mesh.uncertainSegments||[],reviewRequired:mesh.reviewRequired,traceUri,mesh,autoOuter:!!detection?.ok,outerDetection:detection?.ok?{method:detection.method,edgeClipped:!!detection.edgeClipped,rotation:detection.rotation||0,skewDeg:Math.round((detection.skewDeg||0)*10)/10,boundaryEvidence:detection.boundaryEvidence||null}:null,...(daily?{selectionKind:detection?.ok?'daily-previous-present-auto':'daily-previous-present-manual',tableDetection:detection?.ok?{method:detection.method,headerAnchored:!!detection.headerAnchored,needsPairCheck:!!detection.needsPairCheck,rotation:detection.rotation||0,rowRules:detection.rowFractions?.length,columns:['previous','present']}:null}:{})}};
  showAlignment(daily?groupDailyAlignedRows(aligned,dailyRows,dailyPreviousKeys):aligned,scope);displayed=true;
  setShowTrace(false);setLine(1);setZoom(3);setPan(true);setStatus('');setIssueCursor(-1);setCell(null);
  }finally{
   scope.release(c?.canvas?.el);scope.release(flat);
   if(!displayed){scope.release(corrected);scope.revoke(uri);scope.revoke(traceUri);}
  }
 };
 const findDailyTable=async original=>{
  const candidates=[],signal=abort.current?.signal,scope=resources.current;
  if(!signal||signal.aborted||!scope)return null;
  setStatus('पिछली और वर्तमान की headings पहचान रहे हैं…');
  const headerHints=await readDailyHeaderHints(original,{signal});if(signal.aborted)return null;
  const small=scope.own(document.createElement('canvas')),scale=Math.min(1,2600/Math.max(original.width,original.height));
  small.width=Math.round(original.width*scale);small.height=Math.round(original.height*scale);
  small.getContext('2d').drawImage(original,0,0,small.width,small.height);
  // A full register may arrive sideways while an existing paired crop is tall.
  // Aspect ratio alone must never decide which orientation or columns to read.
  try{for(let turns=0;turns<4;turns++){
   if(signal.aborted)return null;
   setStatus(`पूरी फोटो में पिछली + वर्तमान के कॉलम ढूँढ़ रहे हैं… ${turns+1}/4`);await new Promise(r=>setTimeout(r,0));
   const view=quarterTurn(small,turns);
   try{
    const ctx=view.getContext('2d',{willReadFrequently:true});
    if(!ctx)throw Error('Canvas memory allocation failed');
    // Tilted photos are measured upright; the grey copy keeps thin rules intact.
    const gray=toGray(ctx.getImageData(0,0,view.width,view.height).data,view.width,view.height);
    const detection=detectDailyReadingTableTilted(binarise(gray,view.width,view.height),view.width,view.height,{physicalRows:layout.physicalRows,allowCroppedPair:true,headerHints:rotateDailyHeaderHints(headerHints,turns),gray,threshold:binarise,wide:true});
    if(detection.ok){candidates.push({turns,detection,w:view.width,h:view.height});if(detection.headerAnchored)break;}
   }finally{if(view!==small){view.width=0;view.height=0;}}
  }}finally{scope.release(small);}
  if(signal.aborted)return null;
  const identified=candidates.filter(c=>!c.detection.needsPairCheck);
  // Headerless strips have a 180-degree twin. Show the measured pair in the
  // camera orientation and ask the operator to verify the first meter.
  if(!identified.length&&candidates.length===2&&candidates[1].turns-candidates[0].turns===2)candidates.pop();
  if(identified.length)candidates.splice(0,candidates.length,...identified);
  if(candidates.length!==1){setZoom(1);setStatus(candidates.length?'एक से अधिक टेबल/दिशाएँ मिल रही हैं। सिर्फ पिछली + वर्तमान कॉलम के चार कोने मिलाएँ।':'पिछली + वर्तमान के पूरे कॉलम साफ नहीं पहचाने गए। फोटो घुमाकर इनके चार कोने मिलाएँ; header, अन्तर और MF बाहर रखें।');return null;}
  const found=candidates[0],el=quarterTurn(original,found.turns),q=found.detection.quad.map(p=>({x:p.x*el.width/found.w,y:p.y*el.height/found.h}));
  if(el!==original)scope.own(el);
  if(!validGridQuad(q,el.width,el.height)){if(el!==original)scope.release(el);setStatus('टेबल की सीमाएँ स्पष्ट नहीं हैं। पिछली + वर्तमान के चार कोने फोटो से मिलाएँ।');return null;}
  return {el,q,detection:{...found.detection,rotation:found.turns*90}};
 };
 useEffect(()=>{let active=true;const ctrl=new AbortController(),scope=createGridPhotoResources();abort.current=ctrl;resources.current=scope;
  const cleanup=()=>{active=false;ctrl.abort();scope.dispose();if(abort.current===ctrl)abort.current=null;if(resources.current===scope)resources.current=null;};
  if(initialCalibration){
   setCal(initialCalibration);setSource(null);setQuad(null);setBusy(true);
   (async()=>{try{
    const el=initialCalibration.alignment?.originalCanvas;
    if(el){await showSource(el,scope,ctrl.signal);if(active)setQuad(initialCalibration.alignment.corners);}
    if(!active)return;
    const uri=initialCalibration.canvas?.el?await scope.preview(initialCalibration.canvas.el):initialCalibration.uri;
    if(active)showAlignment({...initialCalibration,uri},scope);
   }catch(e){if(active&&e.name!=='AbortError')reportAlignmentError(e)}finally{if(active)setBusy(false)}})();
   return cleanup;
  }
  setCal(null);setDailyBoundsChosen(false);setPose({scale:1,x:0,y:0});setError('');setShowTrace(false);setCell(null);
  setSource(null);setQuad(null);
  setBusy(true);setStatus('फोटो खोल रहे हैं… बड़े फोटो में कुछ सेकंड लग सकते हैं।');(async()=>{try{await new Promise(r=>setTimeout(r,0));const original=await makeCanvas(imageSrc,4608);let el=scope.own(original.el);
   if(active){await showSource(el,scope,ctrl.signal);if(!active)return;setQuad(defaultQuad(el.width,el.height));
    if(daily){const found=await findDailyTable(el);if(!found||ctrl.signal.aborted)return;await showSource(found.el,scope,ctrl.signal);if(!active)return;setQuad(found.q);setDailyBoundsChosen(true);await alignSource(found.el,found.q,found.detection);return;}
    setStatus('फोटो में reading table ढूँढ़ रहे हैं…');await new Promise(r=>setTimeout(r,0));
    if(!active)return;
    const small=scope.own(document.createElement('canvas')),scale=Math.min(1,1600/Math.max(el.width,el.height));small.width=Math.round(el.width*scale);small.height=Math.round(el.height*scale);const ctx=small.getContext('2d',{willReadFrequently:true});
    let found;
    try{if(!ctx)throw Error('Canvas memory allocation failed');ctx.drawImage(el,0,0,small.width,small.height);
     const gray=toGray(ctx.getImageData(0,0,small.width,small.height).data,small.width,small.height);
     found=await findErpPhotoPose(gray,small.width,small.height,{signal:ctrl.signal,onProgress:setStatus});
    }finally{scope.release(small);}
    if(ctrl.signal.aborted)return;
    if(found){const rotated=quarterTurn(el,found.turns);if(rotated!==el)scope.own(rotated);el=rotated;const detection={...found.detection,rotation:found.turns*90,orientationBasis:found.orientationBasis};const q=detection.quad.map(p=>({x:p.x*el.width/found.w,y:p.y*el.height/found.h}));await showSource(el,scope,ctrl.signal);if(!active)return;setQuad(q);await alignSource(el,q,detection)}
    else setStatus('पूरी टेबल या उसकी दिशा स्पष्ट नहीं मिली। फोटो घुमाकर चार कोने मिलाएँ।');
   }
  }catch(e){if(active&&e.name!=='AbortError')reportAlignmentError(e)}finally{if(active)setBusy(false)}})();
  return cleanup;
 },[imageSrc,initialCalibration]);
 useEffect(()=>{if(!pane.current)return;const obs=new ResizeObserver(([entry])=>setView({w:entry.contentRect.width,h:entry.contentRect.height}));obs.observe(pane.current);return()=>obs.disconnect()},[]);
 const editing=!!cal,w=cal?.w||source?.w||1,h=cal?.h||source?.h||1,margin=Math.max(w,h)*.025;
 const fit=Math.min(Math.max(1,view.w-16)/(w+margin*2),Math.max(1,view.h-16)/(h+margin*2));
 // Bound the opening magnification on dense phone screens. Manual zoom remains available.
 const focusZoom=Math.max(1,Math.min(6,Math.floor(2/(fit*(window.devicePixelRatio||1)))));
 const originalTrace=!!(showTrace&&!daily&&source?.el&&cal?.alignment?.corners&&cal.alignment.mesh);
 const project=useMemo(()=>{try{return quad&&quadProjection(quad)}catch{return null}},[quad]);
 const lines=useMemo(()=>{
  const px=editing?cal.xs.map(n=>n/w):initialXs,py=editing?cal.ys.map(n=>n/h):initialYs;
  const point=(u,v)=>editing?{x:u*w,y:v*h}:project?projectGridPoint(project,u,v):{x:0,y:0};
  return [...px.map((u,i)=>({axis:'xs',i,a:point(u,0),b:point(u,1)})),...py.map((v,i)=>({axis:'ys',i,a:point(0,v),b:point(1,v)}))];
 },[cal,editing,w,h,project]);
 const point=e=>{const p=svg.current.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(svg.current.getScreenCTM().inverse())};
 const setCorner=(index,p)=>{const next=quad.map((v,i)=>i===index?{x:Math.max(0,Math.min(source.w,p.x)),y:Math.max(0,Math.min(source.h,p.y))}:v);if(validGridQuad(next,source.w,source.h)){setDailyBoundsChosen(true);setQuad(next)}};
 const lensAt=(item,p,client)=>{if(!['corner','line'].includes(item.kind)){setLens(null);return}const r=pane.current.getBoundingClientRect();setLens({...item,point:p,right:client.x<r.left+r.width/2,bottom:client.y<r.top+r.height/2})};
 const start=(e,item)=>{if(busy)return;e.preventDefault();e.stopPropagation();const p=point(e);drag.current={pointer:e.pointerId,...item,pose,start:p,client:{x:e.clientX,y:e.clientY},scroll:{x:pane.current.scrollLeft,y:pane.current.scrollTop}};svg.current.setPointerCapture(e.pointerId);if(item.kind==='corner')setSelectedCorner(item.i);if(item.kind==='photo')setSelectedCorner('photo');if(item.kind==='line'){setIssueCursor(-1);setError('');setAxis(item.axis);setLine(item.i)}lensAt(item,p,{x:e.clientX,y:e.clientY})};
 const move=e=>{const d=drag.current;if(!d||d.pointer!==e.pointerId)return;const p=point(e);
  if(d.kind==='pan'){pane.current.scrollLeft=d.scroll.x-(e.clientX-d.client.x);pane.current.scrollTop=d.scroll.y-(e.clientY-d.client.y)}
  if(d.kind==='photo'){setDailyBoundsChosen(true);setPose({...d.pose,x:d.pose.x+p.x-d.start.x,y:d.pose.y+p.y-d.start.y});}
  if(d.kind==='corner')setCorner(d.i,p);
  if(d.kind==='line')setCal(c=>({...c,[d.axis]:moveGridBoundary(c[d.axis],d.i,d.axis==='xs'?p.x:p.y)}));
  if(d.kind==='corner'||d.kind==='line')lensAt(d,p,{x:e.clientX,y:e.clientY});
 };
 const finishDrag=e=>{const d=drag.current;if(d?.pointer!==e.pointerId)return;drag.current=null;if(e.type==='pointercancel')setLens(null);if(e.type==='pointerup'&&inspect&&editing&&!showTrace&&Math.hypot(e.clientX-d.client.x,e.clientY-d.client.y)<8){const p=point(e);setCell(findGridCell(cal.xs,cal.ys,p.x,p.y))}try{svg.current.releasePointerCapture(e.pointerId)}catch{}};
 const focusPoint=(x,y)=>requestAnimationFrame(()=>{if(!svg.current||!pane.current)return;const p=svg.current.createSVGPoint();p.x=x;p.y=y;const screen=p.matrixTransform(svg.current.getScreenCTM()),r=pane.current.getBoundingClientRect();pane.current.scrollLeft+=screen.x-r.left-r.width/2;pane.current.scrollTop+=screen.y-r.top-r.height/2});
 useEffect(()=>{if(source||cal){if(editing&&!daily&&selectedRows.length)setZoom(focusZoom);focusPoint(editing&&!daily&&selectedRows.length?cal.xs[19]:w/2,editing&&!daily&&selectedRows.length?(cal.ys[selectedRows[0]]+cal.ys[selectedRows.at(-1)+1])/2:editing?h/2:h*.43)}},[!!source,!!cal]);
 const focusSelectedHours=()=>{if(!cal||!selectedRows.length)return;setShowTrace(false);setPan(true);setZoom(focusZoom);focusPoint(cal.xs[19],(cal.ys[selectedRows[0]]+cal.ys[selectedRows.at(-1)+1])/2)};
 const resetView=(nextZoom=2)=>{setZoom(nextZoom);setPan(false);focusPoint(w/2,h/2)};
 const changeZoom=value=>{const p=pane.current,ratio=value/zoom,cx=(p.scrollLeft+p.clientWidth/2)*ratio-p.clientWidth/2,cy=(p.scrollTop+p.clientHeight/2)*ratio-p.clientHeight/2;setZoom(value);requestAnimationFrame(()=>{p.scrollLeft=Math.max(0,cx);p.scrollTop=Math.max(0,cy)})};
 const resetPhoto=full=>{setDailyBoundsChosen(!!full);setPose({scale:1,x:0,y:0});setQuad(defaultQuad(w,h,full));setError('')};
 const scalePhoto=factor=>{setDailyBoundsChosen(true);setPose(scaleGridPhotoPose(pose,quad,factor))};
 const rotate=async()=>{
  const signal=abort.current?.signal,scope=resources.current;
  if(!source||busy||!signal||signal.aborted||!scope)return;
  setBusy(true);setError('');setDailyBoundsChosen(false);
  let el;
  try{
   el=scope.own(rotateOcrCanvas(source.el,1));await showSource(el,scope,signal);if(signal.aborted)return;
   setPose({scale:1,x:0,y:0});setQuad(defaultQuad(el.width,el.height));resetView();
  }catch(e){if(el!==scope.source?.el)scope.release(el);if(!signal.aborted&&e.name!=='AbortError')reportAlignmentError(e);}
  finally{if(!signal.aborted)setBusy(false);}
 };
 const prepare=async()=>{
  const signal=abort.current?.signal;if(!signal||signal.aborted||busy)return;
  if(daily&&!dailyBoundsChosen){setError('पहले पिछली + वर्तमान के चार कोने मिलाएँ। पूरी फोटो को दो reading कॉलम न मानें।');return;}
  setBusy(true);setError('');
  try{
   const sourceQuad=sourceGridQuad(quad,pose);if(!validGridQuad(sourceQuad,source.w,source.h))throw Error('जाल के चारों कोने फोटो के अंदर रखें। फोटो खिसकाकर या बड़ी करके टेबल मिलाएँ।');await alignSource(source.el,sourceQuad);
  }catch(e){if(!signal.aborted&&e.name!=='AbortError')reportAlignmentError(e);}
  finally{if(!signal.aborted)setBusy(false);}
 };
 const nudge=(dx,dy)=>{if(!editing)setDailyBoundsChosen(true);if(editing){setLens({kind:'line',axis,i:line,point:{x:w/2,y:h/2},right:true,bottom:false});setCal(c=>({...c,[axis]:moveGridBoundary(c[axis],line,c[axis][line]+(axis==='xs'?dx:dy))}))}else if(selectedCorner==='photo')setPose(p=>({...p,x:p.x+dx*5,y:p.y+dy*5}));else{const p=quad[selectedCorner];setLens({kind:'corner',i:selectedCorner,right:selectedCorner===0||selectedCorner===3,bottom:selectedCorner<2});setCorner(selectedCorner,{x:p.x+dx,y:p.y+dy})}};
 const focusIssue=(index)=>{if(!review.issues.length)return;const next=Number.isInteger(index)?index:(issueCursor+1)%review.issues.length,item=review.issues[next];setIssueCursor(next);setShowTrace(false);setInspect(false);setAxis(item.axis);setLine(item.index);setPan(true);setZoom(Math.max(4,zoom));focusPoint(item.x,item.y)};
 const snapSelected=()=>{
  setSnapStatus('');setError('');
  const el=editing?cal.canvas?.el:source?.el;if(!el)return;
  try{
   let pixels=snapPixels.current.get(el);
   if(!pixels){pixels={gray:toGray(el.getContext('2d',{willReadFrequently:true}).getImageData(0,0,el.width,el.height).data,el.width,el.height),w:el.width,h:el.height};snapPixels.current.set(el,pixels)}
   let result;
   if(editing){
    result=snapPrintedGridBoundary({...pixels,lines:cal[axis],index:line,axis});
    if(result.ok)setCal(c=>({...c,[axis]:moveGridBoundary(c[axis],line,result.value)}));
   }else{
    if(selectedCorner==='photo'){setSnapStatus('पहले कोई कोना चुनें।');return}
    const rawQuad=sourceGridQuad(quad,pose),distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    const pitch=Math.min(distance(rawQuad[0],rawQuad[1])/columnCount,distance(rawQuad[0],rawQuad[3])/(daily?layout.physicalRows:rowCount));
    result=snapPrintedGridCorner({...pixels,quad:rawQuad,index:selectedCorner,radius:Math.min(12,pitch*.22)});
    if(result.ok){const next=rawQuad.map((p,i)=>i===selectedCorner?result.point:p);if(validGridQuad(next,source.w,source.h))setCorner(selectedCorner,{x:result.point.x*pose.scale+pose.x,y:result.point.y*pose.scale+pose.y});else result={ok:false}}
   }
   setSnapStatus(result.ok?'पास की छपी लाइन से सीमा मिलाई। अंक और दोनों तरफ के खाने जाँचें।':'पास की छपी लाइन स्पष्ट नहीं मिली। सीमा नहीं बदली; बड़े दृश्य में हाथ से मिलाएँ।');
  }catch{setSnapStatus('छपी लाइन की जाँच नहीं हो सकी। बड़े दृश्य में हाथ से सीमा मिलाएँ।')}
 };
 const needsPairCheck=!!(daily&&cal?.alignment?.tableDetection?.needsPairCheck);
 const mesh=cal?.alignment?.mesh;
 const traceDiffers=showTrace&&mesh&&(
  cal.xs.some((x,i)=>x!==mesh.xs[i])||
  cal.ys.some((y,i)=>y!==mesh.ys[cal.dailyAlignment?.rowBoundaries?.[i]??i])
 );
 let confirmLabel='ग्रिड ठीक है — आगे बढ़ें ✓';
 if(!review.canConfirm)confirmLabel='ग्रिड की त्रुटि देखें';
 else if(traceDiffers)confirmLabel='बदला हुआ ग्रिड देखें →';
 else if(needsPairCheck&&review.requiresManualReview)confirmLabel='क्रम और पीली सीमाएँ जाँच लीं — आगे बढ़ें ✓';
 else if(needsPairCheck)confirmLabel='कॉलम का क्रम सही है — आगे बढ़ें ✓';
 else if(review.requiresManualReview)confirmLabel='पीली सीमाएँ जाँच लीं — आगे बढ़ें ✓';
 const confirm=async()=>{
  if(busy)return;
  if(!validGridBoundaries(cal.xs,columnCount,cal.w)||!validGridBoundaries(cal.ys,rowCount,cal.h)){
   setError(`सभी ${columnCount} कॉलम और ${rowCount} पंक्तियाँ सही क्रम में मिलाएँ।`);
   setShowTrace(false);
   return;
  }
  if(!review.canConfirm){
   setError(review.errors[0].reason);
   focusIssue(0);
   return;
  }
  if(traceDiffers){setShowTrace(false);return;}
  const signal=abort.current?.signal,scope=resources.current;
  if(!signal||signal.aborted||!scope)return;
  setBusy(true);setStatus('ग्रिड सुरक्षित कर रहे हैं…');
  try{
   // The preview URLs belong to this modal. Hand off durable image data and
   // the original, lossless OCR canvases before closing it.
   const reused=initialCalibration?.canvas?.el===cal.canvas?.el&&initialCalibration?.uri&&!initialCalibration.uri.startsWith('blob:');
   const uri=reused?initialCalibration.uri:gridCanvasDataUrl(cal.canvas.el);
   const trace=scope.blob(cal.alignment?.traceUri);
   const traceUri=trace?await gridBlobDataUrl(trace):cal.alignment?.traceUri;
   if(signal.aborted)return;
   const aligned={...cal,uri,manualGrid:true,alignment:{...cal.alignment,traceUri,confirmed:true,
    reviewWarnings:review.warnings.length,reviewEvidence:review.evidence,
    manualReviewConfirmed:review.requiresManualReview,pairOrderConfirmed:needsPairCheck,at:Date.now()}};
   scope.retain(cal.canvas.el);scope.retain(cal.alignment?.originalCanvas);
   onAligned(aligned);
  }catch(e){if(!signal.aborted&&e.name!=='AbortError')reportAlignmentError(e);}
  finally{if(!signal.aborted){setBusy(false);setStatus('');}}
 };
 const edgeLabels=editing?cal.ys:SHEET_ROWS.map((_,i)=>i/28*h);
 const meshIndex=l=>daily&&l.axis==='ys'?(cal?.dailyAlignment?.rowBoundaries[l.i]??l.i):l.i;
 const independentOuterCount=editing?(cal.alignment?.weakLines||[]).filter(l=>l.axis==='xs'&&erpOuterBoundarySupported(cal.alignment,l.index)).length:0;
 const unverifiedWeakCount=editing?(cal.alignment?.weakLines?.length||0)-independentOuterCount:0;
 const lensPoint=lens?.kind==='corner'&&!editing?quad?.[lens.i]:lens?.kind==='line'&&editing?{x:lens.axis==='xs'?cal.xs[lens.i]:Math.max(0,Math.min(w,lens.point.x)),y:lens.axis==='ys'?cal.ys[lens.i]:Math.max(0,Math.min(h,lens.point.y))}:null;
 const magnifier=lensPoint?{...lens,point:lensPoint,label:lens.kind==='corner'?`${lens.i+1}. ${corners[lens.i]}`:lens.axis==='xs'?'कॉलम की सीमा':'पंक्ति की सीमा'}:null;
 return <div data-erp-grid-align data-daily-grid-align={daily||undefined} role="dialog" aria-modal="true" aria-label={daily?'Daily Energy grid alignment':'Logsheet grid alignment'} className="fixed inset-0 z-[80] bg-slate-950 flex flex-col text-white" style={{height:'100dvh'}}>
  <style>{`@media(max-height:560px){[data-erp-grid-align] header{padding:4px 10px}[data-erp-grid-align] header p,[data-grid-help]{display:none}[data-grid-tools]{padding:4px 10px}[data-grid-tools] button{padding:5px 8px}[data-grid-footer]{padding:6px 10px!important;display:grid;grid-template-columns:1fr 1fr;gap:4px}[data-grid-footer]>div{margin-top:0!important}[data-grid-footer] button,[data-grid-footer] select{padding:6px 8px}[data-grid-actions],[data-grid-footer]>[role=alert]{grid-column:1/-1}}`}</style>
  <header className="px-3 py-2 flex items-center justify-between gap-2 border-b border-slate-700"><div><b>{editing?'ऑटो-अलाइन ग्रिड जाँचें':'फोटो की टेबल मिलाएँ'}</b><p className="text-xs text-slate-300">{daily?`${columnCount===1?'वर्तमान':'पिछली + वर्तमान'} · ${rowCount} मीटर · खाली printed rows सहित`:'64 कॉलम · 28 पंक्तियाँ · आधे घंटे के खाने सहित'}</p></div><button aria-label="Close grid alignment" className="px-3 py-2" onClick={()=>{abort.current?.abort();onCancel()}}>✕ बंद</button></header>
  {daily&&onDailyReadPreviousChange&&<label data-daily-previous-choice className="flex items-center gap-3 px-3 py-2 min-h-[44px] text-sm bg-slate-800"><input type="checkbox" checked={dailyReadPrevious} onChange={e=>onDailyReadPreviousChange(e.target.checked)}/>प्रीवियस reading भी पढ़ें</label>}
  {!daily&&selectedRows.length>0&&<p data-grid-hours-summary className="px-3 py-1 text-xs text-teal-200 bg-teal-950/60">OCR: {selectedRows.map(i=>`${String(SHEET_ROWS[i]).padStart(2,'0')}:00`).join(', ')} · केवल हरी चिह्नित पंक्तियाँ</p>}
  <InfoDisclosure className="px-3 text-slate-200" label="ग्रिड मिलाने की जानकारी"><p className="pt-2">{daily?'ऊपर पहला और नीचे आखिरी मीटर रखें; header, अन्तर और MF बाहर रहें। पिछली/वर्तमान के अंक और सभी मीटरों का क्रम जाँचें। अतिरिक्त खाली printed rows अपने मीटर के साथ रहती हैं। चार कोने ठीक करने और बड़ी फोटो खिसकाने के विकल्प उपलब्ध हैं।':editing?'किसी लाइन को चुनकर खिसकाएँ। हर अंक अपने सही खाने में हो; TIME से capacitor B तक जाँचें।':'चार नीले कोने सिर्फ reading table केकोनों पर रखें: बाएँ TIME, दाएँ capacitor B; ऊपर 01:00, नीचे 24:00। Header और remarks जाल से बाहर रहें। फोटो मिलाएँ mode में photo को जाल के नीचे खिसका सकते हैं; स्क्रीन खिसकाएँ mode में पूरी बड़ी तस्वीर के अलग हिस्से देखें।'}</p></InfoDisclosure>
  <div data-grid-tools className="flex flex-wrap items-center gap-2 px-3 pb-2 text-xs">
   <span>बड़ा देखें</span><button aria-label="Zoom out grid" className="rounded bg-slate-700 p-2" disabled={zoom<=1} onClick={()=>changeZoom(Math.max(1,zoom-1))}>−</button><span>{zoom}×</span><button aria-label="Zoom in grid" className="rounded bg-slate-700 p-2" disabled={zoom>=6} onClick={()=>changeZoom(Math.min(6,zoom+1))}>＋</button>
   <button className={`rounded p-2 ${pan?'bg-teal-600':'bg-slate-700'}`} aria-pressed={pan} onClick={()=>setPan(!pan)}>{pan?'✋ स्क्रीन खिसकाएँ':editing?'↔ लाइन मिलाएँ':'↔ फोटो मिलाएँ'}</button>
   <label className="flex gap-1 items-center">जाल<input aria-label="Grid opacity" className="w-16" type="range" min="0" max="1" step=".1" value={opacity} onChange={e=>setOpacity(Number(e.target.value))}/></label>
   {!editing&&<button className="rounded bg-slate-700 p-2" disabled={busy||!source} onClick={rotate}>↶ घुमाएँ</button>}
   {editing&&cal.alignment?.mesh&&<button className="rounded bg-slate-700 p-2" data-grid-trace-toggle aria-pressed={showTrace} onClick={()=>{setShowTrace(!showTrace);setPan(true)}}>{showTrace?'सीधी की हुई फोटो देखें':daily||!source?.el?'पहचानी टेढ़ी लाइनें देखें':'मूल फोटो पर लाइनें देखें'}</button>}
   {editing&&!showTrace&&<button data-grid-inspect className={`rounded p-2 ${inspect?'bg-teal-600':'bg-slate-700'}`} aria-pressed={inspect} onClick={()=>{setInspect(!inspect);setPan(true)}}>⊞ {inspect?daily?'मीटर छुएँ — दोनों अंक देखें':'बॉक्स छुएँ — अंक बड़े देखें':daily?'दोनों readings बड़े देखें':'बॉक्स बड़ा देखें'}</button>}
   {editing&&!daily&&selectedRows.length>0&&<button data-grid-focus-hours className="rounded bg-teal-800 p-2" onClick={focusSelectedHours}>चुने {selectedRows.length} घंटे देखें</button>}
  </div>
  <div className="relative flex-1 min-h-0">
  <div ref={pane} data-grid-viewport className="h-full overflow-auto bg-slate-900" style={{overscrollBehavior:'contain'}}>
   {(source||cal)&&<svg ref={svg} data-grid-surface viewBox={`${-margin} ${-margin} ${w+margin*2} ${h+margin*2}`} width={(w+margin*2)*fit*zoom} height={(h+margin*2)*fit*zoom} style={{display:'block',margin:'auto',touchAction:'none',maxWidth:'none'}} onPointerDown={e=>start(e,{kind:!editing&&!pan?'photo':'pan'})} onPointerMove={move} onPointerUp={finishDrag} onPointerCancel={finishDrag} onLostPointerCapture={e=>{if(drag.current?.pointer===e.pointerId)drag.current=null}}>
    {originalTrace?<ErpOriginalGridTrace source={source} alignment={cal.alignment} opacity={opacity}/>:(<image data-grid-photo href={showTrace?cal.alignment.traceUri:cal?.uri||source.uri} width={w} height={h} transform={editing?undefined:`translate(${pose.x} ${pose.y}) scale(${pose.scale})`}/>)}
    {editing&&!daily&&!showTrace&&selectedRows.length>0&&SHEET_ROWS.map((_,i)=>selectedRows.includes(i)?null:<rect key={'inactive'+i} data-grid-unselected-row={i} x="0" y={cal.ys[i]} width={w} height={cal.ys[i+1]-cal.ys[i]} fill="#64748b" opacity=".16" style={{pointerEvents:'none'}}/>)}
    {!originalTrace&&(editing||daily||!busy)&&<g opacity={opacity} pointerEvents="none">{lines.map(l=>{
      const rule=cal?.alignment?.mesh?.[l.axis==='xs'?'columns':'rows']?.[meshIndex(l)];
      const selected=editing&&axis===l.axis&&line===l.i;
      const independentlySupported=l.axis==='xs'&&erpOuterBoundarySupported(cal?.alignment,l.i);
      const stroke=rule?.weak&&!independentlySupported?'#fbbf24':selected?'#fb923c':l.axis==='xs'?'#4ade80':'#38bdf8';
      const xy=points=>points.map(p=>p.x+','+p.y).join(' ');
      return <g key={l.axis+l.i}>
       {showTrace?<polyline data-grid-line={l.axis+':'+l.i} points={xy(meshLinePoints(cal.alignment.mesh,l.axis,meshIndex(l)))} fill="none" stroke={stroke} strokeWidth="1" vectorEffect="non-scaling-stroke"/>:
        <line data-grid-line={l.axis+':'+l.i} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} stroke={stroke} strokeWidth={selected?2.8:1} vectorEffect="non-scaling-stroke"/>}
       {!rule?.weak&&rule?.uncertainSegments?.map(segment=>{
         const {from,to}=segment;
         const points=showTrace?uncertainRulePoints(rule,l.axis,segment):l.axis==='xs'?[{x:l.a.x,y:from},{x:l.a.x,y:to}]:[{x:from,y:l.a.y},{x:to,y:l.a.y}];
         return <polyline key={from} data-grid-weak-segment points={xy(points)} fill="none" stroke="#fbbf24" strokeWidth="2" vectorEffect="non-scaling-stroke"/>;
       })}
      </g>;
    })}</g>}
    {editing&&!pan&&!showTrace&&!inspect&&lines.filter(l=>l.i>0&&l.i<(l.axis==='xs'?columnCount:rowCount)).map(l=><line key={'hit'+l.axis+l.i} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} stroke="transparent" strokeWidth={8} vectorEffect="non-scaling-stroke" onPointerDown={e=>start(e,{kind:'line',axis:l.axis,i:l.i})}/>)}
    {editing&&!daily&&!showTrace&&selectedRows.map(i=><g key={'selected'+i} style={{pointerEvents:'none'}}><rect data-grid-selected-row={i} x={-margin*.6} y={cal.ys[i]+1} width={margin*.15} height={Math.max(1,cal.ys[i+1]-cal.ys[i]-2)} fill="#2dd4bf"/><rect x="0" y={cal.ys[i]} width={w} height={cal.ys[i+1]-cal.ys[i]} fill="none" stroke="#2dd4bf" strokeWidth="1.5" opacity=".75" vectorEffect="non-scaling-stroke"/></g>)}
    {editing&&!showTrace&&issueCursor>=0&&review.issues[issueCursor]&&<circle data-grid-issue-marker cx={review.issues[issueCursor].x} cy={review.issues[issueCursor].y} r={18/(fit*zoom)} fill="none" stroke="#f97316" strokeWidth="2" vectorEffect="non-scaling-stroke" style={{pointerEvents:'none'}}/>}
    {editing&&!originalTrace&&(daily?Array.from({length:columnCount},(_,i)=>[i,i+1,colTitle(i)]):groups).map(([a,b,label])=><text key={a} x={(cal.xs[a]+cal.xs[b])/2} y={-margin*.25} fill="#fff" fontSize={Math.max(9,w/180)} textAnchor="middle" style={{pointerEvents:'none'}}>{label}</text>)}
    {editing&&!originalTrace&&(daily?dailyRows:SHEET_ROWS).map((hour,i)=><text key={i} x={-margin*.15} y={(edgeLabels[i]+edgeLabels[i+1])/2} fill="#fff" fontSize={daily?Math.max(6,w/35):w/230} textAnchor="end" style={{pointerEvents:'none'}}>{daily?i+1:`${String(Math.floor(hour)).padStart(2,'0')}:${hour%1?'30':'00'}`}</text>)}
    {!editing&&(daily||!busy)&&quad?.map((p,i)=><g key={i} data-grid-corner={i} onPointerDown={e=>start(e,{kind:'corner',i})} style={{cursor:'move'}}><circle cx={p.x} cy={p.y} r={22/(fit*zoom)} fill="transparent"/><circle cx={p.x} cy={p.y} r={9/(fit*zoom)} fill="none" stroke={selectedCorner===i?'#f97316':'#0284c7'} strokeWidth="2.5" vectorEffect="non-scaling-stroke"/><circle data-grid-corner-point cx={p.x} cy={p.y} r={1.5/(fit*zoom)} fill="#f97316"/><text x={p.x+13/(fit*zoom)} y={p.y-12/(fit*zoom)} textAnchor="middle" fill="white" stroke="#0f172a" strokeWidth={2/(fit*zoom)} paintOrder="stroke" fontSize={12/(fit*zoom)} style={{pointerEvents:'none'}}>{i+1}</text></g>)}
   </svg>}
  </div>
  {!busy&&!showTrace&&magnifier&&<GridEdgeMagnifier focus={magnifier} imageSrc={cal?.uri||source?.uri} imageWidth={w} imageHeight={h} pose={editing?null:pose} lines={lines} screenScale={fit*zoom}/>}
  </div>
  <footer data-grid-footer className="max-h-[45dvh] overflow-y-auto shrink-0 p-3 border-t border-slate-700 space-y-2 bg-slate-950" style={{paddingBottom:'max(12px, env(safe-area-inset-bottom))'}}>
   {busy?<p role="status">{status||'फोटो और ग्रिड तैयार हो रहे हैं…'}</p>:<>
    {status&&<p className="text-xs text-amber-200">{status}</p>}
    {editing&&daily&&cal.alignment?.selectionKind==='daily-previous-present-auto'&&<p data-daily-auto-selection className="text-xs text-teal-200">ऑटो चयन: पिछली + वर्तमान के दोनों कॉलम। पहली और आखिरी मीटर reading तथा दशमलव फोटो से जाँचें।</p>}
    {editing&&cal.alignment?.kind==='printed-line-mesh'&&<p data-grid-detection className="text-xs text-slate-200">{cal.alignment.detectedLines+independentOuterCount}/{cal.alignment.totalLines||94} लाइनें पहचानीं।{independentOuterCount?` ${independentOuterCount} बाहरी किनारे पंक्ति के सिरों से सत्यापित।`:''}{unverifiedWeakCount?` ${unverifiedWeakCount} पीली सीमाएँ अस्पष्ट हैं; उन्हें फोटो से मिलाएँ।`:' हर अंक अपने खाने में है, यह जाँचें।'}</p>}
    {editing&&review.issues.length>0&&<div data-grid-review className="text-xs text-amber-200 flex flex-wrap items-center gap-2"><button data-grid-review-next className="rounded bg-amber-950 border border-amber-600 px-3 py-2" onClick={focusIssue}>⚠ {review.issues.length} जगह जाँचें →</button><span>{issueCursor>=0&&review.issues[issueCursor]?`${issueCursor+1}/${review.issues.length} · ${review.issues[issueCursor].reason}${review.issues[issueCursor].outer?' सुधारने के लिए “टेबल के कोने” खोलें।':''}`:'अस्पष्ट सीमा पर टैप करके सीधे पहुँचें।'}</span></div>}
    <details><summary className="text-xs cursor-pointer">{editing?'ज़रूरत हो तो लाइन ठीक करें':'चार कोने / फोटो का आकार ठीक करें'}</summary>
    <div className="flex gap-2 items-center text-xs">
     {editing?<><select aria-label="Grid line direction" className="bg-slate-700 rounded p-2" value={axis} onChange={e=>{setAxis(e.target.value);setLine(1)}}><option value="xs" disabled={columnCount===1}>कॉलम ↔</option><option value="ys">पंक्ति ↕</option></select><select aria-label="Selected grid line" className="min-w-0 flex-1 bg-slate-700 rounded p-2" value={line} onChange={e=>{const i=Number(e.target.value);setLine(i);focusPoint(axis==='xs'?cal.xs[i]:w/2,axis==='ys'?cal.ys[i]:h/2)}}>{cal[axis].slice(1,-1).map((_,i)=><option key={i+1} value={i+1}>{axis==='xs'?`${i+1} — ${colTitle(i+1)} की बाईं सीमा`:`${rowTitle(i+1)} से पहले`}</option>)}</select></>:<select aria-label="Selected table corner" className="min-w-0 flex-1 bg-slate-700 rounded p-2" value={selectedCorner} onChange={e=>{const i=e.target.value==='photo'?'photo':Number(e.target.value);setSelectedCorner(i);if(i!=='photo')focusPoint(quad[i].x,quad[i].y)}}><option value="photo">पूरी फोटो ↔ ↕</option>{corners.map((label,i)=><option key={i} value={i}>{i+1}. {label}</option>)}</select>}
     <div className="flex">{[[-1,0,'←'],[0,-1,'↑'],[0,1,'↓'],[1,0,'→']].map(([dx,dy,label])=><button key={label} aria-label={`Nudge grid ${label}`} className="px-3 py-2 bg-slate-700 border border-slate-600" disabled={showTrace||(!source&&!cal)||(editing&&(axis==='xs'?dx===0:dy===0))} onClick={()=>nudge(dx,dy)}>{label}</button>)}</div>
    </div>
    <button data-grid-snap-rule className="text-xs rounded bg-slate-700 px-3 py-2 min-h-[44px]" disabled={showTrace||(!source&&!cal)||(!editing&&selectedCorner==='photo')} onClick={snapSelected}>चुनी सीमा पास की छपी लाइन से मिलाएँ</button>
    {snapStatus&&<p role="status" className="text-xs text-slate-200">{snapStatus}</p>}
    {!editing&&<div className="flex items-center gap-2 text-xs"><span>जाल में फोटो का आकार</span><button aria-label="Shrink photo inside grid" className="bg-slate-700 rounded px-3 py-2" disabled={!source} onClick={()=>scalePhoto(1/1.05)}>−</button><span>{Math.round(pose.scale*100)}%</span><button aria-label="Enlarge photo inside grid" className="bg-slate-700 rounded px-3 py-2" disabled={!source} onClick={()=>scalePhoto(1.05)}>＋</button></div>}
    {editing&&cal.alignment?.mesh&&<button className="text-xs rounded bg-slate-700 px-3 py-2" data-grid-reset-lines onClick={()=>{setCal(c=>({...c,xs:[...c.alignment.mesh.xs],ys:c.dailyAlignment?.rowBoundaries?c.dailyAlignment.rowBoundaries.map(i=>c.alignment.mesh.ys[i]):[...c.alignment.mesh.ys]}));setError('');setIssueCursor(-1)}}>ऑटो ग्रिड वापस लाएँ</button>}
    </details>
    {editing&&needsPairCheck&&<p data-grid-pair-order className="text-xs text-amber-200">शीर्षक बाहर हैं। पहला मीटर ऊपर, पिछली बाएँ और वर्तमान दाएँ जाँचें।</p>}
    {editing&&review.requiresManualReview&&review.canConfirm&&<p data-grid-manual-review className="text-xs text-amber-200">{review.evidence.boundaryCount} चिह्नित सीमाएँ फोटो से मिलाएँ। अंक सही खानों में हों तो नीचे पुष्टि करें।</p>}
    {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
    <div data-grid-actions className="flex flex-wrap gap-2 text-xs">{!editing?<>{!daily&&<button className="bg-slate-700 rounded px-3 py-2" disabled={!source} onClick={()=>resetPhoto(false)}>पूरी logsheet का जाल</button>}<button className="bg-slate-700 rounded px-3 py-2" disabled={!source} onClick={()=>resetPhoto(true)}>{daily?'फोटो में सिर्फ दोनों reading कॉलम हैं':'फोटो में सिर्फ table है'}</button><button className="bg-teal-600 rounded px-4 py-3 font-bold ml-auto" disabled={!quad||!source||(daily&&!dailyBoundsChosen)} onClick={prepare}>लाइनें अपने-आप मिलाएँ →</button></>:<>{source&&<button data-grid-source-corners className="bg-slate-700 rounded px-3 py-2" onClick={()=>{releaseAlignment(resources.current);setCal(null);setCell(null);setShowTrace(false);if(daily){setZoom(1);setPan(true);focusPoint(source.w/2,source.h/2)}else resetView()}}>{daily?'← पूरी फोटो / कॉलम का चयन':'← टेबल के कोने'}</button>}<button type="button" data-grid-confirm className="bg-teal-600 rounded px-4 py-3 font-bold ml-auto" onClick={confirm}>{confirmLabel}</button></>}</div>
   </>}
  </footer>
  {cell&&<ErpGridCellReview cal={cal} cell={cell} paired={daily} title={daily?rowTitle(cell.row):`${rowTitle(cell.row)} · ${colTitle(cell.col)}`} onClose={()=>setCell(null)}/>}
 </div>;
}
