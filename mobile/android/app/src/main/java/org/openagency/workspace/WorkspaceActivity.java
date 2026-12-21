package org.openagency.workspace;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.*;
import java.security.KeyStore;
import java.security.cert.X509Certificate;

public final class WorkspaceActivity extends Activity {
    private static final int PORT = 3443, MIC = 1, PICK = 2;
    private WebView web;
    private FrameLayout root;
    private String host;
    private PermissionRequest pendingMic;
    private ValueCallback<Uri[]> pendingFiles;
    private boolean active;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundResource(R.color.workspace_surface);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets bounds = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(bounds.left, bounds.top, bounds.right, bounds.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        connect(getPreferences(MODE_PRIVATE).getString("host",getString(R.string.laptop)));
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::back);
        }
    }

    private boolean trusted(Uri uri) {
        return "https".equals(uri.getScheme()) && host.equals(uri.getHost())
                && uri.getPort() == PORT && uri.getUserInfo() == null;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void connect(String address) {
        host = address;
        String origin = "https://" + host + ":" + PORT;
        disposeWeb();
        root.removeAllViews();
        TextView loading = label("Connecting to Open Agency…",19);
        root.addView(loading);
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (trusted(request.getUrl())) return false;
                if (request.isForMainFrame() && request.hasGesture()
                        && "https".equals(request.getUrl().getScheme())) {
                    Intent browser = new Intent(Intent.ACTION_VIEW, request.getUrl());
                    try { startActivity(browser); } catch (android.content.ActivityNotFoundException ignored) {}
                }
                return true;
            }

            @Override public void onReceivedClientCertRequest(WebView view, ClientCertRequest request) {
                if (!host.equals(request.getHost()) || request.getPort()!=PORT) {
                    request.cancel();
                    return;
                }
                try {
                    KeyStore.PrivateKeyEntry id = PairDevice.identity();
                    request.proceed(id.getPrivateKey(),
                            new X509Certificate[]{(X509Certificate)id.getCertificate()});
                } catch (Exception error) {
                    request.cancel();
                    offline(view,"Pair this installation from your laptop over USB.");
                }
            }

            @Override public void onPageCommitVisible(WebView view, String url) {
                if (web != view || !trusted(Uri.parse(url))) return;
                loading.setVisibility(View.GONE);
                getPreferences(MODE_PRIVATE).edit().putString("host",host).apply();
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) offline(view,
                        "Check that both devices are on the same Wi-Fi and the laptop gateway is running.");
            }
            @Override public void onReceivedSslError(WebView view, SslErrorHandler handler,
                    android.net.http.SslError error) {
                handler.cancel();
                if (trusted(Uri.parse(error.getUrl()))) {
                    offline(view, "This laptop could not be verified. Check its address or pair again over USB.");
                }
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 500)
                    offline(view,"Your laptop is reachable. Check that Open Agency is running on port 3000.");
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                String[] resources = request.getResources();
                if (!active || pendingMic != null || !trusted(request.getOrigin()) ||
                        resources.length != 1 || !PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0])) {
                    request.deny();
                } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                } else {
                    pendingMic = request;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MIC);
                }
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingMic == request) pendingMic = null;
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
                if (view!=web || view.getUrl()==null || !trusted(Uri.parse(view.getUrl())) || pendingFiles!=null) return false;
                Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                pendingFiles = result;
                try { startActivityForResult(picker,PICK); return true; }
                catch (android.content.ActivityNotFoundException error) { pendingFiles=null; return false; }
            }
        });
        root.addView(web);
        web.loadUrl(origin + "/workspace");
    }

    @Override public void onRequestPermissionsResult(int request, String[] names, int[] results) {
        super.onRequestPermissionsResult(request,names,results);
        if (request==MIC && pendingMic!=null) {
            // Android permission dialogs can pause the activity. Only fulfill the original audio request.
            if (results.length==1 && results[0]==PackageManager.PERMISSION_GRANTED && trusted(pendingMic.getOrigin()))
                pendingMic.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else pendingMic.deny();
            pendingMic=null;
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        if (request!=PICK || pendingFiles==null) return;
        Uri[] files = WebChromeClient.FileChooserParams.parseResult(result,data);
        if (files!=null) for (Uri file:files) {
            if (!"content".equals(file.getScheme())) { files=null; break; }
        }
        pendingFiles.onReceiveValue(files);
        pendingFiles=null;
    }

    private TextView label(String text, int size) {
        TextView label = new TextView(this);
        label.setText(text);
        label.setGravity(Gravity.CENTER);
        label.setTextSize(size);
        label.setPadding(0,18,0,18);
        return label;
    }

    private void offline(WebView source, String message) {
        root.post(() -> {
            if (source!=web) return;
            disposeWeb();
            root.removeAllViews();
            LinearLayout layout = new LinearLayout(this);
            int space = Math.round(28 * getResources().getDisplayMetrics().density);
            layout.setPadding(space,space,space,space);
            layout.setGravity(Gravity.CENTER);
            layout.setOrientation(LinearLayout.VERTICAL);
            TextView title = label("Open Agency",28);
            title.setTypeface(getResources().getFont(R.font.manrope));
            title.setFontVariationSettings("'wght' 630");
            title.setLetterSpacing(-0.035f);
            title.setTextColor(getColor(R.color.workspace_primary));
            layout.addView(title);
            layout.addView(label(message,17));
            EditText address = new EditText(this);
            address.setHint("Laptop Wi-Fi address");
            address.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI);
            address.setText(host);
            address.setSingleLine();
            layout.addView(address);
            Button retry = new Button(this);
            retry.setText(R.string.reconnect);
            retry.setAllCaps(false);
            retry.setBackgroundTintList(getColorStateList(R.color.workspace_primary));
            retry.setTextColor(getColor(R.color.workspace_on_primary));
            retry.setOnClickListener(v -> {
                String next = address.getText().toString().trim();
                if (!android.util.Patterns.IP_ADDRESS.matcher(next).matches()
                    || !next.matches("(10\\.|192\\.168\\.|172\\.(1[6-9]|2\\d|3[01])\\.).*")) {
                    address.setError("Enter a private IPv4 address");
                    return;
                }
                connect(next);
            });
            layout.addView(retry);
            root.addView(layout);
        });
    }

    private void back() {
        if (web!=null && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }
    @Override public void onBackPressed() { back(); }
    @Override protected void onResume() {
        super.onResume();
        active=true;
        if (web!=null) web.onResume();
    }
    @Override protected void onPause() {
        active=false;
        if (web!=null) web.onPause();
        super.onPause();
    }
    private void disposeWeb() {
        if (pendingMic!=null) { pendingMic.deny(); pendingMic=null; }
        if (pendingFiles!=null) { pendingFiles.onReceiveValue(null); pendingFiles=null; }
        if (web!=null) {
            root.removeView(web);
            web.destroy();
            web=null;
        }
    }
    @Override protected void onDestroy() { disposeWeb(); super.onDestroy(); }
}
