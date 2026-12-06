import {generateSupplyImageBlob} from './supplyImageGen.js';

export async function buildSupplyExport(record,station,format){
 if(!['pdf','jpg'].includes(format))throw Error('PDF या JPG चुनें।');
 const image=await generateSupplyImageBlob(record,station);
 const filename=`Supply-Position-${record.date}.${format}`;
 if(format==='jpg')return {blob:image,filename};
 const {jsPDF}=await import('jspdf');
 const bytes=new Uint8Array(await image.arrayBuffer());
 const doc=new jsPDF({orientation:'portrait',unit:'mm',format:'a4'});
 const {width,height}=doc.getImageProperties(bytes);
 const scale=Math.min(194/width,281/height),w=width*scale,h=height*scale;
 doc.addImage(bytes,'JPEG',(210-w)/2,8,w,h);
 doc.setProperties({title:`Supply Position ${record.date}`});
 return {blob:doc.output('blob'),filename};
}

export async function exportSupplyReport(record,station,format,{whatsapp=false}={}){
 const {blob,filename}=await buildSupplyExport(record,station,format);
 return deliverStationReport(blob,filename,format,{whatsapp});
}

export async function deliverStationReport(blob,filename,format,{whatsapp=false}={}){
 if(window.Capacitor?.isNativePlatform?.()){
  const base64=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(blob)});
  const {Filesystem,Directory}=await import('@capacitor/filesystem');
  await Filesystem.writeFile({path:filename,data:base64,directory:Directory.Cache,recursive:true});
  const {uri}=await Filesystem.getUri({path:filename,directory:Directory.Cache});
  if(whatsapp){
   await window.Capacitor.nativePromise('StationShare','whatsappImage',{filename});
   return {method:'whatsapp-image',filename};
  }
  const {Share}=await import('@capacitor/share');
  try{await Share.share({title:filename,dialogTitle:`${format.toUpperCase()} सेव / शेयर करें`,files:[uri]})}
  catch(e){if(/cancel|dismiss/i.test(String(e?.message||e)))return {cancelled:true};throw e}
  return {method:'share',filename};
 }
 if(whatsapp&&navigator.canShare?.({files:[new File([blob],filename,{type:'image/jpeg'})]})){
  try{await navigator.share({files:[new File([blob],filename,{type:'image/jpeg'})]});return {method:'image-share',filename}}
  catch(e){if(e.name==='AbortError')return {cancelled:true};throw e}
 }
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
 return {method:'download',filename};
}
