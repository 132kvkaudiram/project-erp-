import {readFile,writeFile} from 'node:fs/promises';
const path=new URL('../node_modules/@capgo/inappbrowser/android/src/main/java/ee/forgr/capacitor_inappbrowser/InAppBrowserPlugin.java',import.meta.url);
let source=await readFile(path,'utf8');
const marker='  // Kauriram: native key events are required by SAP WebGUI on Android.';
if(source.includes(marker))source=source.slice(0,source.indexOf(marker))+'}\n';
{
 const at=source.lastIndexOf('}');
 source=source.slice(0,at)+`
  // Kauriram: native key events are required by SAP WebGUI on Android.
  @PluginMethod
  public void stageSapUploadFile(PluginCall call) {
    String name=call.getString("filename", ""), text=call.getString("text", "");
    if(!name.matches("[A-Za-z0-9_. -]{1,150}\\\\.txt") || text.isEmpty() || text.length()>2000000){call.reject("Invalid SAP TXT file");return;}
    try {
      WebViewDialog.clearSapUploadFile();
      java.io.File folder=new java.io.File(getContext().getCacheDir(), "kauriram-sap");
      if(!folder.exists()&&!folder.mkdirs())throw new java.io.IOException("Cache unavailable");
      java.io.File file=new java.io.File(folder,name);
      try(java.io.FileOutputStream out=new java.io.FileOutputStream(file)){out.write(text.getBytes(java.nio.charset.StandardCharsets.UTF_8));}
      WebViewDialog.stageSapUploadFile(file);
      call.resolve(new JSObject().put("staged",true));
    } catch(Exception error){call.reject("SAP file preparation failed: "+error.getMessage());}
  }
  @PluginMethod
  public void clearSapUploadFile(PluginCall call) { WebViewDialog.clearSapUploadFile();call.resolve(); }
  @PluginMethod
  public void sendSapKey(PluginCall call) {
    String key = call.getString("key", "");
    final int code = "F4".equals(key) ? android.view.KeyEvent.KEYCODE_F4 :
      "Enter".equals(key) ? android.view.KeyEvent.KEYCODE_ENTER : "Tap".equals(key) ? 0 : -1;
    if (code < 0) { call.reject("Only F4, Enter and file-confirm Tap are supported"); return; }
    getActivity().runOnUiThread(() -> {
      if (webViewDialog == null) { call.reject("SAP WebView is closed"); return; }
      android.webkit.WebView target = webViewDialog.findViewById(R.id.browser_view);
      if (target == null) { call.reject("SAP browser view is missing"); return; }
      if (webViewDialog.getWindow() != null) webViewDialog.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
      target.requestFocusFromTouch();
      target.requestFocus();
      final String field = call.getString("fieldId", "");
      final boolean tapOnly = "Tap".equals(key);
      if(tapOnly && !field.matches("UpDownDialogChoose|webgui_filebrowser_(open|upload|ok)")){call.reject("Only file confirmation can be tapped");return;}
      Runnable send = () -> {
      long now = android.os.SystemClock.uptimeMillis();
      boolean down = target.dispatchKeyEvent(new android.view.KeyEvent(now, now, android.view.KeyEvent.ACTION_DOWN, code, 0, 0, android.view.KeyCharacterMap.VIRTUAL_KEYBOARD, 0, 0, android.view.InputDevice.SOURCE_KEYBOARD));
      boolean up = target.dispatchKeyEvent(new android.view.KeyEvent(now, now, android.view.KeyEvent.ACTION_UP, code, 0, 0, android.view.KeyCharacterMap.VIRTUAL_KEYBOARD, 0, 0, android.view.InputDevice.SOURCE_KEYBOARD));
      call.resolve(new JSObject().put("sent", down || up).put("fieldPrepared", !field.isEmpty()));
      };
      String value = call.getString("value");
      if (!field.isEmpty()) {
        String script = "(function(){var i=document.getElementById(" + org.json.JSONObject.quote(field) + ");if(!i)return false;i.focus();" +
          (value == null ? "" : "i.value=" + org.json.JSONObject.quote(value) + ";i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));") + "return true})()";
        // SAP LS tracks the focused control separately from document.activeElement.
        // Give the actual Android WebView a trusted touch before preparing the
        // field. Synthetic JS focus alone intermittently leaves the tree active.
        // SAP can keep a 509px layout viewport on a 360px visible phone view.
        // Native touches use the visible viewport, including pinch/pan offsets.
        String locate = "(function(){var i=document.getElementById(" + org.json.JSONObject.quote(field) + ");if(!i)return {found:false};if(i.id==='ToolbarOkCode'){[i.parentElement,document.getElementById('ToolbarOkCode-tr')].forEach(function(e){if(e){e.style.setProperty('display','inline-flex','important');e.style.setProperty('visibility','visible','important');if(e.classList)e.classList.remove('lsControl--invisible')}})}i.scrollIntoView({block:'center',inline:'nearest'});var r=i.getBoundingClientRect(),v=window.visualViewport;return {found:r.width>0&&r.height>0,x:r.x+r.width/2-(v?v.offsetLeft:0),y:r.y+r.height/2-(v?v.offsetTop:0),vw:v&&v.width>0?v.width:innerWidth}})()";
        target.evaluateJavascript(locate, result -> {
          try {
            org.json.JSONObject rect = new org.json.JSONObject(result);
            if (!rect.optBoolean("found")) { call.reject("SAP key field is missing: " + field); return; }
            float scale = target.getWidth() / (float) rect.getDouble("vw");
            float x = (float) rect.getDouble("x") * scale, y = (float) rect.getDouble("y") * scale;
            long touchAt = android.os.SystemClock.uptimeMillis();
            android.view.MotionEvent down = android.view.MotionEvent.obtain(touchAt, touchAt, android.view.MotionEvent.ACTION_DOWN, x, y, 0);
            android.view.MotionEvent up = android.view.MotionEvent.obtain(touchAt, touchAt + 50, android.view.MotionEvent.ACTION_UP, x, y, 0);
            target.dispatchTouchEvent(down); target.dispatchTouchEvent(up); down.recycle(); up.recycle();
            if(tapOnly){call.resolve(new JSObject().put("sent",true).put("fieldPrepared",true));return;}
            target.postDelayed(() -> target.evaluateJavascript(script, prepared -> {if(!"true".equals(prepared)){call.reject("SAP key field changed during render");return;}target.postDelayed(send, 250);}), 150);
          } catch (Exception error) { call.reject("SAP key focus failed: " + error.getMessage()); }
        });
      } else target.postDelayed(send, 120);
    });
  }
`+source.slice(at);
 await writeFile(path,source);
}
console.log('Capgo SAP native Enter/F4 extension ready.');

// Hand the staged TXT to Android WebView's real file callback. DOM files=
// DataTransfer does not satisfy this SAP file chooser on all Android builds.
const dialogPath=new URL('../node_modules/@capgo/inappbrowser/android/src/main/java/ee/forgr/capacitor_inappbrowser/WebViewDialog.java',import.meta.url);
let dialog=await readFile(dialogPath,'utf8');
const dialogMarker='  // Kauriram staged SAP file callback';
if(!dialog.includes(dialogMarker)){
 dialog=dialog.replace('public class WebViewDialog extends Dialog {',`public class WebViewDialog extends Dialog {
  // Kauriram staged SAP file callback
  private static java.io.File sapUploadFile;
  private static long sapUploadUntil;
  private static int sapUploadUses;
  public static synchronized void stageSapUploadFile(java.io.File file){sapUploadFile=file;sapUploadUntil=android.os.SystemClock.elapsedRealtime()+8*60*1000;sapUploadUses=0;}
  public static synchronized void clearSapUploadFile(){if(sapUploadFile!=null)sapUploadFile.delete();sapUploadFile=null;sapUploadUntil=0;sapUploadUses=0;}
  private static synchronized java.io.File takeSapUploadFile(String url){
    Uri uri=Uri.parse(url==null?"":url);
    if(!"https".equals(uri.getScheme())||!"dashboard.upptcl.org".equals(uri.getHost())||uri.getPort()!=8041||uri.getPath()==null||!uri.getPath().startsWith("/sap/"))return null;
    if(sapUploadFile==null||!sapUploadFile.isFile()||sapUploadUses>=2||android.os.SystemClock.elapsedRealtime()>sapUploadUntil)return null;
    sapUploadUses++;return sapUploadFile;
  }
`);
 const chooser='          // Get the accept type safely';
 if(!dialog.includes(chooser))throw Error('File chooser patch target missing');
 dialog=dialog.replace(chooser,`          java.io.File staged=takeSapUploadFile(webView.getUrl());
          if(staged!=null){
            if(mFilePathCallback!=null){mFilePathCallback.onReceiveValue(null);mFilePathCallback=null;}
            Uri stagedUri=FileProvider.getUriForFile(activity,activity.getPackageName()+".fileprovider",staged);
            filePathCallback.onReceiveValue(new Uri[]{stagedUri});
            return true;
          }
`+chooser);
 await writeFile(dialogPath,dialog);
}
console.log('SAP staged TXT native file callback ready.');
