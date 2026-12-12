package com.yds.sorufiltreleme;

import android.content.res.Configuration;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GooglePlayBillingPlugin.class);
        registerPlugin(InAppReviewPlugin.class);
        super.onCreate(savedInstanceState);
        applySystemFontScale();
    }

    @Override
    public void onResume() {
        super.onResume();
        applySystemFontScale();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applySystemFontScale();
    }

    private void applySystemFontScale() {
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                WebView webView = getBridge().getWebView();
                WebSettings settings = webView.getSettings();
                float fontScale = getResources().getConfiguration().fontScale;
                // Telefonun sistem yazı boyutuna (fontScale) göre WebView metin ölçeğini uyarla
                // Aşırı küçük (< 0.88) veya tasarım düzenini bozacak aşırı büyük (> 1.25) durumları sınırla (clamp)
                float clampedScale = Math.max(0.88f, Math.min(1.25f, fontScale));
                int textZoom = Math.round(clampedScale * 100);
                settings.setTextZoom(textZoom);
            }
        } catch (Exception ignored) {
        }
    }
}
