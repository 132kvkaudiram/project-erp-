// Quarter turns use CPU pixels: some Android WebViews lose a large GPU canvas
// after drawImage + rotation, returning transparent pixels without an error.
export function assertPhotoPixels(data){
 let visible=0,light=0,count=0;
 const step=Math.max(1,Math.floor(data.length/4/2048));
 for(let p=0;p<data.length/4;p+=step){const i=p*4;count++;if(data[i+3]>200){visible++;if(Math.max(data[i],data[i+1],data[i+2])>24)light++;}}
 if(!count||visible/count<.5||light/count<.005)throw Error('फोटो की पिक्सेल कॉपी खाली या काली है। फोटो फिर चुनें; इस फोटो पर AI कॉल नहीं भेजी गई।');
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
