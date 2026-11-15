package com.pallettick.app;

import android.app.AlertDialog;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.ViewTreeObserver;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    private ViewTreeObserver.OnGlobalLayoutListener globalLayoutListener;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        final View decorView = getWindow().getDecorView();

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new PalletTickNativeBridge(), "PalletTickNative");
        }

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
            "if (window.PalletTickNative && !window.__ptPrintPatched) {" +
            "window.__ptPrintPatched = true;" +
            "window.print = function() { window.PalletTickNative.printCurrentWebView(document.title || 'Pallet-Tick'); };" +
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

    private String sanitizeFileName(String rawName, String fallbackExt) {
        if (rawName == null || rawName.trim().isEmpty()) {
            return "PalletTick_Export_" + System.currentTimeMillis() + fallbackExt;
        }
        String cleaned = rawName.trim().replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!cleaned.toLowerCase(Locale.US).endsWith(fallbackExt.toLowerCase(Locale.US))) {
            cleaned = cleaned + fallbackExt;
        }
        return cleaned;
    }

    private byte[] decodeBase64Payload(String base64Data) {
        if (base64Data == null) return new byte[0];
        String cleaned = base64Data.trim();
        int commaIdx = cleaned.indexOf(',');
        if (commaIdx >= 0) {
            cleaned = cleaned.substring(commaIdx + 1);
        }
        return Base64.decode(cleaned, Base64.DEFAULT);
    }

    private File writeBytesToCacheFile(byte[] bytes, String fileName) throws Exception {
        File exportDir = new File(getCacheDir(), "exports");
        if (!exportDir.exists()) {
            exportDir.mkdirs();
        }
        File outFile = new File(exportDir, fileName);
        try (FileOutputStream fos = new FileOutputStream(outFile)) {
            fos.write(bytes);
            fos.flush();
        }
        return outFile;
    }

    private boolean saveBytesToDownloads(byte[] bytes, String fileName, String mimeType) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
                values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.Downloads.IS_PENDING, 1);

                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri != null) {
                    try (OutputStream os = resolver.openOutputStream(uri)) {
                        if (os != null) {
                            os.write(bytes);
                            os.flush();
                        }
                    }
                    values.clear();
                    values.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                    return true;
                }
            } else {
                File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (downloadsDir != null && (downloadsDir.exists() || downloadsDir.mkdirs())) {
                    File destFile = new File(downloadsDir, fileName);
                    try (FileOutputStream fos = new FileOutputStream(destFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    return true;
                }
            }
        } catch (Exception ignored) {
            // Fallback to cache file sharing/printing if MediaStore write fails
        }
        return false;
    }

    private void printPdfFile(final File pdfFile, final String jobName) {
        try {
            PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
            if (printManager == null) {
                shareFileViaChooser(pdfFile, "application/pdf", "Share PDF Report");
                return;
            }

            PrintDocumentAdapter adapter = new PrintDocumentAdapter() {
                @Override
                public void onLayout(
                    PrintAttributes oldAttributes,
                    PrintAttributes newAttributes,
                    CancellationSignal cancellationSignal,
                    LayoutResultCallback callback,
                    Bundle extras
                ) {
                    if (cancellationSignal != null && cancellationSignal.isCanceled()) {
                        callback.onLayoutCancelled();
                        return;
                    }
                    PrintDocumentInfo info = new PrintDocumentInfo.Builder(jobName)
                        .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
                        .setPageCount(PrintDocumentInfo.PAGE_COUNT_UNKNOWN)
                        .build();
                    callback.onLayoutFinished(info, true);
                }

                @Override
                public void onWrite(
                    PageRange[] pages,
                    ParcelFileDescriptor destination,
                    CancellationSignal cancellationSignal,
                    WriteResultCallback callback
                ) {
                    try (
                        InputStream in = new FileInputStream(pdfFile);
                        OutputStream out = new FileOutputStream(destination.getFileDescriptor())
                    ) {
                        byte[] buf = new byte[8192];
                        int len;
                        while ((len = in.read(buf)) > 0) {
                            if (cancellationSignal != null && cancellationSignal.isCanceled()) {
                                callback.onWriteCancelled();
                                return;
                            }
                            out.write(buf, 0, len);
                        }
                        out.flush();
                        callback.onWriteFinished(new PageRange[] { PageRange.ALL_PAGES });
                    } catch (Exception e) {
                        callback.onWriteFailed(e.getMessage());
                    }
                }
            };

            printManager.print(jobName, adapter, new PrintAttributes.Builder().build());
        } catch (Exception e) {
            shareFileViaChooser(pdfFile, "application/pdf", "Share PDF Report");
        }
    }

    private void shareFileViaChooser(File file, String mimeType, String chooserTitle) {
        try {
            Uri contentUri = FileProvider.getUriForFile(
                this,
                getApplicationContext().getPackageName() + ".fileprovider",
                file
            );
            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType(mimeType);
            shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(shareIntent, chooserTitle);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(chooser);
        } catch (Exception e) {
            Toast.makeText(this, "Unable to share file: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private void openPdfViewerOrPrint(File pdfFile, String jobName) {
        try {
            Uri contentUri = FileProvider.getUriForFile(
                this,
                getApplicationContext().getPackageName() + ".fileprovider",
                pdfFile
            );
            Intent viewIntent = new Intent(Intent.ACTION_VIEW);
            viewIntent.setDataAndType(contentUri, "application/pdf");
            viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NO_HISTORY);
            startActivity(viewIntent);
        } catch (Exception e) {
            // If no external PDF viewer app is installed, open Android's native Print / PDF preview
            printPdfFile(pdfFile, jobName);
        }
    }

    public class PalletTickNativeBridge {

        @JavascriptInterface
        public void exportOrPrintPdf(final String base64Data, final String filename) {
            runOnUiThread(() -> {
                try {
                    final String safeName = sanitizeFileName(filename, ".pdf");
                    final byte[] pdfBytes = decodeBase64Payload(base64Data);
                    if (pdfBytes.length == 0) {
                        Toast.makeText(MainActivity.this, "PDF generation returned empty data.", Toast.LENGTH_SHORT).show();
                        return;
                    }

                    final File cacheFile = writeBytesToCacheFile(pdfBytes, safeName);
                    final boolean savedToDownloads = saveBytesToDownloads(pdfBytes, safeName, "application/pdf");

                    if (savedToDownloads) {
                        Toast.makeText(
                            MainActivity.this,
                            "Saved to Downloads: " + safeName,
                            Toast.LENGTH_SHORT
                        ).show();
                    }

                    if (isFinishing() || isDestroyed()) {
                        printPdfFile(cacheFile, safeName);
                        return;
                    }

                    new AlertDialog.Builder(MainActivity.this)
                        .setTitle("PDF Report Ready")
                        .setMessage(
                            (savedToDownloads
                                ? "Saved to Downloads:\n" + safeName + "\n\n"
                                : "File prepared:\n" + safeName + "\n\n") +
                            "Choose how you would like to handle this PDF report:"
                        )
                        .setPositiveButton("Print / Save PDF", (dialog, which) -> printPdfFile(cacheFile, safeName))
                        .setNeutralButton("Share PDF", (dialog, which) -> shareFileViaChooser(cacheFile, "application/pdf", "Share PDF Report"))
                        .setNegativeButton("Open PDF", (dialog, which) -> openPdfViewerOrPrint(cacheFile, safeName))
                        .show();
                } catch (Exception e) {
                    Toast.makeText(
                        MainActivity.this,
                        "Failed to export PDF: " + e.getMessage(),
                        Toast.LENGTH_LONG
                    ).show();
                }
            });
        }

        @JavascriptInterface
        public void exportFile(final String base64Data, final String filename, final String mimeType) {
            runOnUiThread(() -> {
                try {
                    final String ext = filename != null && filename.contains(".")
                        ? filename.substring(filename.lastIndexOf('.'))
                        : ".dat";
                    final String safeName = sanitizeFileName(filename, ext);
                    final String safeMime = (mimeType != null && !mimeType.trim().isEmpty())
                        ? mimeType.trim()
                        : "application/octet-stream";
                    final byte[] bytes = decodeBase64Payload(base64Data);
                    if (bytes.length == 0) {
                        Toast.makeText(MainActivity.this, "Export file is empty.", Toast.LENGTH_SHORT).show();
                        return;
                    }

                    final File cacheFile = writeBytesToCacheFile(bytes, safeName);
                    final boolean savedToDownloads = saveBytesToDownloads(bytes, safeName, safeMime);

                    if (savedToDownloads) {
                        Toast.makeText(
                            MainActivity.this,
                            "Saved to Downloads: " + safeName,
                            Toast.LENGTH_LONG
                        ).show();
                    }

                    shareFileViaChooser(cacheFile, safeMime, "Export " + safeName);
                } catch (Exception e) {
                    Toast.makeText(
                        MainActivity.this,
                        "Failed to export file: " + e.getMessage(),
                        Toast.LENGTH_LONG
                    ).show();
                }
            });
        }

        @JavascriptInterface
        public void printCurrentWebView(final String jobName) {
            runOnUiThread(() -> {
                try {
                    if (getBridge() == null || getBridge().getWebView() == null) return;
                    WebView webView = getBridge().getWebView();
                    PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                    if (printManager != null) {
                        String safeJob = (jobName != null && !jobName.trim().isEmpty())
                            ? jobName.trim()
                            : "Pallet-Tick Sheet";
                        PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(safeJob);
                        printManager.print(safeJob, adapter, new PrintAttributes.Builder().build());
                    }
                } catch (Exception e) {
                    Toast.makeText(
                        MainActivity.this,
                        "Unable to open Android Print dialog: " + e.getMessage(),
                        Toast.LENGTH_LONG
                    ).show();
                }
            });
        }
    }
}
