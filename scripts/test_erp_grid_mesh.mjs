import assert from 'node:assert/strict';
import {detectGridMesh,meshCellCorners,meshLinePoints,meshCellPoint,validCurvedGridMesh,validGridMesh,rectifyMeshCanvas,measuredColumnOffset} from '../src/lib/erpGridMesh.js';
const pattern=Array.from({length:64},(_,i)=>i===59?2.35:i===58?1.83:i===60?1.42:i>=10&&i<13?.8:1);
assert.equal(measuredColumnOffset(pattern,pattern),0);
assert.equal(measuredColumnOffset(pattern.map((_,i)=>pattern[i+1]||1),pattern),1);
assert.equal(measuredColumnOffset(pattern.map(()=>null),pattern),0);

const w=420,h=280,xs=[0,70,140,210,280,350,w],ys=[0,40,80,120,160,200,240,h];
const near=(a,b,tolerance=2.5)=>assert(Math.abs(a-b)<=tolerance,`${a} differs from ${b} by more than ${tolerance}`);
function blank(){return new Uint8Array(w*h);}
function ink(binary,x,y){x=Math.round(x);y=Math.round(y);if(x>=0&&x<w&&y>=0&&y<h)binary[y*w+x]=1;}
function grid({curved=false,missing=null,decoys=false}={}){
 const binary=blank();
 const vertical=(x,y)=>x===0?0:x===w?w-1:x+ (curved?7*Math.sin(Math.PI*y/h)+4*(y/h-.5):0);
 const horizontal=(y,x)=>y===0?0:y===h?h-1:y+ (curved?5*Math.sin(Math.PI*x/w)-4*(x/w-.5):0);
 for(let i=0;i<xs.length;i++)if(missing!=='x'+i)for(let y=0;y<h;y++){const x=vertical(xs[i],y);ink(binary,x,y);ink(binary,x+1,y);}
 for(let i=0;i<ys.length;i++)if(missing!=='y'+i)for(let x=0;x<w;x++){const y=horizontal(ys[i],x);ink(binary,x,y);ink(binary,x,y+1);}
 if(decoys)for(let row=0;row<ys.length-1;row++)for(let col=0;col<xs.length-1;col++){
  const x=xs[col]+20,y=ys[row]+15;
  for(let n=0;n<11;n++){ink(binary,x+n,y);ink(binary,x,y+n);ink(binary,x+10,y+n);}
 }
 return {binary,vertical,horizontal};
}

// Faint continuous print can supply evidence. Blank paper and a single
// lighting step must still be reported as a missing border.
const lost=grid({missing:'x2'}).binary;
for(const [support,weak] of [[.74,true],[.75,false],[null,false]]){
 const cal={binary:lost,w,h,xs,ys,columnDetection:'global-rule-registration',columnRegistration:{support}};
 const result=await detectGridMesh(cal);
 assert(result.templateColumns&&result.reviewRequired);
 assert.equal(result.weakColumnRegistration,weak);
 assert.equal(result.columnRegistration.support,support);
 assert.equal(result.columnDetection,cal.columnDetection);
}
const gray=Uint8Array.from(lost,v=>v?50:180);
for(let y=0;y<h;y++)gray[y*w+xs[2]]=171;
const faded=await detectGridMesh({binary:lost,w,h,xs,ys},{stabilizeRules:true,gray});
assert(!faded.columns[2].weak);
const shadow=Uint8Array.from(lost,(v,i)=>v?50:i%w<xs[2]?160:180);
const shadowMesh=await detectGridMesh({binary:lost,w,h,xs,ys},{stabilizeRules:true,gray:shadow});
assert(shadowMesh.columns[2].weak);
// Both axes bend and slope; a shared intersection identifies the same cell.
const bent=grid({curved:true,decoys:true});let progress=0;
const mesh=await detectGridMesh({binary:bent.binary,w,h,xs,ys},{onProgress:n=>progress=n});
assert(validGridMesh(mesh));assert.equal(progress,xs.length+ys.length);assert.equal(mesh.reviewRequired,false);
assert.equal(meshLinePoints(mesh,'xs',2),mesh.columns[2].points);
for(let r=1;r<ys.length-1;r++)for(let c=1;c<xs.length-1;c++){
 const p=mesh.nodes[r][c];near(p.x,bent.vertical(xs[c],p.y));near(p.y,bent.horizontal(ys[r],p.x));
 const q=meshCellCorners(mesh,c-1,r-1);assert.equal(q[2],p);assert.equal(meshCellCorners(mesh,c,r)[0],p);
}
assert(mesh.columns[2].points.some(p=>Math.abs(p.x-xs[2])>4));assert(mesh.rows[2].points.some(p=>Math.abs(p.y-ys[2])>3));
const stable=await detectGridMesh({binary:bent.binary,w,h,xs,ys},{stabilizeRules:true});
assert(validCurvedGridMesh(stable));
function jitter(lines,coordinate){
 let total=0;
 for(const rule of lines.slice(1,-1)){
  const p=rule.points;
  for(let i=2;i<p.length-2;i++)total+=Math.abs(p[i-1][coordinate]-2*p[i][coordinate]+p[i+1][coordinate]);
 }
 return total;
}
for(const [family,coordinate] of [['rows','y'],['columns','x']]){
 assert(jitter(stable[family],coordinate)<jitter(mesh[family],coordinate));
 for(const [index,line] of stable[family].entries())if(index&&index<stable[family].length-1){
  for(const p of line.points){
   const actual=family==='rows'?bent.horizontal(ys[index],p.x):bent.vertical(xs[index],p.y);
   near(p[coordinate],actual,2);
  }
 }
}

// Missing print cannot become a short handwritten digit or shift later IDs.
const absent=grid({missing:'x3',decoys:true}),weak=await detectGridMesh({binary:absent.binary,w,h,xs,ys});
assert(weak.reviewRequired);assert(weak.weakLines.some(l=>l.axis==='xs'&&l.index===3));
assert(weak.columns[3].points.every(p=>p.x===xs[3]));near(weak.nodes[3][4].x,xs[4]);
const noLines=await detectGridMesh({binary:blank(),w,h,xs,ys});
assert.equal(noLines.weakLines.length,xs.length+ys.length);assert.deepEqual(noLines.nodes[2][2],{x:140,y:80});

// Complete strongly printed axes repair a rough prior lattice globally.
const plain=grid(),rough=[0,85,126,224,270,360,w];
const recovered=await detectGridMesh({binary:plain.binary,w,h,xs:rough,ys});
assert.equal(recovered.seedRecovery.columns,true);for(let c=1;c<xs.length-1;c++)near(recovered.nodes[3][c].x,xs[c]);

// Full-height projection loses slanted rules. Two complete narrow-band
// families recover the ordered lattice; missing print still cannot invent IDs.
const slanted=blank();
for(const x of xs.slice(1,-1))for(let y=0;y<h;y++)for(let dx=-1;dx<=1;dx++)ink(slanted,x+18*(y/h-.5)+dx,y);
for(const y of ys)for(let x=0;x<w;x++)ink(slanted,x,Math.min(h-1,y));
const bandRecovered=await detectGridMesh({binary:slanted,w,h,xs:rough,ys});
assert.equal(bandRecovered.seedRecovery.columns,true);
for(let c=1;c<xs.length-1;c++)near(bandRecovered.nodes[3][c].x,xs[c]+18*(bandRecovered.nodes[3][c].y/h-.5));
const unequal=blank(),unequalSeeds=[0,100,130,210,280,350,w];
for(const x of [78,130,210,350])for(let y=0;y<h;y++)ink(unequal,x,y);
for(const y of ys)for(let x=0;x<w;x++)ink(unequal,x,Math.min(h-1,y));
const asymmetric=await detectGridMesh({binary:unequal,w,h,xs:unequalSeeds,ys});
assert.equal(asymmetric.seedRecovery.columns,false);near(asymmetric.nodes[3][1].x,78);
assert(asymmetric.columns[4].weak,'Missing rule must stay unresolved');

// Broken portions retain a continuous supported rule and never cross neighbours.
const broken=grid({curved:true});for(let y=110;y<118;y++)for(let x=0;x<w;x++)broken.binary[y*w+x]=0;
const joined=await detectGridMesh({binary:broken.binary,w,h,xs,ys});assert(validGridMesh(joined));assert(!joined.columns[2].weak);
// The dilated tracer has a score plateau around print. Border coordinates must
// settle on the centre of the real two-pixel rule, not the plateau's first edge.
const centred=await detectGridMesh({binary:plain.binary,w,h,xs,ys});
for(const c of [1,2,3,4,5])for(const p of centred.columns[c].points)if(p.y>12&&p.y<h-12)near(p.x,xs[c]+.5,.15);
for(const r of [1,2,3,4,5,6])for(const p of centred.rows[r].points)if(p.x>12&&p.x<w-12)near(p.y,ys[r]+.5,.15);
assert.equal(centred.uncertainSegments.length,0,'A clearly printed lattice must not demand gap review');

// A curved rule interrupted for almost two row heights remains the same rule.
// Short handwritten strokes inside that gap must not become a trusted border.
const interrupted=grid({curved:true,decoys:true});
for(let y=90;y<166;y++)for(let x=Math.round(interrupted.vertical(xs[3],y))-2;x<=Math.round(interrupted.vertical(xs[3],y))+3;x++)interrupted.binary[y*w+x]=0;
for(let y=113;y<131;y++){const x=interrupted.vertical(xs[3],y)+11;ink(interrupted.binary,x,y);ink(interrupted.binary,x+1,y);}
for(let dx=0;dx<11;dx++){ink(interrupted.binary,interrupted.vertical(xs[3],113)+dx,113);ink(interrupted.binary,interrupted.vertical(xs[3],130)+dx,130);}
const bridged=await detectGridMesh({binary:interrupted.binary,w,h,xs,ys});
assert(validCurvedGridMesh(bridged));assert(!bridged.columns[3].weak,'Most of the rule is still printed');
assert(bridged.reviewRequired,'An average confidence must not hide a long unsupported interval');
const missingSpan=bridged.uncertainSegments.find(s=>s.axis==='xs'&&s.index===3&&s.from<115&&s.to>142);
assert(missingSpan,'Uncertain span must identify the actual interrupted column and affected rows');
assert.equal(missingSpan.reason,'interrupted-rule');
for(const p of bridged.columns[3].points)if(p.y>=90&&p.y<=166)near(p.x,interrupted.vertical(xs[3],p.y)+.5,2.1);
for(let r=1;r<ys.length-1;r++){near(bridged.nodes[r][2].x,interrupted.vertical(xs[2],bridged.nodes[r][2].y)+.5,1.2);near(bridged.nodes[r][4].x,interrupted.vertical(xs[4],bridged.nodes[r][4].y)+.5,1.2);}
// The identical rule-gap detection must work for horizontal borders as well.
const rotateBinary=(binary,width,height)=>{const out=new Uint8Array(binary.length);for(let y=0;y<height;y++)for(let x=0;x<width;x++)out[x*height+y]=binary[y*width+x];return out;};
const horizontalGap=await detectGridMesh({binary:rotateBinary(interrupted.binary,w,h),w:h,h:w,xs:ys,ys:xs});
assert(horizontalGap.uncertainSegments.some(s=>s.axis==='ys'&&s.index===3&&s.from<115&&s.to>142));
for(let n=0;n<bridged.columns[3].points.length;n++)near(horizontalGap.rows[3].points[n].y,bridged.columns[3].points[n].x,.001);
const folded=structuredClone(mesh);folded.nodes[3][3]={...folded.nodes[3][2]};assert(!validGridMesh(folded));
await assert.rejects(detectGridMesh({binary:plain.binary,w,h,xs:[0,90,80,w],ys}),/क्रम/);
const controller=new AbortController();controller.abort();
await assert.rejects(detectGridMesh({binary:plain.binary,w,h,xs,ys},{signal:controller.signal}),{name:'AbortError'});
const mid=new AbortController();await assert.rejects(detectGridMesh({binary:plain.binary,w,h,xs,ys},{signal:mid.signal,onProgress:n=>{if(n===3)mid.abort();}}),{name:'AbortError'});

// Pixel-level identity and row/column colour ownership after local flattening.
const pixels=new Uint8ClampedArray(w*h*4);
for(let y=0;y<h;y++)for(let x=0;x<w;x++)pixels.set([Math.floor(x/70)*35,Math.floor(y/40)*30,(x+y)%255,255],(y*w+x)*4);
globalThis.document={createElement:()=>{const canvas={width:0,height:0,output:null};canvas.getContext=()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:o=>canvas.output=o.data});return canvas;}};
const source={width:w,height:h,getContext:()=>({getImageData:()=>({data:pixels})})};
const flat=await rectifyMeshCanvas(source,noLines);assert.deepEqual(flat.output,pixels);
const bentPixels=new Uint8ClampedArray(w*h*4);
// Colour each mesh polygon; the central crop of each target box must stay in it.
const inside=(q,x,y)=>q.every((a,i)=>{const b=q[(i+1)%4];return (b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x)>=0;});
for(let r=0;r<ys.length-1;r++)for(let c=0;c<xs.length-1;c++){
 const q=meshCellCorners(mesh,c,r),minX=Math.max(0,Math.floor(Math.min(...q.map(p=>p.x)))),maxX=Math.min(w-1,Math.ceil(Math.max(...q.map(p=>p.x)))),minY=Math.max(0,Math.floor(Math.min(...q.map(p=>p.y)))),maxY=Math.min(h-1,Math.ceil(Math.max(...q.map(p=>p.y))));
 for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++)if(inside(q,x+.5,y+.5))bentPixels.set([30+c*30,30+r*25,100,255],(y*w+x)*4);
}
const corrected=await rectifyMeshCanvas({...source,getContext:()=>({getImageData:()=>({data:bentPixels})})},mesh);
for(let r=0;r<ys.length-1;r++)for(let c=0;c<xs.length-1;c++)for(let y=ys[r]+3;y<ys[r+1]-3;y+=5)for(let x=xs[c]+3;x<xs[c+1]-3;x+=5){
 const at=(y*w+x)*4;assert.equal(corrected.output[at],30+c*30);assert.equal(corrected.output[at+1],30+r*25);
}
await assert.rejects(rectifyMeshCanvas(source,noLines,{signal:controller.signal}),{name:'AbortError'});
await assert.rejects(rectifyMeshCanvas(source,folded),/आकार/);
// Regression: corners stay perfectly aligned but rules bow WITHIN each cell.
// The former four-corner warp sampled the preceding row in the top eight pixels.
const bowed=structuredClone(noLines);
const bow=x=>8*Math.sin(Math.PI*(x%70)/70)**2;
bowed.rows=ys.map((y,r)=>({points:Array.from({length:w+1},(_,x)=>({x,y:y+(r&&r<ys.length-1?bow(x):0)}))}));
assert(validCurvedGridMesh(bowed));
near(meshCellPoint(bowed,1,1,.5,0).y,48,.001);
near(meshCellPoint(bowed,1,1,.5,1).y,88,.001);
for(let t=0;t<=1;t+=.1)assert.deepEqual(meshCellPoint(bowed,1,1,t,1),meshCellPoint(bowed,1,2,t,0));
const bowedPixels=new Uint8ClampedArray(w*h*4);
for(let y=0;y<h;y++)for(let x=0;x<w;x++){
 let r=0;while(r<ys.length-2&&y+.5>=ys[r+1]+bow(x+.5))r++;
 bowedPixels.set([30+r*30,70,90,255],(y*w+x)*4);
}
const curvedOutput=await rectifyMeshCanvas({...source,getContext:()=>({getImageData:()=>({data:bowedPixels})})},bowed);
for(let r=0;r<ys.length-1;r++)for(let c=0;c<xs.length-1;c++)for(const dx of [20,35,50])for(const dy of [2,3,36,37]){
 const x=xs[c]+dx,y=ys[r]+dy;assert.equal(curvedOutput.output[(y*w+x)*4],30+r*30,`edge ink belongs to row ${r} at ${x},${y}`);
}
// The same within-cell bow must be respected vertically, not just by rows.
const swap=p=>({x:p.y,y:p.x}),transposed={...bowed,w:h,h:w,xs:ys,ys:xs,
 nodes:xs.map((_,c)=>ys.map((_,r)=>swap(bowed.nodes[r][c]))),
 columns:bowed.rows.map(l=>({...l,points:l.points.map(swap)})),rows:bowed.columns.map(l=>({...l,points:l.points.map(swap)}))};
const transposedPixels=new Uint8ClampedArray(bowedPixels.length);
for(let y=0;y<h;y++)for(let x=0;x<w;x++)transposedPixels.set(bowedPixels.subarray((y*w+x)*4,(y*w+x)*4+4),(x*h+y)*4);
const verticalOutput=await rectifyMeshCanvas({width:h,height:w,getContext:()=>({getImageData:()=>({data:transposedPixels})})},transposed);
for(let y=0;y<h;y++)for(let x=0;x<w;x++)assert.equal(verticalOutput.output[(x*h+y)*4],curvedOutput.output[(y*w+x)*4]);
// Corners alone look valid; a curved edge crossing its neighbour is rejected.
const localFold=structuredClone(bowed);localFold.rows[1].points[35].y=130;
assert(validGridMesh(localFold));assert(!validCurvedGridMesh(localFold));
await assert.rejects(rectifyMeshCanvas(source,localFold),/टेढ़ी/);
console.log('PASS mesh: both-axis curves/slopes, shared intersections, missing/broken rules, digit decoys, global lattice recovery, noncrossing, cancellation, identity pixels and no neighbouring cell colour in crops.');
console.log('PASS curved-edge regression: inside-cell bows, shared curved boundaries, preserved top/bottom row ink and local fold rejection.');
console.log('PASS precision: subpixel print centring on both axes, long interrupted curves bridged without following handwriting, affected-span review and unchanged adjacent cell IDs.');
