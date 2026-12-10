import assert from 'node:assert/strict';
import {createGridPhotoResources,gridAlignmentFailure,encodeGridPreview} from '../src/lib/gridPhotoResources.js';

const revoked=[];
const oldRevoke=URL.revokeObjectURL;
URL.revokeObjectURL=url=>{revoked.push(url);oldRevoke(url);};
const canvas=()=>({width:3000,height:2000,toBlob(callback,type){callback(new Blob(['preview'],{type}));}});
try{
 const scope=createGridPhotoResources(),original=scope.own(canvas()),corrected=scope.own(canvas()),temporary=scope.own(canvas()),borrowed=canvas();
 const uri=await scope.preview(original),other=await scope.preview(corrected);
 assert(uri.startsWith('blob:'));
 assert.equal(scope.blob(uri).type,'image/jpeg');
 assert.equal((await encodeGridPreview(corrected,'image/png')).type,'image/png');
 scope.release(temporary);
 assert.equal(temporary.width,0);assert.equal(temporary.height,0);
 scope.release(borrowed);
 assert.equal(borrowed.width,3000);
 scope.revoke(uri);
 scope.retain(original);
 scope.dispose();
 assert.deepEqual(revoked,[uri,other]);
 assert.equal(original.width,3000);
 assert.equal(corrected.width,0);assert.equal(corrected.height,0);
 await assert.rejects(()=>scope.preview(original),{name:'AbortError'});
 const late=canvas();
 assert.throws(()=>scope.own(late),{name:'AbortError'});
 assert.equal(late.width,0);
 const pendingScope=createGridPhotoResources();let callback;
 const pending=pendingScope.preview({...canvas(),toBlob:cb=>{callback=cb;}});
 pendingScope.dispose();
 callback(new Blob(['late'],{type:'image/jpeg'}));
 await assert.rejects(()=>pending,{name:'AbortError'});
 assert.equal(revoked.length,2);
 assert(gridAlignmentFailure(new RangeError('allocation failed')).oom);
 assert(gridAlignmentFailure(Error('Canvas memory allocation failed')).oom);
 assert(!gridAlignmentFailure(Error('गलत ग्रिड')).oom);
 console.log('PASS modal JPEG previews revoked, stale async tasks cancelled, owned canvases released, borrowed/handed-off canvases retained and memory error classified.');
}finally{URL.revokeObjectURL=oldRevoke;}
