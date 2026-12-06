package com.kauriram.energy;

import android.Manifest;
import android.content.ContentUris;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.ImageDecoder;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Size;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.io.*;
import java.util.concurrent.Executors;

@CapacitorPlugin(name="RecentPhotos", permissions={
  @Permission(alias="images", strings={Manifest.permission.READ_MEDIA_IMAGES}),
  @Permission(alias="selected", strings={Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED}),
  @Permission(alias="legacy", strings={Manifest.permission.READ_EXTERNAL_STORAGE})
})
public class RecentPhotosPlugin extends Plugin {
  private final java.util.concurrent.ExecutorService worker=Executors.newSingleThreadExecutor();
  @Override protected void handleOnDestroy(){worker.shutdownNow();super.handleOnDestroy();}
  private String access(){
    if(Build.VERSION.SDK_INT>=33&&getPermissionState("images")==PermissionState.GRANTED)return "full";
    if(Build.VERSION.SDK_INT>=34&&getPermissionState("selected")==PermissionState.GRANTED)return "limited";
    if(Build.VERSION.SDK_INT<33&&getPermissionState("legacy")==PermissionState.GRANTED)return "full";
    return "denied";
  }
  @PluginMethod public void list(PluginCall call){
    if(Boolean.TRUE.equals(call.getBoolean("requestPermission",false))&&(!access().equals("full"))){
      String[] aliases=Build.VERSION.SDK_INT>=34?new String[]{"images","selected"}:Build.VERSION.SDK_INT>=33?new String[]{"images"}:new String[]{"legacy"};
      requestPermissionForAliases(aliases,call,"photosPermission");return;
    }
    query(call);
  }
  @PermissionCallback private void photosPermission(PluginCall call){query(call);}
  private void query(PluginCall call){
    final String permission=access();
    if(permission.equals("denied")){call.resolve(new JSObject().put("access",permission).put("photos",new JSArray()));return;}
    final int offset=Math.max(0,call.getInt("offset",0));
    final int limit=Math.max(1,Math.min(24,call.getInt("limit",18)));
    worker.execute(()->{
      JSArray photos=new JSArray();boolean more=false;
      String[] cols={MediaStore.Images.Media._ID,MediaStore.Images.Media.DISPLAY_NAME,MediaStore.Images.Media.DATE_ADDED};
      try(Cursor cursor=getContext().getContentResolver().query(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,cols,null,null,MediaStore.Images.Media.DATE_ADDED+" DESC, "+MediaStore.Images.Media._ID+" DESC")){
        if(cursor!=null){int index=0;while(cursor.moveToNext()){
          if(index++<offset)continue;if(index>offset+limit){more=true;break;}
          long id=cursor.getLong(0);Uri uri=ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,id);
          Bitmap thumb=null;
          try{
            if(Build.VERSION.SDK_INT>=29)thumb=getContext().getContentResolver().loadThumbnail(uri,new Size(200,200),null);
            else thumb=MediaStore.Images.Thumbnails.getThumbnail(getContext().getContentResolver(),id,MediaStore.Images.Thumbnails.MINI_KIND,null);
            if(thumb==null)continue;
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();thumb.compress(Bitmap.CompressFormat.JPEG,82,bytes);
            photos.put(new JSObject().put("id",String.valueOf(id)).put("name",cursor.getString(1)).put("addedAt",cursor.getLong(2)*1000).put("thumbnail","data:image/jpeg;base64,"+Base64.encodeToString(bytes.toByteArray(),Base64.NO_WRAP)));
          }catch(Exception ignored){/* A deleted/revoked image must not block the rest. */}finally{if(thumb!=null)thumb.recycle();}
        }}
        call.resolve(new JSObject().put("access",access()).put("photos",photos).put("hasMore",more).put("nextOffset",offset+limit));
      }catch(Exception error){call.reject("Recent photos unavailable: "+error.getMessage());}
    });
  }
  @PluginMethod public void photo(PluginCall call){
    String raw=call.getString("id","");
    if(!raw.matches("[0-9]{1,18}")){call.reject("Select a listed photo");return;}
    worker.execute(()->{
      Uri uri=ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,Long.parseLong(raw));
      try{
        String mime=getContext().getContentResolver().getType(uri);
        if(mime==null||!mime.startsWith("image/"))throw new IOException("Photo no longer available");
        boolean convert=mime.contains("heic")||mime.contains("heif");
        File file=new File(getContext().getCacheDir(),convert?"ocr-recent-source.png":"ocr-recent-source.image");
        if(convert&&Build.VERSION.SDK_INT>=28){
          Bitmap image=ImageDecoder.decodeBitmap(ImageDecoder.createSource(getContext().getContentResolver(),uri),(decoder,info,source)->{
            int longest=Math.max(info.getSize().getWidth(),info.getSize().getHeight());
            decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            if(longest>4096){double scale=4096.0/longest;decoder.setTargetSize((int)(info.getSize().getWidth()*scale),(int)(info.getSize().getHeight()*scale));}
          });
          try(FileOutputStream out=new FileOutputStream(file)){image.compress(Bitmap.CompressFormat.PNG,100,out);}finally{image.recycle();}
          mime="image/png";
        }else{
          try(InputStream in=getContext().getContentResolver().openInputStream(uri);FileOutputStream out=new FileOutputStream(file)){
            if(in==null)throw new IOException("Photo no longer available");byte[] buffer=new byte[65536];int n;long total=0;
            while((n=in.read(buffer))!=-1){total+=n;if(total>40*1024*1024)throw new IOException("Photo exceeds 40 MB");out.write(buffer,0,n);}
          }
        }
        call.resolve(new JSObject().put("path",Uri.fromFile(file).toString()).put("mimeType",mime).put("version",Long.toString(System.nanoTime())));
      }catch(Exception error){call.reject("फोटो नहीं खुली; अनुमति या गैलरी जाँचें: "+error.getMessage());}
    });
  }
}
