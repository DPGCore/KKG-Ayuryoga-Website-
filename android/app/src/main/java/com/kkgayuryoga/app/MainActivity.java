package com.kkgayuryoga.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

/**
 * KKG AyurYoga: shows the website in a full-screen WebView.
 * Pages of the site stay inside the app; WhatsApp, email, book stores and other
 * sites open in the phone's own apps.
 */
public class MainActivity extends Activity {

    /** The live website. Pages under this address open inside the app. */
    static final String HOME = "https://dpgcore.github.io/KKG-Ayuryoga-Website-/";
    /** Supabase handles log-in, email links and password resets for the site. */
    static final String ACCOUNTS_HOST = "knhmgrbfmnyiragviccv.supabase.co";

    private WebView web;
    private ProgressBar progress;
    private boolean showingError = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        FrameLayout root = new FrameLayout(this);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        progress.setProgressTintList(android.content.res.ColorStateList.valueOf(0xFFD9A21B));
        int barHeight = (int) (3 * getResources().getDisplayMetrics().density);
        FrameLayout.LayoutParams barParams = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, barHeight);
        progress.setLayoutParams(barParams);
        progress.setScaleY(1.5f);
        root.addView(progress);
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);           // booking forms, accounts and the clock need it
        s.setDomStorageEnabled(true);           // keeps the user logged in
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportMultipleWindows(false);     // "open in new tab" links come back through shouldOverrideUrlLoading
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " KKGAyurYogaApp/" + appVersion());
        CookieManager.getInstance().setAcceptCookie(true);

        web.setWebViewClient(new SiteClient());
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView view, int p) {
                progress.setProgress(p);
                progress.setVisibility(p < 100 ? View.VISIBLE : View.GONE);
            }
        });

        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBackOrClose);
        }

        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else open(getIntent());
    }

    private String appVersion() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; }
        catch (Exception e) { return "1"; }
    }

    /** Opens the page the app was launched with (a site link), or the home page. */
    private void open(Intent intent) {
        Uri data = intent != null ? intent.getData() : null;
        web.loadUrl(data != null && isSitePage(data) ? data.toString() : HOME);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.getData() != null) open(intent);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        web.saveState(outState);
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        goBackOrClose();
    }

    private void goBackOrClose() {
        if (showingError) { showingError = false; web.loadUrl(HOME); return; }
        if (web.canGoBack()) web.goBack();
        else finish();
    }

    @Override
    protected void onDestroy() {
        if (web != null) { web.stopLoading(); web.destroy(); }
        super.onDestroy();
    }

    static boolean isSitePage(Uri u) {
        String scheme = u.getScheme(), host = u.getHost(), path = u.getPath();
        if (!"https".equals(scheme) || host == null) return false;
        if (host.equals(ACCOUNTS_HOST)) return true;   // email confirmation and password reset links
        return host.equals("dpgcore.github.io") && path != null && path.startsWith("/KKG-Ayuryoga-Website-");
    }

    /** Hands a link to the right app: WhatsApp, email, a store, or the browser. */
    private void openOutside(Uri u) {
        try {
            Intent i = "mailto".equals(u.getScheme()) ? new Intent(Intent.ACTION_SENDTO, u) : new Intent(Intent.ACTION_VIEW, u);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.no_app, Toast.LENGTH_LONG).show();
        }
    }

    private class SiteClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            String scheme = u.getScheme();
            if ("intent".equals(scheme)) {
                try {
                    Intent i = Intent.parseUri(u.toString(), Intent.URI_INTENT_SCHEME);
                    i.addCategory(Intent.CATEGORY_BROWSABLE);
                    i.setComponent(null);
                    i.setSelector(null);
                    startActivity(i);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, R.string.no_app, Toast.LENGTH_LONG).show();
                }
                return true;
            }
            if (isSitePage(u)) return false;   // stay in the app
            openOutside(u);
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            if (!url.startsWith("data:")) showingError = false;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            showingError = true;
            String retry = request.getUrl() != null ? request.getUrl().toString() : HOME;
            view.loadDataWithBaseURL(HOME, offlinePage(retry), "text/html", "utf-8", null);
        }
    }

    private String offlinePage(String retryUrl) {
        String safe = retryUrl.replace("\\", "").replace("'", "").replace("\"", "").replace("<", "").replace(">", "");
        return "<!doctype html><html><head><meta name=viewport content='width=device-width,initial-scale=1'>"
            + "<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;"
            + "background:#edf0e6;color:#18221c;font-family:sans-serif;text-align:center;padding:24px;box-sizing:border-box}"
            + "h1{color:#1f3b2d;font-weight:400;font-size:26px;margin:16px 0 8px}p{color:#55625a;margin:0 0 24px;line-height:1.5}"
            + "a{display:inline-block;background:#1f3b2d;color:#fff;text-decoration:none;padding:12px 28px;border-radius:999px;font-weight:600}</style></head>"
            + "<body><div><svg width=64 height=64 viewBox='0 0 40 40'><circle cx=20 cy=20 r=19 fill='#1f3b2d'/>"
            + "<path d='M20 6c6 7 6 21 0 28C14 27 14 13 20 6z' fill='#d9a21b'/></svg>"
            + "<h1>" + getString(R.string.offline_title) + "</h1><p>" + getString(R.string.offline_text) + "</p>"
            + "<a href='" + safe + "'>" + getString(R.string.try_again) + "</a></div></body></html>";
    }
}
