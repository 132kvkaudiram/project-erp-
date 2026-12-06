import assert from 'node:assert/strict';
import {SHEET_COL_WEIGHTS,fitBoundaries,selectInitialGridColumns} from '../src/lib/offlineGrid.js';
import {columnDarkness,detectVerticalLines} from '../src/lib/erpStripScan.js';
const width=1848,expected=fitBoundaries([],width,SHEET_COL_WEIGHTS),noisy=[0,expected[5]+10,expected[19]-7,expected[34]+8,width],counts=new Uint32Array(width);
const fallback=selectInitialGridColumns(noisy,width,SHEET_COL_WEIGHTS,counts);
assert.equal(fallback.complete,false);
assert.equal(fallback.mode,'weighted-template');
assert.deepEqual(fallback.xs,expected,'unverified dark strokes must not pull a box boundary away from its known column position');
const photoRules=[1,10,18,19,28,58,59,60,61,62,63],photoX=[29,285,483,504,728,1596,1649,1717,1758,1786,1816];
for(let i=0;i<photoRules.length;i++)assert.ok(Math.abs(fallback.xs[photoRules[i]]-photoX[i])<=8,`printed-form boundary ${photoRules[i]} is aligned to the physical column guide`);
const printed=expected.map(Math.round),support=new Uint32Array(width);for(const x of printed)support[x]=100;
const exact=selectInitialGridColumns(printed,width,SHEET_COL_WEIGHTS,support);
assert.equal(exact.complete,true);
assert.equal(exact.mode,'observed-lattice');
assert.equal(exact.xs.length,65);
// Two-dimensional rule evidence supports a global translation/scale/perspective
// fit. Short pen strokes are deliberately added: they must not become rules.
const w=1848,h=543,base=fitBoundaries([],w,SHEET_COL_WEIGHTS);
const map=(u,q)=>u*(1+q)/(1+q*u);
function synthetic({left,right,q=0}){
 const bin=new Uint8Array(w*h),truth=base.map((x,i)=>i===0?0:i===base.length-1?w:left+(right-left)*map(x/w,q));
 for(let i=1;i<truth.length-1;i++){
  const x=Math.round(truth[i]);for(let dx=-1;dx<=1;dx++)for(let y=32;y<h-30;y++)if(y%127>2)bin[y*w+x+dx]=1;
 }
 // Short handwriting-like vertical marks have no long-rule support.
 for(const x of [154,294,447,558,830,883,1141,1522])for(let y=170;y<188;y++)bin[y*w+x]=1;
 return {bin,truth};
}
for(const [label,warp] of [
 ['shift', {left:30,right:w+30}],
 ['grow', {left:-20,right:w+20}],
 ['shrink', {left:38,right:w-38}],
 ['perspective', {left:0,right:w,q:-.055}],
]){
 const {bin,truth}=synthetic(warp),counts=columnDarkness(bin,w,h,[.06,.94]).counts,lines=detectVerticalLines(bin,w,h,{lineBandY:[.06,.94],darkRatio:.4});
 const fit=selectInitialGridColumns(lines,w,SHEET_COL_WEIGHTS,counts,bin);
 assert.ok(fit.mode.startsWith('global-rule-registration'),`${label}: got ${fit.mode}`);
 const errors=fit.xs.slice(1,-1).map((x,i)=>Math.abs(x-truth[i+1]));
 assert.ok(Math.max(...errors)<4,`${label}: global fit should keep every interior rule within 4px; max=${Math.max(...errors).toFixed(2)}`);
 assert.ok(fit.registration.support>=.6,`${label}: supported rules should clear the trust threshold`);
}
const blank=new Uint8Array(w*h),blankCounts=columnDarkness(blank,w,h,[.06,.94]).counts;
const noEvidence=selectInitialGridColumns([],w,SHEET_COL_WEIGHTS,blankCounts,blank);
assert.equal(noEvidence.mode,'weighted-template');
assert.deepEqual(noEvidence.xs,fitBoundaries([],w,SHEET_COL_WEIGHTS),'weak rule evidence must fall back to the full weighted template');
console.log('PASS noisy projection falls back safely; affine/projective registration recovers shifted, scaled and perspective-warped printed rules; low-support scan keeps weighted template.');
