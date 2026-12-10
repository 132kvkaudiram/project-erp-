// Quarter turns use CPU pixels: some Android WebViews lose a large GPU canvas
// after drawImage + rotation, returning transparent pixels without an error.
function photoEvidence(data,maxSamples=2048){
 let visible=0,light=0,count=0;
 const step=Math.max(1,Math.floor(data.length/4/maxSamples));
 for(let p=0;p<data.length/4;p+=step){const i=p*4;count++;if(data[i+3]>200){visible++;if(Math.max(data[i],data[i+1],data[i+2])>24)light++;}}
 return {visible,light,count};
}
function assertEvidence({visible,light,count}){
 if(!count||visible/count<.5||light/count<.005)throw Error('फोटो की पिक्सेल कॉपी खाली या काली है। फोटो फिर चुनें; इस फोटो पर AI कॉल नहीं भेजी गई।');
}
export function assertPhotoPixels(data){assertEvidence(photoEvidence(data));}

// The visibility check needs representative pixels, not a second full-size
// RGBA buffer. Five distributed horizontal strips also sample both page ends.
export function assertPhotoCanvas(canvas){
 const {width,height}=canvas,ctx=canvas.getContext('2d',{willReadFrequently:true});
 if(!ctx)throw Error('Canvas memory allocation failed');
 const stripHeight=Math.min(4,height),strips=Math.min(5,height),total={visible:0,light:0,count:0};
 for(let i=0;i<strips;i++){
  const y=Math.min(height-stripHeight,Math.max(0,Math.round(height*(i+.5)/strips-stripHeight/2)));
  const evidence=photoEvidence(ctx.getImageData(0,y,width,stripHeight).data,410);
  total.visible+=evidence.visible;total.light+=evidence.light;total.count+=evidence.count;
 }
 assertEvidence(total);
}
export function rotateOcrCanvas(source,turns){
 const t=((turns%4)+4)%4;if(!t)return source;
 const sw=source.width,sh=source.height,ctx=source.getContext('2d',{willReadFrequently:true});
 const input=ctx.getImageData(0,0,sw,sh);assertPhotoPixels(input.data);
 const result=document.createElement('canvas');result.width=t%2?sh:sw;result.height=t%2?sw:sh;
 const out=result.getContext('2d',{willReadFrequently:true}),pixels=out.createImageData(result.width,result.height);
 const from=new Uint32Array(input.data.buffer,input.data.byteOffset,input.data.length/4),to=new Uint32Array(pixels.data.buffer,pixels.data.byteOffset,pixels.data.length/4);
 for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){
  const dx=t===1?y:t===2?sw-1-x:sh-1-y,dy=t===1?sw-1-x:t===2?sh-1-y:x;
  to[dy*result.width+dx]=from[y*sw+x];
 }
 out.putImageData(pixels,0,0);return result;
}
