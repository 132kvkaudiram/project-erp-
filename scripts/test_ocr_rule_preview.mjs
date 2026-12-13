import assert from 'node:assert/strict';
import {lightenVerticalRulePreview} from '../src/lib/ocrRulePreview.js';

const width=220,height=180;
const make=()=>{const p=new Uint8ClampedArray(width*height*4);for(let i=0;i<p.length;i+=4)p.set([226,222,217,255],i);return p;};
const pixel=(p,x,y)=>p[(y*width+x)*4];
const set=(p,x,y,v)=>p.set([v,v,v,255],(y*width+x)*4);
const points={lineXs:[110],referenceBands:[{top:9,bottom:54},{top:126,bottom:171}],targetTop:62,targetBottom:118,radius:9};
const p=make();
for(let y=0;y<height;y++)for(let x=108;x<=112;x++)set(p,x,y,[170,120,95,120,170][x-108]);
// A dark pen crosses the vertical rule. The original and its darker
// crossing residual must survive and all off-rule pixels remain identical.
for(let y=82;y<89;y++)for(let x=92;x<=117;x++)set(p,x,y,32);
const backup=new Uint8ClampedArray(p),result=lightenVerticalRulePreview(p,width,height,points);
assert.deepEqual(p,backup,'the original evidence bytes are immutable');
assert.equal(result.lines.length,1);
assert(pixel(result.pixels,110,70)>175,'strong printed rule is materially lighter');
assert(pixel(result.pixels,110,85)<128,'intersecting darker pen remains discernible');
assert.equal(pixel(result.pixels,105,85),32,'off-rule pen bytes unchanged');
for(let y=0;y<height;y++)for(let x=0;x<width;x++){
 if(y<62||y>=118||x<108||x>112)assert.equal(pixel(result.pixels,x,y),pixel(p,x,y));
 else assert(pixel(result.pixels,x,y)>=pixel(p,x,y),'preview never paints new dark ink');
}
const noLine=make();for(let y=76;y<103;y++)set(noLine,110,y,34);
const refused=lightenVerticalRulePreview(noLine,width,height,points);
assert.equal(refused.lines.length,0,'isolated handwritten vertical stroke is not a printed line');assert.deepEqual(noLine,refused.pixels);
const shadow=make();for(let y=0;y<height;y++)for(let x=95;x<125;x++)set(shadow,x,y,100);
const shadowResult=lightenVerticalRulePreview(shadow,width,height,points);assert.equal(shadowResult.lines.length,0,'broad shadow is not attenuated as a rule');assert.deepEqual(shadowResult.pixels,shadow);
console.log('PASS printed-rule preview measures adjacent rows, preserves source/crossing ink and rejects isolated glyphs/shadows.');
