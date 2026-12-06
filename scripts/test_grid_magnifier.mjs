import assert from 'node:assert/strict';
import {gridMagnifierView} from '../src/lib/gridMagnifier.js';
for(const scale of [.05,1,2,10])for(const p of [{x:0,y:0},{x:4000,y:3000},{x:111.5,y:32.25}]){
 const view=gridMagnifierView(p,scale);assert.equal(view.x+view.width/2,p.x);assert.equal(view.y+view.height/2,p.y);assert(view.scale>=2&&view.scale<=12);assert.equal(view.width/view.height,200/136);
}
for(const p of [null,{x:NaN,y:0},{x:0,y:Infinity}])assert.equal(gridMagnifierView(p,1),null);
assert.equal(gridMagnifierView({x:0,y:0},0),null);
console.log('PASS magnifier crop centre remains the exact selection point at photo edges and all display zooms; invalid geometry rejected.');
