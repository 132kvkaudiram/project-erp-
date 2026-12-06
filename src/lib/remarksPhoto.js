import {enhanceOcrCanvas,highQualityDrawing} from './ocrImageQuality.js';

// Keep the literal colour ink as well as one softly enhanced copy. The former
// blank area below the full remarks fits this second view without shrinking the
// writing or adding a second provider request. All views are the SAME events.
export async function prepareRemarksPhoto(uri){
 const img=new Image();img.src=uri;await img.decode();
 const w=img.naturalWidth,h=img.naturalHeight;
 const scale=Math.min(1,2400/Math.max(w,h)),width=Math.round(w*scale),height=Math.round(h*scale);
 const gutter=Math.round(width*.22),zoom=2,header=40;
 const canvas=document.createElement('canvas');canvas.width=width+gutter*zoom+20;canvas.height=header*2+height*zoom;
 const ctx=highQualityDrawing(canvas.getContext('2d',{willReadFrequently:true}));ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.fillStyle='#111';ctx.font='bold 18px sans-serif';ctx.fillText('ORIGINAL REMARKS',8,26,width-16);ctx.fillText('SAME TIME COLUMN x2',width+20,26,gutter*zoom-8);
 ctx.fillText('SAME REMARKS - GRAYSCALE (not extra events)',8,header+height+26,width-16);
 ctx.drawImage(img,0,0,w,h,0,header,width,height);
 // Resize each view directly from the original once. Never enhance the colour
 // reference, threshold faint decimal/colon marks, or reconstruct handwriting.
 const enhanced=document.createElement('canvas');enhanced.width=width;enhanced.height=height;
 highQualityDrawing(enhanced.getContext('2d',{willReadFrequently:true})).drawImage(img,0,0,w,h,0,0,width,height);
 enhanceOcrCanvas(enhanced,{contrast:12,sharpness:.25});
 ctx.drawImage(enhanced,0,header*2+height);
 const times=document.createElement('canvas');times.width=gutter*zoom;times.height=height*zoom;
 highQualityDrawing(times.getContext('2d',{willReadFrequently:true})).drawImage(img,0,0,w*.22,h,0,0,times.width,times.height);
 enhanceOcrCanvas(times,{contrast:12,sharpness:.25});
 ctx.drawImage(times,width+20,header);
 return canvas.toDataURL('image/jpeg',.97).split(',')[1];
}
