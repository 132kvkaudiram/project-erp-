export function gridCanvasDataUrl(canvas,type='image/png',quality){
 const uri=canvas.toDataURL(type,quality);
 if(!/^data:image\//.test(uri))throw Error('Canvas image allocation failed');
 return uri;
}

// Android WebView can defer canvas.toBlob callbacks for seconds. Encode
// synchronously, decode only the compressed JPEG bytes, and retain only
// the Blob URL. The source/rectified pixel canvases remain lossless.
function imageDataUrlToBlob(uri){
 const comma=uri.indexOf(','),header=uri.slice(0,comma),match=/^data:(image\/[^;]+);base64$/.exec(header);
 if(!match)throw Error('Canvas image encoding failed');
 const chunks=[],encoded=uri.slice(comma+1),chunkSize=256*1024;
 for(let offset=0;offset<encoded.length;offset+=chunkSize){
  const bytes=atob(encoded.slice(offset,offset+chunkSize)),decoded=new Uint8Array(bytes.length);
  for(let i=0;i<bytes.length;i++)decoded[i]=bytes.charCodeAt(i);
  chunks.push(decoded);
 }
 return new Blob(chunks,{type:match[1]});
}

export async function encodeGridPreview(canvas,type='image/jpeg',quality=.93){
 if(typeof canvas.toDataURL==='function')return imageDataUrlToBlob(gridCanvasDataUrl(canvas,type,quality));
 return new Promise((resolve,reject)=>{
  canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Canvas image allocation failed')),type,quality);
 });
}

export function gridBlobDataUrl(blob){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(reader.result);
  reader.onerror=()=>reject(reader.error||Error('Canvas image encoding failed'));
  reader.readAsDataURL(blob);
 });
}

// A modal owns only canvases that it created. Initial/reopened calibration
// canvases belong to the parent until it replaces them.
export function createGridPhotoResources(){
 const canvases=new Set(),urls=new Map();
 let closed=false;
 const clear=canvas=>{canvas.width=0;canvas.height=0;};
 const check=()=>{if(closed)throw new DOMException('Cancelled','AbortError');};
 return {
  source:null,
  aligned:null,
  own(canvas){
   if(closed){clear(canvas);check();}
   canvases.add(canvas);return canvas;
  },
  release(canvas){if(canvases.delete(canvas))clear(canvas);},
  retain(canvas){canvases.delete(canvas);},
  async preview(canvas){
   check();
   const blob=await encodeGridPreview(canvas);
   check();
   const url=URL.createObjectURL(blob);
   urls.set(url,blob);return url;
  },
  blob(url){return urls.get(url);},
  revoke(url){if(urls.delete(url))URL.revokeObjectURL(url);},
  dispose(){
   if(closed)return;
   closed=true;
   for(const url of urls.keys())URL.revokeObjectURL(url);
   urls.clear();
   for(const canvas of canvases)clear(canvas);
   canvases.clear();
   this.source=null;this.aligned=null;
  },
 };
}

export function gridAlignmentFailure(error){
 const detail=String(error?.message||error);
 const oom=error instanceof RangeError||/out of memory|allocation failed|allocation failure|insufficient memory|canvas.*(?:memory|too large)|image size exceeded|(?:image ?data|array buffer).*too large/i.test(detail);
 return {detail,oom,message:oom?'फोटो की पूरी पिक्सेल कॉपी के लिए फोन की मेमोरी कम पड़ गई। दूसरी ऐप बंद करें या थोड़ी छोटी फोटो लेकर फिर कोशिश करें।':detail};
}
