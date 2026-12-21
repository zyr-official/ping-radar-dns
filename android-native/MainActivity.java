package com.zyrofficial.pingradardns;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.VpnService;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.TextView;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;

import com.adivery.sdk.Adivery;
import com.adivery.sdk.AdiveryAdListener;
import com.adivery.sdk.AdiveryNativeAdView;
import com.getcapacitor.BridgeActivity;

import java.util.ArrayList;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "PingRadarMain";
    private static final String DEFAULT_APP_ID = "896e0e81-034a-4fde-a7dc-0ec6c5188aa0";
    private static final String DEFAULT_ENTRY_PLACEMENT = "8cd2e682-3b88-4406-ae35-1da0e6c411e1";
    private static final String DEFAULT_CONNECT_PLACEMENT = "b4b65a71-d21b-4a4a-b0b4-9ec905f4be19";
    private static final long AD_WAIT_TIMEOUT_MS = 3500L;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private volatile boolean adiveryConfigured = false;
    private volatile String activeAdMode = null; // "entry" or "connect"
    private volatile boolean waitingForAdReturn = false;
    private volatile boolean wasPausedAfterAdClick = false;
    private volatile boolean xClickedForCurrentAd = false;

    private FrameLayout adOverlayContainer = null;
    private AdiveryNativeAdView activeNativeAdView = null;
    private Runnable loadTimeoutRunnable = null;

    private ArrayList<String> pendingDnsList = null;
    private String pendingServerName = "";

    private final ActivityResultLauncher<Intent> vpnPermissionLauncher =
            registerForActivityResult(
                    new ActivityResultContracts.StartActivityForResult(),
                    result -> {
                        if (result.getResultCode() == Activity.RESULT_OK && pendingDnsList != null) {
                            startDnsVpnService(pendingDnsList, pendingServerName);
                            evalJs("window.__onNativeDnsState && window.__onNativeDnsState(true);");
                        } else {
                            evalJs("window.__onNativeDnsState && window.__onNativeDnsState(false, 'مجوز VPN اندروید تایید نشد.');");
                        }
                    }
            );

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Keep WebView remote debugging disabled in all builds.
        WebView.setWebContentsDebuggingEnabled(false);

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.addJavascriptInterface(new NativeAdiveryBridge(), "AndroidAdivery");
            webView.addJavascriptInterface(new NativeDnsBridge(), "AndroidDns");
            webView.reload();
        }

        initAdiveryInternal(DEFAULT_APP_ID);
    }

    @Override
    public void onPause() {
        super.onPause();
        if (waitingForAdReturn) {
            wasPausedAfterAdClick = true;
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (waitingForAdReturn && wasPausedAfterAdClick) {
            String finishedMode = activeAdMode;
            waitingForAdReturn = false;
            wasPausedAfterAdClick = false;
            xClickedForCurrentAd = false;
            hideAndDestroyAdOverlay();
            dispatchAdSuccess(finishedMode);
        }
    }

    @Override
    public void onDestroy() {
        cancelLoadTimeout();
        hideAndDestroyAdOverlay();
        super.onDestroy();
    }

    private void initAdiveryInternal(String appId) {
        if (adiveryConfigured) return;
        try {
            String targetAppId = (appId != null && !appId.isEmpty()) ? appId : DEFAULT_APP_ID;
            Adivery.configure(getApplication(), targetAppId);
            adiveryConfigured = true;
        } catch (Exception e) {
            Log.e(TAG, "Adivery init exception", e);
        }
    }

    private void cancelLoadTimeout() {
        if (loadTimeoutRunnable != null) {
            mainHandler.removeCallbacks(loadTimeoutRunnable);
            loadTimeoutRunnable = null;
        }
    }

    private void hideAndDestroyAdOverlay() {
        cancelLoadTimeout();
        activeAdMode = null;
        activeNativeAdView = null;
        if (adOverlayContainer != null) {
            try {
                ViewGroup parent = (ViewGroup) adOverlayContainer.getParent();
                if (parent != null) {
                    parent.removeView(adOverlayContainer);
                }
            } catch (Exception ignored) {
            }
            adOverlayContainer = null;
        }
    }

    private void dispatchAdSuccess(String mode) {
        if ("entry".equals(mode)) {
            evalJs("window.__onAdiveryEntryClosed && window.__onAdiveryEntryClosed();");
        } else if ("connect".equals(mode)) {
            evalJs("window.__onAdiveryConnectResult && window.__onAdiveryConnectResult(true);");
        }
    }

    private void dispatchAdFallback(String mode) {
        if ("entry".equals(mode)) {
            evalJs("window.__onAdiveryEntryFallback && window.__onAdiveryEntryFallback();");
        } else if ("connect".equals(mode)) {
            evalJs("window.__onAdiveryConnectFallback && window.__onAdiveryConnectFallback();");
        }
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value,
                getResources().getDisplayMetrics()
        ));
    }

    private void showFullscreenNativeOverlay(String mode, String placementId) {
        hideAndDestroyAdOverlay();

        activeAdMode = mode;
        waitingForAdReturn = false;
        wasPausedAfterAdClick = false;
        xClickedForCurrentAd = false;

        try {
            FrameLayout overlay = new FrameLayout(this);
            overlay.setLayoutParams(new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
            ));
            overlay.setBackgroundColor(Color.parseColor("#E6040812"));
            overlay.setClickable(true);
            overlay.setFocusable(true);
            // Invisible until ad loads so AdiveryNativeAdView gets measured properly
            overlay.setVisibility(View.INVISIBLE);

            // Red X Close button at top-left (triggers advertiser site first)
            TextView closeBtn = new TextView(this);
            closeBtn.setText("✕");
            closeBtn.setTextColor(Color.parseColor("#EF4444"));
            closeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 24);
            closeBtn.setGravity(Gravity.CENTER);
            FrameLayout.LayoutParams closeParams = new FrameLayout.LayoutParams(dp(48), dp(48));
            closeParams.gravity = Gravity.TOP | Gravity.LEFT;
            closeParams.setMargins(dp(16), dp(20), dp(16), dp(16));
            closeBtn.setLayoutParams(closeParams);

            // Native Ad View centered in screen
            AdiveryNativeAdView nativeAdView = new AdiveryNativeAdView(this);
            FrameLayout.LayoutParams adParams = new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
            );
            adParams.gravity = Gravity.CENTER;
            adParams.setMargins(dp(12), dp(64), dp(12), dp(24));
            nativeAdView.setLayoutParams(adParams);
            nativeAdView.setPlacementId(placementId);

            int layoutResId = getResources().getIdentifier(
                    "adivery_fullscreen_native",
                    "layout",
                    getPackageName()
            );
            if (layoutResId == 0) {
                dispatchAdFallback(mode);
                return;
            }
            nativeAdView.setNativeAdLayout(layoutResId);

            nativeAdView.setListener(new AdiveryAdListener() {
                @Override
                public void onAdLoaded() {
                    if (!mode.equals(activeAdMode) || adOverlayContainer == null) return;
                    cancelLoadTimeout();
                    overlay.setVisibility(View.VISIBLE);
                    overlay.bringToFront();
                }

                @Override
                public void onAdShown() {
                    Log.d(TAG, "Adivery native ad shown: " + placementId);
                }

                @Override
                public void onAdClicked() {
                    xClickedForCurrentAd = true;
                    waitingForAdReturn = true;
                }

                @Override
                public void onError(@NonNull String reason) {
                    Log.w(TAG, "Adivery native ad error (" + placementId + "): " + reason);
                    if (mode.equals(activeAdMode)) {
                        hideAndDestroyAdOverlay();
                        dispatchAdFallback(mode);
                    }
                }
            });

            closeBtn.setOnClickListener(v -> {
                if (!xClickedForCurrentAd) {
                    xClickedForCurrentAd = true;
                    waitingForAdReturn = true;
                    wasPausedAfterAdClick = false;

                    boolean triggered = triggerNativeAdClick(nativeAdView);
                    if (!triggered) {
                        // Safe exit if ad CTA wasn't bound
                        waitingForAdReturn = false;
                        String finishedMode = activeAdMode;
                        hideAndDestroyAdOverlay();
                        dispatchAdSuccess(finishedMode);
                    }
                } else {
                    // Second tap always dismisses cleanly if browser intent did not pause activity
                    waitingForAdReturn = false;
                    wasPausedAfterAdClick = false;
                    String finishedMode = activeAdMode;
                    hideAndDestroyAdOverlay();
                    dispatchAdSuccess(finishedMode);
                }
            });

            overlay.addView(nativeAdView);
            overlay.addView(closeBtn);

            addContentView(overlay, new ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
            ));

            adOverlayContainer = overlay;
            activeNativeAdView = nativeAdView;

            loadTimeoutRunnable = () -> {
                if (mode.equals(activeAdMode) && overlay.getVisibility() != View.VISIBLE) {
                    Log.w(TAG, "Adivery native ad load timeout for " + placementId);
                    hideAndDestroyAdOverlay();
                    dispatchAdFallback(mode);
                }
            };
            mainHandler.postDelayed(loadTimeoutRunnable, AD_WAIT_TIMEOUT_MS);

            nativeAdView.post(nativeAdView::loadAd);
        } catch (Exception e) {
            Log.e(TAG, "Failed to render Adivery native overlay", e);
            hideAndDestroyAdOverlay();
            dispatchAdFallback(mode);
        }
    }

    private boolean triggerNativeAdClick(AdiveryNativeAdView nativeAdView) {
        if (nativeAdView == null) return false;
        try {
            int ctaId = getResources().getIdentifier("adivery_call_to_action", "id", getPackageName());
            if (ctaId != 0) {
                View cta = nativeAdView.findViewById(ctaId);
                if (cta != null && cta.performClick()) {
                    return true;
                }
            }
            int wrapperId = getResources().getIdentifier("adivery_wrapper", "id", getPackageName());
            if (wrapperId != 0) {
                View wrapper = nativeAdView.findViewById(wrapperId);
                if (wrapper != null && wrapper.performClick()) {
                    return true;
                }
            }
            return nativeAdView.performClick();
        } catch (Exception e) {
            Log.w(TAG, "triggerNativeAdClick error", e);
            return false;
        }
    }

    private void startDnsVpnService(ArrayList<String> dnsList, String serverName) {
        try {
            Intent serviceIntent = new Intent(this, DnsVpnService.class);
            serviceIntent.setAction(DnsVpnService.ACTION_CONNECT);
            serviceIntent.putStringArrayListExtra(DnsVpnService.EXTRA_DNS_LIST, dnsList);
            serviceIntent.putExtra(DnsVpnService.EXTRA_SERVER_NAME, serverName);
            startService(serviceIntent);
        } catch (Exception e) {
            Log.w(TAG, "Failed to start DnsVpnService", e);
        }
    }

    private void evalJs(String js) {
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    public class NativeAdiveryBridge {
        @JavascriptInterface
        public void configure(String appId) {
            runOnUiThread(() -> initAdiveryInternal(appId));
        }

        @JavascriptInterface
        public void showEntryAd(String placementId) {
            runOnUiThread(() -> {
                if (!adiveryConfigured) {
                    initAdiveryInternal(DEFAULT_APP_ID);
                }
                String targetPlacement = (placementId != null && !placementId.isEmpty())
                        ? placementId
                        : DEFAULT_ENTRY_PLACEMENT;
                showFullscreenNativeOverlay("entry", targetPlacement);
            });
        }

        @JavascriptInterface
        public void showConnectAd(String placementId) {
            runOnUiThread(() -> {
                if (!adiveryConfigured) {
                    initAdiveryInternal(DEFAULT_APP_ID);
                }
                String targetPlacement = (placementId != null && !placementId.isEmpty())
                        ? placementId
                        : DEFAULT_CONNECT_PLACEMENT;
                showFullscreenNativeOverlay("connect", targetPlacement);
            });
        }
    }

    public class NativeDnsBridge {
        @JavascriptInterface
        public void connectDns(
                String primaryIp,
                String backup1,
                String backup2,
                String backup3,
                String backup4,
                String serverName
        ) {
            runOnUiThread(() -> {
                ArrayList<String> list = new ArrayList<>();
                if (primaryIp != null && !primaryIp.trim().isEmpty()) list.add(primaryIp.trim());
                if (backup1 != null && !backup1.trim().isEmpty()) list.add(backup1.trim());
                if (backup2 != null && !backup2.trim().isEmpty()) list.add(backup2.trim());
                if (backup3 != null && !backup3.trim().isEmpty()) list.add(backup3.trim());
                if (backup4 != null && !backup4.trim().isEmpty()) list.add(backup4.trim());

                pendingDnsList = list;
                pendingServerName = serverName != null ? serverName : "";

                Intent vpnIntent = VpnService.prepare(MainActivity.this);
                if (vpnIntent != null) {
                    vpnPermissionLauncher.launch(vpnIntent);
                } else {
                    startDnsVpnService(list, pendingServerName);
                    evalJs("window.__onNativeDnsState && window.__onNativeDnsState(true);");
                }
            });
        }

        @JavascriptInterface
        public void disconnectDns() {
            runOnUiThread(() -> {
                Intent serviceIntent = new Intent(MainActivity.this, DnsVpnService.class);
                serviceIntent.setAction(DnsVpnService.ACTION_DISCONNECT);
                startService(serviceIntent);
            });
        }

        @JavascriptInterface
        public boolean isConnected() {
            return DnsVpnService.isRunning();
        }
    }
        }
