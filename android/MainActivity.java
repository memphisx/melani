package io.github.memphisx.melani;

import android.app.Activity;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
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
    private WebView view;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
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
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) {
                Uri uri = r.getUrl();
                String path = uri.getPath();
                if (uri.toString().startsWith(ORIGIN) && path != null && !path.contains("..")) {
                    String name = path.equals("/") ? "index.html" : path.substring(1);
                    String ext = name.substring(name.lastIndexOf('.') + 1);
                    String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                    if (ext.equals("js")) type = "text/javascript";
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
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = callback;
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

    public final class Exporter {
        @JavascriptInterface public void save(String name, String data) {
            String lower = name.toLowerCase(Locale.ROOT);
            String type = lower.endsWith(".pptx") ? "application/vnd.openxmlformats-officedocument.presentationml.presentation"
                : lower.endsWith(".docx") ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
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
        writes.shutdown();
        view.destroy();
        super.onDestroy();
    }
}
