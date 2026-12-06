import { paperOutlineFromPixels } from './autoCropBox.js';
import { gridWarpSize, projectGridPoint, quadProjection, validGridQuad } from './erpGridAlignment.js';
import { canvasJpeg } from './hdCamera.js';

export const fullPage = [{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];

export async function inspectDocument(uri) {
  const image = new Image();
  image.src = uri;
  await image.decode();
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 420 / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently:true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const quad = paperOutlineFromPixels(pixels, canvas.width, canvas.height);
  return { image, quad };
}

// Rectify the selected quadrilateral in source pixels. Read small strips so
// even a large still needs only one full-sized output canvas besides the image.
export async function cropDocument(image, normalized, signal) {
  const sw = image.naturalWidth, sh = image.naturalHeight;
  const q = normalized.map(p => ({x:p.x*sw, y:p.y*sh}));
  if (!validGridQuad(q,sw,sh)) throw Error('कागज़ के चारों कोने मिलाएँ।');
  const m = quadProjection(q);
  const { w, h } = gridWarpSize(q, Infinity);
  const output = document.createElement('canvas'), strip = document.createElement('canvas');
  output.width = w; output.height = h;
  const ctx = output.getContext('2d', {alpha:false});
  const read = strip.getContext('2d', {willReadFrequently:true,alpha:false});
  try {
    for (let row=0; row<h; row+=64) {
      signal?.throwIfAborted();
      const rows = Math.min(64, h-row);
      const corners = [[0,row],[1,row],[1,row+rows],[0,row+rows]].map(([u,y])=>projectGridPoint(m,u,y/h));
      const left = Math.max(0,Math.floor(Math.min(...corners.map(p=>p.x)))-1);
      const top = Math.max(0,Math.floor(Math.min(...corners.map(p=>p.y)))-1);
      const right = Math.min(sw,Math.ceil(Math.max(...corners.map(p=>p.x)))+1);
      const bottom = Math.min(sh,Math.ceil(Math.max(...corners.map(p=>p.y)))+1);
      const width=right-left, height=bottom-top;
      strip.width=width; strip.height=height;
      read.drawImage(image,left,top,width,height,0,0,width,height);
      const pixels=read.getImageData(0,0,width,height).data;
      const out=ctx.createImageData(w,rows);
      for(let y=0; y<rows; y++){
        const v=(row+y+.5)/h;
        for(let x=0; x<w; x++){
          const u=(x+.5)/w, d=m[6]*u+m[7]*v+1;
          const sx=Math.max(0,Math.min(width-1,(m[0]*u+m[1]*v+m[2])/d-left-.5));
          const sy=Math.max(0,Math.min(height-1,(m[3]*u+m[4]*v+m[5])/d-top-.5));
          const x0=Math.floor(sx), y0=Math.floor(sy), fx=sx-x0, fy=sy-y0;
          const a=4*(y0*width+x0), b=a+(x0+1<width?4:0);
          const step=y0+1<height?4*width:0, dest=4*(y*w+x);
          for(let c=0;c<3;c++) out.data[dest+c]=(pixels[a+c]*(1-fx)+pixels[b+c]*fx)*(1-fy)+(pixels[a+step+c]*(1-fx)+pixels[b+step+c]*fx)*fy;
          out.data[dest+3]=255;
        }
      }
      ctx.putImageData(out,0,row);
      if (row%256===0) await new Promise(resolve=>setTimeout(resolve,0));
    }
    return { dataUri: await canvasJpeg(output), width:w, height:h };
  } finally { strip.width=strip.height=output.width=output.height=1; }
}
