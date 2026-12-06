import { Capacitor, registerPlugin } from '@capacitor/core';
const RecentPhotos=registerPlugin('RecentPhotos');
export async function listRecentPhotos(options={}){
  if(!Capacitor.isNativePlatform())return {access:'web',photos:[],hasMore:false};
  return RecentPhotos.list({limit:18,...options});
}
export async function loadRecentPhoto(id){
  const result=await RecentPhotos.photo({id:String(id)});
  // Serve the native copy directly, avoiding a full-photo base64 bridge copy.
  // The plugin reuses a cache filename; the version prevents stale WebView images.
  if(typeof Capacitor.convertFileSrc==='function'){
    const uri=Capacitor.convertFileSrc(result.path);
    return `${uri}${uri.includes('?')?'&':'?'}v=${encodeURIComponent(result.version||Date.now())}`;
  }
  const {Filesystem}=await import('@capacitor/filesystem');
  const {data}=await Filesystem.readFile({path:result.path});
  if(typeof data!=='string'||!data)throw Error('फोटो नहीं खुली। फिर चुनें।');
  return `data:${result.mimeType};base64,${data}`;
}
