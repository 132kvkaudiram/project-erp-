import localforage from 'localforage';

const database=localforage.createInstance({name:'KauriramOcrReview',storeName:'resume'});
const VERSION=1;
const key=mode=>`grid:${mode}`;
const png=canvas=>new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('फोटो सुरक्षित नहीं हो पाई।')),'image/png'));
async function canvasFrom(blob){
 const url=URL.createObjectURL(blob);
 try{
  const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url;});
  const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
  canvas.getContext('2d').drawImage(image,0,0);return canvas;
 }finally{URL.revokeObjectURL(url);}
}
// Preserve the untouched camera pixels and geometry separately from the small
// checkpoint. No localStorage fallback: it cannot hold a full-resolution sheet.
export function createOcrResumeStore(db,{encode=png,decode=canvasFrom}={}){
 return {
  async begin(mode,cal){
   const canvas=cal?.canvas?.el,original=cal?.alignment?.originalCanvas;
   if(!canvas||!original)throw Error('मूल फोटो उपलब्ध नहीं; ऐप बंद होने पर नया ग्रिड बनाना पड़ेगा।');
   const geometry=JSON.parse(JSON.stringify(cal,(k,v)=>['canvas','originalCanvas','binary','uri','traceUri'].includes(k)?undefined:v));
   const [image,source]=await Promise.all([encode(canvas),encode(original)]);
   const session={version:VERSION,id:globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random()}`,mode,geometry,image,source,at:Date.now(),result:null};
   await db.setItem(key(mode),session);return session.id;
  },
  async checkpoint(mode,id,result){
   const session=await db.getItem(key(mode));
   if(!session||session.id!==id)throw Error('इस scan का सुरक्षित ग्रिड बदल गया है।');
   await db.setItem(key(mode),{...session,at:Date.now(),result});
  },
  async load(mode){
   const session=await db.getItem(key(mode));
   if(!session||session.version!==VERSION||session.mode!==mode||!Array.isArray(session.result?.readings))return null;
   const [canvas,original]=await Promise.all([decode(session.image),decode(session.source)]),cal=session.geometry;
   if(canvas.width!==cal.w||canvas.height!==cal.h||original.width!==cal.alignment.sourceWidth||original.height!==cal.alignment.sourceHeight)throw Error('सहेजी फोटो और ग्रिड का आकार मेल नहीं खाता। फोटो फिर चुनें।');
   return {...session,cal:{...cal,canvas:{el:canvas,ctx:canvas.getContext('2d',{willReadFrequently:true}),w:cal.w,h:cal.h},uri:canvas.toDataURL('image/png'),alignment:{...cal.alignment,originalCanvas:original}}};
  }
 };
}
export const ocrResumeStore=createOcrResumeStore(database);
