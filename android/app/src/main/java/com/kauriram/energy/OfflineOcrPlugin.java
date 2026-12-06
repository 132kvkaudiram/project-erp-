package com.kauriram.energy;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.util.Base64;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import com.google.mlkit.vision.text.devanagari.DevanagariTextRecognizerOptions;
import com.google.android.gms.tasks.Tasks;
import java.util.Arrays;
import java.util.concurrent.Executors;

@CapacitorPlugin(name="OfflineOcr")
public class OfflineOcrPlugin extends Plugin {
  private final java.util.concurrent.ExecutorService worker=Executors.newSingleThreadExecutor();
  @Override protected void handleOnDestroy() { worker.shutdownNow(); super.handleOnDestroy(); }
  @PluginMethod
  public void recognize(PluginCall call) {
    final String data=call.getString("base64", "");
    if(data.isEmpty()){call.reject("Photo required");return;}
    worker.execute(() -> {
      TextRecognizer latin=null, hindi=null;
      Bitmap bitmap=null;
      try {
        byte[] bytes=Base64.decode(data.contains(",")?data.substring(data.indexOf(',')+1):data,Base64.DEFAULT);
        bitmap=BitmapFactory.decodeByteArray(bytes,0,bytes.length);
        if(bitmap==null)throw new IllegalArgumentException("Cannot decode photo");
        InputImage image=InputImage.fromBitmap(bitmap,0);
        latin=TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        boolean latinOnly=Boolean.TRUE.equals(call.getBoolean("latinOnly",false));
        Text a=Tasks.await(latin.process(image));
        Text b=null;
        if(!latinOnly){hindi=TextRecognition.getClient(new DevanagariTextRecognizerOptions.Builder().build());b=Tasks.await(hindi.process(image));}
        JSArray elements=new JSArray();
        for(Text result:Arrays.asList(a,b)){if(result==null)continue;for(Text.TextBlock block:result.getTextBlocks())for(Text.Line line:block.getLines())for(Text.Element el:line.getElements()){
          Rect r=el.getBoundingBox();if(r==null)continue;
          elements.put(new JSObject().put("text",el.getText()).put("x",r.left).put("y",r.top).put("w",r.width()).put("h",r.height()).put("confidence",el.getConfidence()));
        }}
        call.resolve(new JSObject().put("text",a.getText()+(b==null?"":"\n\n"+b.getText())).put("elements",elements).put("width",bitmap.getWidth()).put("height",bitmap.getHeight()).put("offline",true).put("networkRequests",0));
      }catch(Exception e){call.reject("Offline OCR: "+e.getMessage());}
      finally{if(latin!=null)latin.close();if(hindi!=null)hindi.close();if(bitmap!=null)bitmap.recycle();}
    });
  }
}
