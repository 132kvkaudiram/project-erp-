package com.kauriram.energy;
import android.content.Intent;
import android.content.ClipData;
import android.content.ActivityNotFoundException;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

@CapacitorPlugin(name="StationShare")
public class StationSharePlugin extends Plugin {
 @PluginMethod public void whatsappImage(PluginCall call) {
  try {
   String name=call.getString("filename","");
   if(!name.matches("(?:Supply-Position|Maximum-Load-33KV)-[0-9-]+\\.jpg")){call.reject("Invalid report filename");return;}
   File file=new File(getContext().getCacheDir(),name);
   if(!file.isFile()){call.reject("Report image is missing");return;}
   Uri uri=FileProvider.getUriForFile(getContext(),getContext().getPackageName()+".fileprovider",file);
   getActivity().runOnUiThread(()->{
    try {
     Intent image=new Intent(Intent.ACTION_SEND).setType("image/jpeg");
     image.putExtra(Intent.EXTRA_STREAM,uri);
     image.setClipData(ClipData.newRawUri("Station report",uri));
     image.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
     try {image.setPackage("com.whatsapp");getActivity().startActivity(image);}
     catch(ActivityNotFoundException first){
      try {image.setPackage("com.whatsapp.w4b");getActivity().startActivity(image);}
      catch(ActivityNotFoundException second){image.setPackage(null);getActivity().startActivity(Intent.createChooser(image,"WhatsApp पर फोटो भेजें"));}
     }
     call.resolve(new JSObject().put("opened",true));
    }catch(Exception e){call.reject(e.getMessage());}
   });
  }catch(Exception e){call.reject(e.getMessage());}
 }
}
