package com.pallettick.app;

import android.os.Bundle;
import android.view.View;
import android.view.ViewTreeObserver;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    private ViewTreeObserver.OnGlobalLayoutListener globalLayoutListener;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        final View decorView = getWindow().getDecorView();

        if (getBridge() != null) {
            getBridge().addWebViewListener(new WebViewListener() {
                @Override
                public void onPageCommitVisible(WebView view, String url) {
                    ViewCompat.requestApplyInsets(decorView);
                    syncSafeAreaInsetsToWebView();
                }

                @Override
                public void onPageLoaded(WebView webView) {
                    ViewCompat.requestApplyInsets(decorView);
                    syncSafeAreaInsetsToWebView();
                }
            });
        }

        globalLayoutListener = () -> syncSafeAreaInsetsToWebView();
        decorView.getViewTreeObserver().addOnGlobalLayoutListener(globalLayoutListener);
    }

    @Override
    public void onResume() {
        super.onResume();
        final View decorView = getWindow().getDecorView();
        ViewCompat.requestApplyInsets(decorView);
        decorView.post(this::syncSafeAreaInsetsToWebView);
    }

    @Override
    public void onDestroy() {
        if (globalLayoutListener != null && getWindow() != null) {
            View decorView = getWindow().getDecorView();
            if (decorView.getViewTreeObserver().isAlive()) {
                decorView.getViewTreeObserver().removeOnGlobalLayoutListener(globalLayoutListener);
            }
        }
        super.onDestroy();
    }

    /**
     * Synchronizes Android WindowInsets (status bar, display cutout, and 3-button / gesture
     * navigation bar) into CSS custom properties on document.documentElement.
     * Subtracts any native padding already applied to DecorView so there is never double padding.
     */
    private void syncSafeAreaInsetsToWebView() {
        if (getBridge() == null || getBridge().getWebView() == null || getWindow() == null) {
            return;
        }

        final View decorView = getWindow().getDecorView();
        final WindowInsetsCompat rootInsets = ViewCompat.getRootWindowInsets(decorView);
        if (rootInsets == null) {
            return;
        }

        final Insets systemBars = rootInsets.getInsets(
            WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
        );
        final boolean imeVisible = rootInsets.isVisible(WindowInsetsCompat.Type.ime());

        final float density = getResources().getDisplayMetrics().density > 0
            ? getResources().getDisplayMetrics().density
            : 1f;

        final int unconsumedTopPx = Math.max(0, systemBars.top - decorView.getPaddingTop());
        final int unconsumedRightPx = Math.max(0, systemBars.right - decorView.getPaddingRight());
        final int unconsumedBottomPx = imeVisible
            ? 0
            : Math.max(0, systemBars.bottom - decorView.getPaddingBottom());
        final int unconsumedLeftPx = Math.max(0, systemBars.left - decorView.getPaddingLeft());

        final int topDp = Math.round(unconsumedTopPx / density);
        final int rightDp = Math.round(unconsumedRightPx / density);
        final int bottomDp = Math.round(unconsumedBottomPx / density);
        final int leftDp = Math.round(unconsumedLeftPx / density);

        final String script = String.format(
            Locale.US,
            "try {" +
            "var r = document.documentElement;" +
            "if (r) {" +
            "r.style.setProperty('--safe-area-inset-top', '%dpx');" +
            "r.style.setProperty('--safe-area-inset-right', '%dpx');" +
            "r.style.setProperty('--safe-area-inset-bottom', '%dpx');" +
            "r.style.setProperty('--safe-area-inset-left', '%dpx');" +
            "}" +
            "} catch (e) {}",
            topDp,
            rightDp,
            bottomDp,
            leftDp
        );

        getBridge().executeOnMainThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(script, null);
            }
        });
    }
}
