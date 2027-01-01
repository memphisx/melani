package io.github.memphisx.melani;

import android.app.Activity;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.print.PrintDocumentAdapter;
import android.print.PageRange;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.os.Bundle;
import android.util.Base64;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.*;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Offline host. Android grants access only to files chosen in the system picker. */
public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    private static final int OPEN = 1, SAVE = 2;
    private final ExecutorService writes = Executors.newSingleThreadExecutor();
    private ValueCallback<Uri[]> chooser;
    private byte[] pending;
    private PermissionRequest audioRequest;
    private Uri camera;
    private boolean loaded, quick;
    public static final class QuickWidget extends android.appwidget.AppWidgetProvider {
        @Override public void onUpdate(android.content.Context context, android.appwidget.AppWidgetManager manager, int[] ids){
            for(int id:ids){
                android.widget.RemoteViews rv=new android.widget.RemoteViews(context.getPackageName(),android.R.layout.simple_list_item_1);
                rv.setTextViewText(android.R.id.text1,"＋ Melani · Quick note");
                rv.setTextColor(android.R.id.text1,android.graphics.Color.WHITE);
                rv.setInt(android.R.id.text1,"setBackgroundColor",0xff1c51af);
                Intent intent=new Intent(context,MainActivity.class).setAction("io.github.memphisx.melani.NOTE").addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
                rv.setOnClickPendingIntent(android.R.id.text1,android.app.PendingIntent.getActivity(context,id,intent,android.app.PendingIntent.FLAG_IMMUTABLE));
                manager.updateAppWidget(id,rv);
            }
        }
    }
    private void launchQuick(){
        if(quick&&loaded){
            quick=false;
            view.evaluateJavascript("window.melaniQuickPending=true; window.dispatchEvent(new Event('melani-quick-note'))",null);
        }
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        quick="io.github.memphisx.melani.NOTE".equals(intent.getAction());
        launchQuick();
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grants){
        super.onRequestPermissionsResult(request,permissions,grants);
        if(request==5 && audioRequest!=null){
            if(grants.length>0 && grants[0]==android.content.pm.PackageManager.PERMISSION_GRANTED)
                audioRequest.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else audioRequest.deny();
            audioRequest=null;
        }
    }
    private WebView view;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        quick=state==null && "io.github.memphisx.melani.NOTE".equals(getIntent().getAction());
        updateTheme();
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(android.graphics.Color.BLACK);
        view = new WebView(this);
        frame.addView(view);
        setContentView(frame);
        // WebView ignores padding on its own view. Inset the parent so both
        // Etesian toolbars stay above the navigation bar and soft keyboard.
        frame.setOnApplyWindowInsetsListener((v, insets) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            }
            return insets;
        });
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        view.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView w,String url){
                if(url.startsWith(ORIGIN)){loaded=true;launchQuick();}
            }
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) {
                Uri uri = r.getUrl();
                if ("https".equals(uri.getScheme()) && !r.isForMainFrame() && uri.getHost()!=null) {
                    switch (uri.getHost()) {
                        case "api.openai.com": case "api.anthropic.com": case "api.mistral.ai":
                        case "generativelanguage.googleapis.com": case "api.deepseek.com":
                        case "api.groq.com": case "openrouter.ai": case "huggingface.co":
                        case "cas-bridge.xethub.hf.co": case "cdn-lfs.huggingface.co": return null;
                    }
                }
                String path = uri.getPath();
                if (uri.toString().startsWith(ORIGIN) && path != null && !path.contains("..")) {
                    String name = path.equals("/") ? "index.html" : path.substring(1);
                    String ext = name.substring(name.lastIndexOf('.') + 1);
                    String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                    if (ext.equals("wasm")) type = "application/wasm";
                    if (ext.equals("js") || ext.equals("mjs")) type = "text/javascript";
                    if (ext.equals("css")) type = "text/css";
                    if (ext.equals("svg")) type = "image/svg+xml";
                    try {
                        return new WebResourceResponse(type, null, getAssets().open(name));
                    } catch (IOException ignored) { }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", null, null);
            }
        });
        view.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest req){
                if(!Uri.parse(ORIGIN).buildUpon().path("").build().equals(req.getOrigin().buildUpon().path("").build()) || audioRequest!=null ||
                    !java.util.Arrays.asList(req.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)){
                    req.deny();return;
                }
                if(checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)==android.content.pm.PackageManager.PERMISSION_GRANTED){
                    req.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});return;
                }
                audioRequest=req;
                requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO},5);
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest req){if(req==audioRequest)audioRequest=null;}
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = callback;
                if(params.isCaptureEnabled()){
                    try{
                        if(camera!=null)getContentResolver().delete(camera,null,null);
                        android.content.ContentValues values=new android.content.ContentValues();
                        values.put(android.provider.MediaStore.Images.Media.MIME_TYPE,"image/jpeg");
                        values.put(android.provider.MediaStore.Images.Media.DISPLAY_NAME,"Melani-"+System.currentTimeMillis()+".jpg");
                        values.put(android.provider.MediaStore.Images.Media.IS_PENDING,1);
                        camera=getContentResolver().insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values);
                        if(camera==null)throw new IllegalStateException();
                        startActivityForResult(new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE)
                            .putExtra(android.provider.MediaStore.EXTRA_OUTPUT,camera)
                            .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_READ_URI_PERMISSION),3);
                        return true;
                    }catch(RuntimeException e){notifyUser("Camera unavailable. Choose an image.");}
                }
                // Some file providers report Markdown as application/octet-stream.
                startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), OPEN);
                return true;
            }
        });
        view.addJavascriptInterface(new Exporter(), "MelaniAndroid");
        view.loadUrl(ORIGIN + "index.html");
    }

    private void updateTheme() {
        int mode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        getTheme().applyStyle(mode == Configuration.UI_MODE_NIGHT_YES
            ? android.R.style.Theme_Material_NoActionBar : android.R.style.Theme_Material_Light_NoActionBar, true);
    }

    @Override public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        updateTheme();
    }

    // Print only rendered audience HTML. This detached view has no scripts, bridge or file access.
    private WebView preview;
    private void printHtml(String name, String html, boolean slides) {
        if (isDestroyed() || isFinishing()) return;
        if (preview != null) {
            notifyUser("Finish the current print job first.");
            return;
        }
        WebView page = new WebView(this);
        preview = page;
        page.getSettings().setAllowFileAccess(false);
        page.getSettings().setAllowContentAccess(false);
        page.getSettings().setBlockNetworkLoads(true);
        page.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView w, String url) {
                if (preview != w || isDestroyed()) return;
                w.setWebViewClient(new WebViewClient());
                PrintManager manager = (PrintManager) getSystemService(PRINT_SERVICE);
                PrintAttributes.Builder options = new PrintAttributes.Builder();
                if (slides) options.setMediaSize(new PrintAttributes.MediaSize("DECK", "16:9", 13333, 7500))
                    .setMinMargins(PrintAttributes.Margins.NO_MARGINS);
                try {
                    if (manager == null) throw new IllegalStateException();
                    PrintDocumentAdapter adapter = w.createPrintDocumentAdapter(name);
                    manager.print(name, new PrintDocumentAdapter() {
                        @Override public void onStart() { adapter.onStart(); }
                        @Override public void onLayout(PrintAttributes old, PrintAttributes next, CancellationSignal signal,
                                LayoutResultCallback callback, Bundle extras) {
                            adapter.onLayout(old, next, signal, callback, extras);
                        }
                        @Override public void onWrite(PageRange[] ranges, ParcelFileDescriptor destination,
                                CancellationSignal signal, WriteResultCallback callback) {
                            adapter.onWrite(ranges, destination, signal, callback);
                        }
                        @Override public void onFinish() {
                            adapter.onFinish();
                            if (preview == w) { preview = null; w.destroy(); }
                        }
                    }, options.build());
                } catch (RuntimeException e) {
                    preview = null;
                    w.destroy();
                    notifyUser("Printing is unavailable on this device.");
                }
            }
        });
        page.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
    }

    public final class Exporter {
        @JavascriptInterface public synchronized String protect(String input, boolean decrypt) {
            if(input==null || input.length()>16384) return "";
            try {
                String alias="melani.api.v1";
                java.security.KeyStore store=java.security.KeyStore.getInstance("AndroidKeyStore");
                store.load(null);
                if(!store.containsAlias(alias)) {
                    if(decrypt) return "";
                    javax.crypto.KeyGenerator gen=javax.crypto.KeyGenerator.getInstance("AES","AndroidKeyStore");
                    gen.init(new android.security.keystore.KeyGenParameterSpec.Builder(alias,
                        android.security.keystore.KeyProperties.PURPOSE_ENCRYPT | android.security.keystore.KeyProperties.PURPOSE_DECRYPT)
                        .setBlockModes("GCM").setEncryptionPaddings("NoPadding").build());
                    gen.generateKey();
                }
                java.security.Key key=store.getKey(alias,null);
                javax.crypto.Cipher cipher=javax.crypto.Cipher.getInstance("AES/GCM/NoPadding");
                if(decrypt){
                    byte[] data=Base64.decode(input,Base64.NO_WRAP);
                    cipher.init(javax.crypto.Cipher.DECRYPT_MODE,key,new javax.crypto.spec.GCMParameterSpec(128,data,0,12));
                    return new String(cipher.doFinal(data,12,data.length-12),"UTF-8");
                }
                cipher.init(javax.crypto.Cipher.ENCRYPT_MODE,key);
                ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                bytes.write(cipher.getIV());
                bytes.write(cipher.doFinal(input.getBytes("UTF-8")));
                return Base64.encodeToString(bytes.toByteArray(),Base64.NO_WRAP);
            } catch(Exception e){return "";}
        }
        @JavascriptInterface public void print(String name, String html, boolean slides) {
            runOnUiThread(() -> printHtml(name, html, slides));
        }

        @JavascriptInterface public void save(String name, String data) {
            String lower = name.toLowerCase(Locale.ROOT);
            String type = lower.endsWith(".pptx") ? "application/vnd.openxmlformats-officedocument.presentationml.presentation"
                : lower.endsWith(".docx") ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                : lower.endsWith(".epub") ? "application/epub+zip"
                : lower.endsWith(".odt") ? "application/vnd.oasis.opendocument.text"
                : lower.endsWith(".html") ? "text/html" : lower.endsWith(".zip") ? "application/zip"
                : lower.endsWith(".json") ? "application/json"
                : lower.endsWith(".txt") ? "text/plain" : "text/markdown";
            byte[] content = Base64.decode(data, Base64.DEFAULT);
            runOnUiThread(() -> {
                if (pending != null || isDestroyed()) return;
                pending = content;
                startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name), SAVE);
            });
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if(request==3&&chooser!=null){
            chooser.onReceiveValue(result==RESULT_OK&&camera!=null?new Uri[]{camera}:null);
            chooser=null;
        }
        if (request == OPEN && chooser != null) {
            chooser.onReceiveValue(uri == null ? null : new Uri[]{uri});
            chooser = null;
        }
        if (request == SAVE && pending != null) {
            byte[] content = pending;
            pending = null;
            if (uri == null) return;
            writes.execute(() -> {
                try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                    if (out == null) throw new IOException();
                    out.write(content);
                } catch (IOException | SecurityException e) {
                    notifyUser("Export failed. Choose another destination.");
                    return;
                }
                notifyUser("File exported");
            });
        }
    }

    private void notifyUser(String message) {
        runOnUiThread(() -> Toast.makeText(this, message, Toast.LENGTH_SHORT).show());
    }

    @Override protected void onDestroy() {
        if (chooser != null) chooser.onReceiveValue(null);
        if(camera!=null)try{getContentResolver().delete(camera,null,null);}catch(RuntimeException ignored){}
        writes.shutdown();
        if (preview != null) { preview.destroy(); preview = null; }
        view.destroy();
        super.onDestroy();
    }
}
