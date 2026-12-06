// Perspective (keystone) correction for table detection.
//
// A logsheet photographed from an angle is not merely rotated: the phone's
// pitch/yaw makes the printed rules CONVERGE. Row rules near the top of the
// photo then run at a different angle from those near the bottom, and the
// column rules lean inwards on one side. A single rotation cannot level both,
// so narrow detector bands lose the outer rules.
//
// The printed rules themselves give the correction. The slope of one rule
// family is a linear function of position for any perspective view:
//    row rule through (cx, y):   dy/dx = a + b·y
//    column rule through (x,cy): dx/dy = c + d·x
// Strip-wise skew estimates fit these four numbers, four fitted rules bound a
// quadrilateral that is the image of a rectangle, and its homography yields a
// fronto-parallel copy for the ordinary detector. Pixels are only resampled;
// detected corners are mapped back to the original photo.

/** 3×3 homography (row-major, h[8]=1) mapping four src points onto four dst points. */
export function homography(src,dst){
 const A=[],B=[];
 for(let i=0;i<4;i++){
  const {x,y}=src[i],{x:u,y:v}=dst[i];
  A.push([x,y,1,0,0,0,-u*x,-u*y]);B.push(u);
  A.push([0,0,0,x,y,1,-v*x,-v*y]);B.push(v);
 }
 // Gaussian elimination with partial pivoting on the 8×8 system.
 for(let col=0;col<8;col++){
  let pivot=col;
  for(let r=col+1;r<8;r++)if(Math.abs(A[r][col])>Math.abs(A[pivot][col]))pivot=r;
  if(Math.abs(A[pivot][col])<1e-12)return null;
  [A[col],A[pivot]]=[A[pivot],A[col]];[B[col],B[pivot]]=[B[pivot],B[col]];
  for(let r=col+1;r<8;r++){
   const f=A[r][col]/A[col][col];if(!f)continue;
   for(let k=col;k<8;k++)A[r][k]-=f*A[col][k];
   B[r]-=f*B[col];
  }
 }
 const h=new Array(9).fill(0);h[8]=1;
 for(let r=7;r>=0;r--){
  let s=B[r];for(let k=r+1;k<8;k++)s-=A[r][k]*h[k];
  h[r]=s/A[r][r];
 }
 return h.every(Number.isFinite)?h:null;
}

export function applyHomography(h,p){
 const d=h[6]*p.x+h[7]*p.y+h[8];
 return {x:(h[0]*p.x+h[1]*p.y+h[2])/d,y:(h[3]*p.x+h[4]*p.y+h[5])/d};
}

export function invertHomography(h){
 const [a,b,c,d,e,f,g,i,j]=h;
 const A=e*j-f*i,B=-(d*j-f*g),C=d*i-e*g,det=a*A+b*B+c*C;
 if(Math.abs(det)<1e-14)return null;
 return [A,-(b*j-c*i),b*f-c*e,B,a*j-c*g,-(a*f-c*d),C,-(a*i-b*g),a*e-b*d].map(v=>v/det);
}

// Keep only pixels that lie on a long stroke running roughly along one rule
// family (the stroke may drift one pixel sideways per step, so rules tilted up
// to 45° survive). Digits, handwriting and the perpendicular rule family are
// short in that direction and drop out, which is what makes the weak column
// family of a wide, low table measurable at all.
export function ruleStrokePixels(binary,w,h,axis,minLength=Math.max(16,Math.min(60,Math.round(Math.max(w,h)/64)))){
 const fwd=new Uint8Array(w*h),back=new Uint8Array(w*h),keep=new Uint8Array(w*h);
 if(axis==='cols'){
  for(let y=0;y<h;y++)for(let x=0,i=y*w;x<w;x++,i++)if(binary[i]){
   const m=y?Math.max(fwd[i-w],x?fwd[i-w-1]:0,x<w-1?fwd[i-w+1]:0):0;fwd[i]=m<254?m+1:255;
  }
  for(let y=h-1;y>=0;y--)for(let x=0,i=y*w;x<w;x++,i++)if(binary[i]){
   const m=y<h-1?Math.max(back[i+w],x?back[i+w-1]:0,x<w-1?back[i+w+1]:0):0;back[i]=m<254?m+1:255;
  }
 }else{
  for(let x=0;x<w;x++)for(let y=0,i=x;y<h;y++,i+=w)if(binary[i]){
   const m=x?Math.max(fwd[i-1],y?fwd[i-1-w]:0,y<h-1?fwd[i-1+w]:0):0;fwd[i]=m<254?m+1:255;
  }
  for(let x=w-1;x>=0;x--)for(let y=0,i=x;y<h;y++,i+=w)if(binary[i]){
   const m=x<w-1?Math.max(back[i+1],y?back[i+1-w]:0,y<h-1?back[i+1+w]:0):0;back[i]=m<254?m+1:255;
  }
 }
 for(let i=0;i<keep.length;i++)if(fwd[i]+back[i]-1>=minLength)keep[i]=1;
 return keep;
}

// Two-parameter projection profile. Every rule of one family passes through
// the same vanishing point, so the rule that crosses the centre line at r has
// slope a0 + b·r. A point (u along the rule, v across it) therefore belongs to
//    r = (v - a0·u) / (1 + b·u)
// Printed rules pile up into tall narrow peaks of r only at the true (a0, b).
// b = 0 is the ordinary rotation-only profile of gridDeskew.js.
function familyProfile(binary,w,h,axis,maxDeg,maxSpreadDeg){
 const strokes=ruleStrokePixels(binary,w,h,axis);
 const stride=Math.max(1,Math.round(Math.max(w,h)/900)),us=[],vs=[];
 const cu=(axis==='rows'?w:h)/2/stride,extent=(axis==='rows'?h:w)/stride,cv=extent/2;
 for(let y=0;y<h;y+=stride)for(let x=0;x<w;x+=stride)if(strokes[y*w+x]){
  if(axis==='rows'){us.push(x/stride-cu);vs.push(y/stride)}else{us.push(y/stride-cu);vs.push(x/stride)}
 }
 const n=us.length;if(n<800)return null;
 const u=Float32Array.from(us),v=Float32Array.from(vs),size=Math.ceil(extent*3),offset=Math.ceil(extent),hist=new Int32Array(size);
 // ac = slope of the rule through the centre, so the two parameters are nearly independent.
 const score=(ac,b,step,scale)=>{
  const a0=ac-b*cv;hist.fill(0);
  for(let i=0;i<n;i+=step){const r=Math.round((v[i]-a0*u[i])/(1+b*u[i])*scale)+offset;if(r>=0&&r<size)hist[r]++}
  let s=0;for(let i=0;i<size;i++)s+=hist[i]*hist[i];return s;
 };
 const rad=Math.PI/180,bMax=Math.tan(maxSpreadDeg*rad)/extent;
 const coarse=Math.max(1,Math.round(n/4000)),fine=Math.max(1,Math.round(n/14000));
 // Coarse grid on a half-resolution profile: a corner drifts about two
 // (half-size) bins per step, so the true peak cannot fall between nodes.
 const bStep=Math.min(bMax/3,4/(cv*Math.max(cu,1))),nodes=[];
 for(let d=-maxDeg;d<=maxDeg+1e-9;d+=1){
  const ac=Math.tan(d*rad);
  for(let k=-Math.ceil(bMax/bStep);k<=Math.ceil(bMax/bStep);k++){
   const b=Math.max(-bMax,Math.min(bMax,k*bStep));nodes.push({ac,b,s:score(ac,b,coarse,.5)});
  }
 }
 nodes.sort((p,q)=>q.s-p.s);
 // Local refinement on the full-resolution profile; steps halve each pass.
 const refine=(start,withB)=>{
  let cur={ac:start.ac,b:start.b,s:score(start.ac,start.b,fine,1)},da=Math.tan(.5*rad),db=withB?bStep/2:0;
  for(let pass=0;pass<6;pass++,da/=2,db/=2){
   let improved=true,guard=0;
   while(improved&&guard++<5){
    improved=false;
    for(const [ka,kb] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){
     if(!withB&&kb)continue;
     const ac=cur.ac+ka*da,b=Math.max(-bMax,Math.min(bMax,cur.b+kb*db)),s=score(ac,b,fine,1);
     if(s>cur.s){cur={ac,b,s};improved=true}
    }
   }
  }
  return cur;
 };
 let persp=null;
 for(const node of nodes.slice(0,3)){const r=refine(node,true);if(!persp||r.s>persp.s)persp=r}
 // Best pure rotation, for comparison and as the fallback model of this family.
 const flat=[];let flatBest={ac:0,b:0,s:-1};
 for(let d=-maxDeg;d<=maxDeg+1e-9;d+=.5){const ac=Math.tan(d*rad),s=score(ac,0,fine,1);flat.push(s);if(s>flatBest.s)flatBest={ac,b:0,s}}
 const rot=refine(flatBest,false);
 const sorted=[...flat].sort((p,q)=>p-q),typical=sorted[Math.floor(sorted.length/2)]||1;
 const chosen=persp.s>=rot.s?persp:rot;
 return {a:chosen.ac-chosen.b*cv,b:chosen.b/stride,
  spreadDeg:Math.abs(Math.atan(chosen.ac+chosen.b*cv)-Math.atan(chosen.ac-chosen.b*cv))/rad,
  gain:rot.s>0?persp.s/rot.s:1,confidence:chosen.s/typical,flat:{a:rot.ac,b:0},points:n};
}

/**
 * Measure how the two rule families converge.
 * Returns {rows:{a,b},cols:{a,b},rowSpreadDeg,colSpreadDeg,significant} where
 *   row rule through (w/2, y):    dy/dx = rows.a + rows.b·y
 *   column rule through (x, h/2): dx/dy = cols.a + cols.b·x
 * `significant` is false for a flat (merely rotated or straight) photo, which
 * must keep using the existing, already verified rotation path unchanged.
 */
export function estimateRuleConvergence(binary,w,h,{maxDeg=16,maxSpreadDeg=30,minSpreadDeg=1.2,minGain=1.08,minConfidence=1.3}={}){
 const none={significant:false,rowSpreadDeg:0,colSpreadDeg:0,rowGain:1,colGain:1,rowConfidence:0,colConfidence:0};
 if(!binary||binary.length!==w*h||w<200||h<200)return none;
 const rows=familyProfile(binary,w,h,'rows',maxDeg,maxSpreadDeg),cols=familyProfile(binary,w,h,'cols',maxDeg,maxSpreadDeg);
 if(!rows||!cols)return {...none,reason:'rules-not-measured'};
 // A family converges only when the perspective profile is clearly sharper
 // than the best pure rotation; otherwise it is treated as parallel.
 const real=f=>f.confidence>=minConfidence&&f.gain>=minGain&&f.spreadDeg>=minSpreadDeg;
 const pick=f=>real(f)?{a:f.a,b:f.b}:f.flat;
 const usable=rows.confidence>=minConfidence&&cols.confidence>=minConfidence;
 return {rows:pick(rows),cols:pick(cols),rowSpreadDeg:real(rows)?rows.spreadDeg:0,colSpreadDeg:real(cols)?cols.spreadDeg:0,
  significant:usable&&(real(rows)||real(cols)),rowGain:rows.gain,colGain:cols.gain,rowConfidence:rows.confidence,colConfidence:cols.confidence};
}

// Intersection of a row rule (through (cx,y), slope s) with a column rule
// (through (x,cy), dx/dy = t).
function crossing(cx,cy,y,s,x,t){
 // row: Y = y + s·(X-cx); column: X = x + t·(Y-cy)
 const den=1-s*t;if(Math.abs(den)<1e-6)return null;
 const X=(x+t*(y-s*cx-cy))/den;
 return {x:X,y:y+s*(X-cx)};
}

/**
 * Build the fronto-parallel frame for a measured convergence.
 * Returns {h,inverse,w,h2,toSource,fromSource} or null when the geometry is
 * degenerate or would need an unreasonable enlargement.
 */
export function perspectiveFrame(w,h,convergence,{maxGrow=1.7}={}){
 const {rows,cols}=convergence||{};if(!rows||!cols)return null;
 const cx=w/2,cy=h/2,y1=h*.12,y2=h*.88,x1=w*.12,x2=w*.88;
 const sr=y=>rows.a+rows.b*y,sc=x=>cols.a+cols.b*x;
 const quad=[crossing(cx,cy,y1,sr(y1),x1,sc(x1)),crossing(cx,cy,y1,sr(y1),x2,sc(x2)),crossing(cx,cy,y2,sr(y2),x2,sc(x2)),crossing(cx,cy,y2,sr(y2),x1,sc(x1))];
 if(quad.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)))return null;
 const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 const rw=(dist(quad[0],quad[1])+dist(quad[3],quad[2]))/2,rh=(dist(quad[0],quad[3])+dist(quad[1],quad[2]))/2;
 if(rw<w*.3||rh<h*.3)return null;
 const rect=[{x:0,y:0},{x:rw,y:0},{x:rw,y:rh},{x:0,y:rh}];
 const first=homography(quad,rect);if(!first)return null;
 // Keep the whole photo: place the transformed photo corners inside the frame.
 const corners=[{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}].map(p=>applyHomography(first,p));
 const d=[{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}].map(p=>first[6]*p.x+first[7]*p.y+first[8]);
 if(d.some(v=>v<=.05)||new Set(d.map(v=>Math.sign(v))).size>1)return null; // horizon inside the photo
 const minX=Math.min(...corners.map(p=>p.x)),minY=Math.min(...corners.map(p=>p.y));
 const ow=Math.ceil(Math.max(...corners.map(p=>p.x))-minX),oh=Math.ceil(Math.max(...corners.map(p=>p.y))-minY);
 if(ow>w*maxGrow||oh>h*maxGrow||ow<w*.5||oh<h*.5)return null;
 const forward=homography(quad,rect.map(p=>({x:p.x-minX,y:p.y-minY}))),inverse=forward&&invertHomography(forward);
 if(!forward||!inverse)return null;
 return {forward,inverse,w:ow,h:oh,sourceW:w,sourceH:h,
  toSource:p=>applyHomography(inverse,p),fromSource:p=>applyHomography(forward,p)};
}

/** Bilinear resample of the grey photo into the frame; outside pixels are masked. */
export function warpGrayToFrame(gray,w,h,frame){
 const {inverse:m,w:ow,h:oh}=frame,out=new Uint8ClampedArray(ow*oh),outside=new Uint8Array(ow*oh);
 let mean=0;for(let i=0;i<gray.length;i+=7)mean+=gray[i];mean/=Math.ceil(gray.length/7);
 for(let y=0;y<oh;y++){
  // Incremental numerators/denominator along the scan line.
  let nx=m[1]*y+m[2],ny=m[4]*y+m[5],nd=m[7]*y+m[8];
  for(let x=0;x<ow;x++,nx+=m[0],ny+=m[3],nd+=m[6]){
   const sx=nx/nd,sy=ny/nd,x0=Math.floor(sx),y0=Math.floor(sy),o=y*ow+x;
   if(!(x0>=0&&y0>=0&&x0<w-1&&y0<h-1)){out[o]=mean;outside[o]=1;continue}
   const fx=sx-x0,fy=sy-y0,i=y0*w+x0;
   out[o]=gray[i]*(1-fx)*(1-fy)+gray[i+1]*fx*(1-fy)+gray[i+w]*(1-fx)*fy+gray[i+w+1]*fx*fy;
  }
 }
 return {gray:out,outside};
}

/**
 * Run `run(binary,w,h,gray,frame)` on a perspective-corrected copy when the
 * rules measurably converge; otherwise (or when that attempt fails) run it on
 * the photo as taken. `run` receives frame=null for the unmodified photo.
 * A corrected result has its quad mapped back and carries `perspective`.
 */
export function detectWithPerspective(run,binary,w,h,{gray,threshold,convergence}={}){
 const direct=()=>run(binary,w,h,gray,null);
 if(!gray||!threshold||gray.length!==w*h)return direct();
 const measured=convergence||estimateRuleConvergence(binary,w,h);
 if(!measured.significant)return direct();
 const frame=perspectiveFrame(w,h,measured);
 if(!frame)return direct();
 const warped=warpGrayToFrame(gray,w,h,frame),flat=threshold(warped.gray,frame.w,frame.h);
 for(let i=0;i<flat.length;i++)if(warped.outside[i])flat[i]=0;
 const found=run(flat,frame.w,frame.h,warped.gray,frame);
 if(!found?.ok){
  const fallback=direct();
  return fallback.ok?fallback:{...fallback,perspectiveTried:true};
 }
 const points=found.quad.map(frame.toSource);
 const edgeClipped=!!found.edgeClipped||points.some(p=>p.x<4||p.y<4||p.x>w-5||p.y>h-5);
 const mapped={...found,quad:points.map(p=>({x:Math.max(0,Math.min(w,p.x)),y:Math.max(0,Math.min(h,p.y))})),edgeClipped,
  method:`${found.method}+perspective`,
  perspective:{rowSpreadDeg:Math.round(measured.rowSpreadDeg*10)/10,colSpreadDeg:Math.round(measured.colSpreadDeg*10)/10}};
 if(found.tableQuad)mapped.tableQuad=found.tableQuad.map(frame.toSource);
 if(!edgeClipped)return mapped;
 const fallback=direct();
 return fallback.ok&&!fallback.edgeClipped?fallback:mapped;
}

