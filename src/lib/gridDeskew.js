// Estimate the tilt of long printed rules and rotate a binary image upright.
// Table detectors project ink inside narrow bands; at a few degrees of tilt a
// rule drifts across neighbouring rows inside one band and the periodic rule
// pattern disappears. Pixels are only moved, never invented: the caller maps
// the detected corners back to the original photo.

// Projection-profile sharpness: printed rules give tall narrow peaks only at
// their true angle. Handwriting and vertical rules give a broad, flat profile.
export function estimateRuleSkew(binary,w,h,{maxDeg=16,axis='rows'}={}){
 if(!binary||binary.length!==w*h)return {deg:0,confidence:0};
 const stride=Math.max(1,Math.round(Math.max(w,h)/900)),xs=[],ys=[];
 for(let y=0;y<h;y+=stride)for(let x=0;x<w;x+=stride)if(binary[y*w+x]){
  // For column rules swap the roles; the same profile then measures x-drift.
  if(axis==='rows'){xs.push(x/stride);ys.push(y/stride)}else{xs.push(y/stride);ys.push(x/stride)}
 }
 const n=xs.length;if(n<500)return {deg:0,confidence:0};
 const span=Math.ceil(Math.max(w,h)/stride),size=span*3,offset=span,hist=new Int32Array(size);
 const score=deg=>{
  const t=Math.tan(deg*Math.PI/180);hist.fill(0);
  for(let i=0;i<n;i++){const r=Math.round(ys[i]-xs[i]*t)+offset;if(r>=0&&r<size)hist[r]++}
  let s=0;for(let i=0;i<size;i++)s+=hist[i]*hist[i];return s;
 };
 let best=0,bestScore=-1;const coarse=[];
 const angleStep=maxDeg>16?1:.5;
 for(let d=-maxDeg;d<=maxDeg+1e-9;d+=angleStep){const s=score(d);coarse.push(s);if(s>bestScore){bestScore=s;best=d}}
 let fine=best;
 for(let d=best-angleStep;d<=best+angleStep+1e-9;d+=.05){const s=score(d);if(s>bestScore){bestScore=s;fine=d}}
 // Sharpness relative to the typical angle: a flat curve means no rule family.
 const sorted=[...coarse].sort((a,b)=>a-b),typical=sorted[Math.floor(sorted.length/2)]||1;
 return {deg:Math.round(fine*100)/100,confidence:bestScore/typical};
}

// Rotate by -deg into an expanded canvas so no ink is clipped. Nearest
// neighbour keeps the image binary; maps convert points both ways.
export function rotateBinary(binary,w,h,deg){
 const a=-deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 const ow=Math.ceil(Math.abs(w*c)+Math.abs(h*s)),oh=Math.ceil(Math.abs(w*s)+Math.abs(h*c));
 const cx=w/2,cy=h/2,ox=ow/2,oy=oh/2,out=new Uint8Array(ow*oh);
 for(let y=0;y<oh;y++){
  const dy=y-oy;
  for(let x=0;x<ow;x++){
   const dx=x-ox,sx=Math.round(cx+dx*c+dy*s),sy=Math.round(cy-dx*s+dy*c);
   if(sx>=0&&sy>=0&&sx<w&&sy<h)out[y*ow+x]=binary[sy*w+sx];
  }
 }
 const toSource=p=>{const dx=p.x-ox,dy=p.y-oy;return {x:cx+dx*c+dy*s,y:cy-dx*s+dy*c}};
 const fromSource=p=>{const dx=p.x-cx,dy=p.y-cy;return {x:ox+dx*c-dy*s,y:oy+dx*s+dy*c}};
 return {binary:out,w:ow,h:oh,toSource,fromSource};
}

// Bilinear rotation of the grey photo keeps thin printed rules continuous;
// rotating an already binarised image breaks 1-2 px rules into stair steps.
// Outside-photo corners are masked after thresholding so the new canvas edge
// can never become a printed rule.
export function rotateGrayToBinary(gray,w,h,deg,threshold){
 const a=-deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 const ow=Math.ceil(Math.abs(w*c)+Math.abs(h*s)),oh=Math.ceil(Math.abs(w*s)+Math.abs(h*c));
 const cx=w/2,cy=h/2,ox=ow/2,oy=oh/2,out=new Uint8ClampedArray(ow*oh),outside=new Uint8Array(ow*oh);
 let mean=0;for(let i=0;i<gray.length;i+=7)mean+=gray[i];mean/=Math.ceil(gray.length/7);
 for(let y=0;y<oh;y++){
  const dy=y-oy;
  for(let x=0;x<ow;x++){
   const dx=x-ox,sx=cx+dx*c+dy*s,sy=cy-dx*s+dy*c,x0=Math.floor(sx),y0=Math.floor(sy),o=y*ow+x;
   if(x0<0||y0<0||x0>=w-1||y0>=h-1){out[o]=mean;outside[o]=1;continue}
   const fx=sx-x0,fy=sy-y0,i=y0*w+x0;
   out[o]=gray[i]*(1-fx)*(1-fy)+gray[i+1]*fx*(1-fy)+gray[i+w]*(1-fx)*fy+gray[i+w+1]*fx*fy;
  }
 }
 const binary=threshold(out,ow,oh);
 for(let i=0;i<binary.length;i++)if(outside[i])binary[i]=0;
 const toSource=p=>{const dx=p.x-ox,dy=p.y-oy;return {x:cx+dx*c+dy*s,y:cy-dx*s+dy*c}};
 const fromSource=p=>{const dx=p.x-cx,dy=p.y-cy;return {x:ox+dx*c-dy*s,y:oy+dx*s+dy*c}};
 return {binary,w:ow,h:oh,toSource,fromSource};
}

// Run a detector on the upright image when the sheet is tilted, then map its
// quad back. The upright attempt is preferred for real tilt; the original
// attempt remains as a fallback and for nearly straight photos.
// The skew estimate is a few tenths of a degree from the angle at which the
// rule chains line up best, so nearby angles are tried before giving up.
export function detectWithDeskew(detect,binary,w,h,{minDeg=1.2,maxDeg=16,extendedMaxDeg=0,mapResult,gray,threshold,offsets=[0,.35,-.35]}={}){
 const skew=estimateRuleSkew(binary,w,h,{maxDeg});
 const direct=()=>({...detect(binary,w,h,null),skewDeg:0,measuredSkewDeg:skew.deg});
 let lastReason;
 const trySkew=(estimate,extended=false)=>{
  if(Math.abs(estimate.deg)<minDeg||Math.abs(estimate.deg)>(extended?extendedMaxDeg:maxDeg)+.5||estimate.confidence<(extended?1.22:1.15))return null;
  let clippedFallback=null;
  for(const offset of offsets){
   const deg=estimate.deg+offset;
   const r=gray&&threshold&&gray.length===w*h?rotateGrayToBinary(gray,w,h,deg,threshold):rotateBinary(binary,w,h,deg);
   const upright=detect(r.binary,r.w,r.h,{...r,sourceW:w,sourceH:h,extended});
   if(!upright?.ok){lastReason=upright?.reason;continue;}
   const points=upright.quad.map(r.toSource);
   const quad=points.map(p=>({x:Math.max(0,Math.min(w,p.x)),y:Math.max(0,Math.min(h,p.y))}));
   const edgeClipped=!!upright.edgeClipped||points.some(p=>p.x<4||p.y<4||p.x>w-5||p.y>h-5);
   const mapped={...upright,quad,skewDeg:deg,measuredSkewDeg:estimate.deg,method:`${upright.method}+deskew`,edgeClipped};
   if(upright.tableQuad)mapped.tableQuad=upright.tableQuad.map(r.toSource);
   const result=mapResult?mapResult(mapped,r):mapped;
   if(!edgeClipped)return result;
   clippedFallback ||= result;
  }
  return clippedFallback;
 };
 const tilted=trySkew(skew);
 if(tilted&&!tilted.edgeClipped)return tilted;
 const fallback=direct();
 if(fallback.ok&&!fallback.edgeClipped)return fallback;
 if(extendedMaxDeg>maxDeg){
  const estimate=estimateRuleSkew(binary,w,h,{maxDeg:extendedMaxDeg});
  if(Math.abs(estimate.deg)>maxDeg-.5){
   const wide=trySkew(estimate,true);
   if(wide&&!wide.edgeClipped)return wide;
  }
 }
 return tilted||fallback.ok&&fallback||{...fallback,reason:lastReason||fallback.reason};
}

// Normalised {x,y,w,h} boxes from the source photo into the upright frame.
// The rotated box is replaced by its bounding box, which only widens a hint.
export function boxToUpright(box,frame){
 if(!box||!frame)return box;
 const pts=[[box.x,box.y],[box.x+box.w,box.y],[box.x+box.w,box.y+box.h],[box.x,box.y+box.h]].map(([x,y])=>frame.fromSource({x:x*frame.sourceW,y:y*frame.sourceH}));
 const x0=Math.max(0,Math.min(...pts.map(p=>p.x))/frame.w),y0=Math.max(0,Math.min(...pts.map(p=>p.y))/frame.h);
 const x1=Math.min(1,Math.max(...pts.map(p=>p.x))/frame.w),y1=Math.min(1,Math.max(...pts.map(p=>p.y))/frame.h);
 return {x:x0,y:y0,w:Math.max(0,x1-x0),h:Math.max(0,y1-y0)};
}
