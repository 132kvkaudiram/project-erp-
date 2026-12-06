package com.kauriram.energy;
import android.content.Context;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
@CapacitorPlugin(name = "PrintPlugin")
public class PrintPlugin extends Plugin {
    private boolean printing;
    @PluginMethod
    public void print(PluginCall call) {
        final String jobName = call.getString("jobName", "Kauriram Energy Log");
        getActivity().runOnUiThread(() -> {
            try { doPrintWebView(bridge.getWebView(), jobName, call, false); }
            catch (Exception e) { printing = false; call.reject("Print failed: " + e.getMessage()); }
        });
    }
    @PluginMethod
    public void printHTML(final PluginCall call) {
        final String html = call.getString("html", "");
        final String jobName = call.getString("jobName", "Kauriram Energy Log");
        if (html.isEmpty()) { call.reject("html is required"); return; }
        getActivity().runOnUiThread(() -> {
            try { Context ctx = getActivity(); WebView webView = new WebView(ctx);
                webView.setWebViewClient(new WebViewClient() {
                    private boolean started;
                    @Override public void onPageFinished(WebView view, String url) {
                        if (started) return;
                        started = true;
                        try { doPrintWebView(view, jobName, call, true); }
                        catch (Exception e) { printing = false; view.destroy(); call.reject("Print failed: " + e.getMessage()); }
                    }
                });
                webView.loadDataWithBaseURL("file:///android_asset/public/", html, "text/html", "UTF-8", null);
            } catch (Exception e) { call.reject("Print failed: " + e.getMessage()); }
        });
    }
    private void doPrintWebView(WebView webView, String jobName, PluginCall call, boolean temporary) {
        if (printing) {
            if (temporary) webView.destroy();
            call.reject("A print dialog is already open");
            return;
        }
        Context ctx = getActivity();
        PrintManager printManager = (PrintManager) ctx.getSystemService(Context.PRINT_SERVICE);
        if (printManager == null) throw new IllegalStateException("Android print service unavailable");
        final PrintDocumentAdapter delegate = webView.createPrintDocumentAdapter(jobName);
        // Resolve only after all Android layout/write requests finish. Otherwise
        // JS removes print mode and hides the report before WebView captures it.
        PrintDocumentAdapter adapter = new PrintDocumentAdapter() {
            private boolean finished;
            @Override public void onStart() { delegate.onStart(); }
            @Override public void onLayout(PrintAttributes oldAttrs, PrintAttributes newAttrs,
                    CancellationSignal cancel, LayoutResultCallback result, Bundle extras) {
                delegate.onLayout(oldAttrs, newAttrs, cancel, result, extras);
            }
            @Override public void onWrite(PageRange[] pages, ParcelFileDescriptor destination,
                    CancellationSignal cancel, WriteResultCallback result) {
                delegate.onWrite(pages, destination, cancel, result);
            }
            @Override public void onFinish() {
                if (finished) return;
                finished = true;
                try { delegate.onFinish(); }
                finally {
                    printing = false;
                    if (temporary) webView.destroy();
                    call.resolve(new JSObject().put("ok", true));
                }
            }
        };
        PrintAttributes attrs = new PrintAttributes.Builder()
            .setMediaSize(PrintAttributes.MediaSize.ISO_A4).setResolution(new PrintAttributes.Resolution("default", "default", 300, 300))
            .setMinMargins(PrintAttributes.Margins.NO_MARGINS).setMediaSize("portrait".equals(call.getString("orientation")) ? PrintAttributes.MediaSize.ISO_A4.asPortrait() : PrintAttributes.MediaSize.ISO_A4.asLandscape()).build();
        printing = true;
        printManager.print(jobName, adapter, attrs);
    }
}
