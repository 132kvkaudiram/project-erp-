import assert from 'node:assert/strict';
import {cropCalibratedGridBox,cropGridBox} from '../src/lib/offlineGrid.js';
let draw;
globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},drawImage(...args){draw=args;}})})};
const photo={};
const cal={manualGrid:true,xs:Array.from({length:65},(_,i)=>i*40),ys:Array.from({length:29},(_,i)=>i*24),canvas:{el:photo}};
cropCalibratedGridBox(cal,12,7);
assert.deepEqual(draw.slice(0,5),[photo,480,168,40,24]);
assert(draw[5]>0&&draw[6]>0,'White padding belongs outside the complete image box');
// Preserve the existing Daily path: this ERP fix must not change its crops.
cropGridBox(photo,10,20,50,44);
assert.deepEqual(draw.slice(0,5),[photo,12,22,36,20]);
console.log('PASS ERP whole-cell crop retains first/last two pixel rows; outside white padding; Daily crop unchanged.');
