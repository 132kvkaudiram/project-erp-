import assert from 'node:assert/strict';
import {measureErpOuterEndpoints,refineErpOuterEndpoints,erpOuterBoundarySupported} from '../src/lib/erpOuterRuleEvidence.js';
import {assessGridReview} from '../src/lib/erpGridReview.js';

const w=1400,h=680,left=42,right=1358,top=62,bottom=622;
const fractions=Array.from({length:29},(_,i)=>i/28);
const quad=[{x:left,y:top},{x:right,y:top},{x:right,y:bottom},{x:left,y:bottom}];
function photo({extend=false,rowEnds=true}={}){
 const binary=new Uint8Array(w*h);
 for(let row=0;row<29;row++){
  if(!rowEnds&&row%2===0)continue;
  const y=top+row*20;
  for(let x=extend?0:left;x<=(extend?w-1:right);x++)binary[y*w+x]=1;
 }
 for(let col=1;col<64;col++)for(let y=top;y<=bottom;y++)binary[y*w+Math.round(left+(right-left)*col/64)]=1;
 return binary;
}
const binary=photo(),evidence=measureErpOuterEndpoints(binary,w,h,quad,fractions);
assert(evidence.left.supported&&evidence.right.supported);
assert.equal(evidence.left.matched,27);assert.equal(evidence.right.matched,27);
const clippedQuad=quad.map(p=>({...p,x:p.x===left?p.x+6:p.x}));
assert(!measureErpOuterEndpoints(binary,w,h,clippedQuad,fractions).left.supported,'Clipped edge is not accepted at the wrong point');
const refined=refineErpOuterEndpoints(binary,w,h,clippedQuad,fractions);
assert(refined.boundaryEvidence.left.supported);assert(Math.abs(refined.quad[0].x-left)<=2);
assert(!measureErpOuterEndpoints(photo({extend:true}),w,h,quad,fractions).left.supported,'An interior vertical coordinate has no endpoint evidence');
assert(!measureErpOuterEndpoints(photo({rowEnds:false}),w,h,quad,fractions).right.supported,'A few visible rows cannot support the outer boundary');

const xs=Array.from({length:65},(_,i)=>i*20),ys=Array.from({length:29},(_,i)=>i*20);
const columns=xs.map((_,i)=>({weak:i===0||i===64,confidence:i===0||i===64?.1:.96,coverage:i===0||i===64?0:.96}));
const cal={w:1280,h:560,xs,ys,alignment:{outerDetection:{edgeClipped:false,boundaryEvidence:evidence},mesh:{xs,ys,columns,templateColumns:true,columnRegistration:{support:.96},weakLines:[{axis:'xs',index:0,confidence:.1},{axis:'xs',index:64,confidence:.1}]}}};
assert(erpOuterBoundarySupported(cal.alignment,0)&&erpOuterBoundarySupported(cal.alignment,64));
assert.deepEqual(assessGridReview(cal,{enforceAuditRules:true}).warnings.map(i=>i.id),['column-template']);
cal.alignment.mesh.columnRegistration.support=.6;cal.alignment.mesh.weakColumnRegistration=true;
assert(!erpOuterBoundarySupported(cal.alignment,0));
assert(assessGridReview(cal,{enforceAuditRules:true}).errors.some(i=>i.id==='column-shift-suspected'));
cal.alignment.mesh.columnRegistration.support=.96;cal.alignment.mesh.weakColumnRegistration=false;
cal.alignment.outerDetection.edgeClipped=true;
assert(!erpOuterBoundarySupported(cal.alignment,0),'Source-image clipping always remains a review warning');
cal.alignment.outerDetection.edgeClipped=false;cal.alignment.mesh.columns[1].weak=true;
assert(!erpOuterBoundarySupported(cal.alignment,0),'Adjacent line support must independently agree');
console.log('PASS source row endpoints verify open outer rules, repair clipped crop, reject interior/insufficient endpoint candidates, and preserve weak/edge warnings otherwise.');
