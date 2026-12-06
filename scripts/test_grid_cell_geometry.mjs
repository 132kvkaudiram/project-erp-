import assert from 'node:assert/strict';
import {localGridCellRect} from '../src/lib/gridCellGeometry.js';
const w=150,h=120,binary=new Uint8Array(w*h);
for(const x of [5,55,105,145])for(let y=0;y<h;y++)binary[y*w+x]=1;
for(const y of [5,45,85,115])for(let x=0;x<w;x++)binary[y*w+x]=1;
// A short handwritten stroke must not win against a continuous printed rule.
for(let y=56;y<67;y++)binary[y*w+80]=1;
const cal={w,h,binary,xs:[0,50,100,150],ys:[0,40,80,120]};
assert.deepEqual(localGridCellRect(cal,1,1),{x0:55,x1:105,y0:45,y1:85});
assert.deepEqual(localGridCellRect({...cal,manualGrid:true},1,1),{x0:50,x1:100,y0:40,y1:80});
assert.deepEqual(localGridCellRect({...cal,binary:new Uint8Array(w*h)},1,1),{x0:50,x1:100,y0:40,y1:80});
console.log('Local printed-rule tracing recovers shifted rows/columns; no confident rule means no guessed crop shift.');
