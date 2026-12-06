// Pixel-only OCR preparation. Never synthesize strokes, erase rules or infer digits.
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));

// Catmull-Rom reconstruction keeps thin strokes sharper than repeated bilinear
// warps. Clamp to the source neighbourhood to suppress ringing around ink.
export function createOcrPixelSampler(data,w,h){
 const wx=new Float64Array(4),wy=new Float64Array(4);
 const weights=(t,a)=>{a[0]=-.5*t+t*t-.5*t*t*t;a[1]=1-2.5*t*t+1.5*t*t*t;a[2]=.5*t+2*t*t-1.5*t*t*t;a[3]=-.5*t*t+.5*t*t*t;};
 return (x,y,dst,at)=>{
  x=clamp(x,0,w-1);y=clamp(y,0,h-1);const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
  if(fx<1e-9&&fy<1e-9){const p=(iy*w+ix)*4;dst[at]=data[p];dst[at+1]=data[p+1];dst[at+2]=data[p+2];dst[at+3]=255;return;}
  weights(fx,wx);weights(fy,wy);
  let r=0,g=0,b=0,rlo=255,glo=255,blo=255,rhi=0,ghi=0,bhi=0;
  for(let j=0;j<4;j++)for(let i=0;i<4;i++){
   const p=(clamp(iy+j-1,0,h-1)*w+clamp(ix+i-1,0,w-1))*4,k=wx[i]*wy[j];
   const rr=data[p],gg=data[p+1],bb=data[p+2];r+=rr*k;g+=gg*k;b+=bb*k;
   rlo=Math.min(rlo,rr);rhi=Math.max(rhi,rr);glo=Math.min(glo,gg);ghi=Math.max(ghi,gg);blo=Math.min(blo,bb);bhi=Math.max(bhi,bb);
  }
  dst[at]=clamp(r,rlo,rhi);dst[at+1]=clamp(g,glo,ghi);dst[at+2]=clamp(b,blo,bhi);dst[at+3]=255;
 };
}

// Soft grayscale with bounded edge contrast AFTER the last resize. Faint dots
// remain gray: no threshold, morphology, line removal or AI reconstruction.
export function enhanceOcrPixels(pixels,w,h,{contrast=15,sharpness=.38}={}){
 if(pixels.length!==w*h*4)throw Error('OCR pixel dimensions do not match');
 const gray=new Float32Array(w*h),out=new Uint8ClampedArray(pixels.length);
 const gain=1+clamp(Number(contrast)||0,0,40)/100,amount=clamp(Number(sharpness)||0,0,.6);
 // Anchor contrast at paper white; a 245-gray decimal must not clip to 255.
 for(let p=0;p<gray.length;p++){const i=p*4;gray[p]=clamp(255-(255-(.299*pixels[i]+.587*pixels[i+1]+.114*pixels[i+2]))*gain,0,255);}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const p=y*w+x,v=gray[p];let sum=0,weight=0;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   const k=(dx===0?2:1)*(dy===0?2:1);sum+=gray[clamp(y+dy,0,h-1)*w+clamp(x+dx,0,w-1)]*k;weight+=k;
  }
  const edge=v-sum/weight,delta=Math.abs(edge)<2?0:clamp(edge*amount,-18,18),i=p*4;
  out[i]=out[i+1]=out[i+2]=clamp(v+delta,0,255);out[i+3]=pixels[i+3];
 }
 return out;
}
export function enhanceOcrCanvas(canvas,options){
 const ctx=canvas.getContext('2d',{willReadFrequently:true}),image=ctx.getImageData(0,0,canvas.width,canvas.height);
 image.data.set(enhanceOcrPixels(image.data,canvas.width,canvas.height,options));ctx.putImageData(image,0,0);return canvas;
}
export function highQualityDrawing(ctx){ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';return ctx;}
