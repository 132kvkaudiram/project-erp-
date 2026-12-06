import assert from 'node:assert/strict';
import {cloudFailure,runCloudSteps} from '../src/lib/cloudSyncStatus.js';
import {captureHdStill} from '../src/lib/hdCamera.js';
for(const status of [401,403,429,500,502,503,504]) assert.equal(cloudFailure('test',{status,message:'server response'}).connection,false,`${status} is an answered server`);
assert(cloudFailure('test',{status:503,message:'unavailable'}).retryable);
assert(!cloudFailure('test',{status:403,message:'denied'}).retryable);
const visited=[],reports=[];
const mixed=await runCloudSteps([
 ['Daily',async()=>{visited.push('Daily');return {ok:true,count:3}}],
 ['Supply',async()=>{visited.push('Supply');throw {status:403,message:'permission denied'}}],
 ['Tripping',async()=>{visited.push('Tripping');return {ok:true,count:1}}],
],(name,result)=>reports.push({name,result}));
assert.equal(mixed.ok,false);assert.match(mixed.message,/Supply: permission denied/);assert.equal(mixed.count,4);assert.deepEqual(visited,['Daily','Supply','Tripping']);assert.equal(reports[1].result.status,403);
assert.equal((await runCloudSteps([['Supply',async()=>null]])).ok,false);
assert.equal((await runCloudSteps([['Supply',async()=>({ok:true})]])).ok,true);
// Mock only browser/hardware, exercising the real capture path. Native JPEG
// must survive byte-for-byte and at the hardware size, rather than 4608px.
const jpeg=new Blob([Buffer.from([255,216,255,224,42,255,217])],{type:'image/jpeg'});
let requested,closed=false;
globalThis.ImageCapture=class{async getPhotoCapabilities(){return {imageWidth:{max:8160},imageHeight:{max:6144}}}async takePhoto(settings){requested=settings;return jpeg}};
globalThis.createImageBitmap=async()=>({width:8160,height:6144,close(){closed=true}});
globalThis.document={createElement(){return {width:0,height:0,getContext(){return {drawImage(){},translate(){},rotate(){},getImageData(){return {data:new Uint8ClampedArray(48*48*4)}}}},toDataURL(){return 'video'}}}};
globalThis.FileReader=class{readAsDataURL(blob){blob.arrayBuffer().then(bytes=>{this.result=`data:${blob.type};base64,${Buffer.from(bytes).toString('base64')}`;this.onload()})}};
const shot=await captureHdStill({videoWidth:1280,videoHeight:960},{});
assert.deepEqual(requested,{imageWidth:8160,imageHeight:6144});assert.equal(shot.width,8160);assert.equal(shot.height,6144);assert.equal(shot.via,'native-still');assert(closed);assert.deepEqual(Buffer.from(shot.dataUri.split(',')[1],'base64'),Buffer.from(await jpeg.arrayBuffer()));
globalThis.ImageCapture=undefined;
const fallback=await captureHdStill({videoWidth:1920,videoHeight:1080},{});assert.equal(fallback.via,'video');assert.equal(fallback.width,1920);assert.equal(fallback.height,1080);
console.log('PASS v94: answered HTTP errors stay distinct from offline; partial store failure never becomes success; native 50 MP JPEG retains exact bytes; video fallback reports actual dimensions.');
