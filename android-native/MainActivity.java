package com.zyrofficial.pingradardns;

import android.app.Activity;
import android.content.Intent;
import android.net.VpnService;
import android.os.Bundle;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;

import com.getcapacitor.BridgeActivity;

import java.util.ArrayList;

import ir.tapsell.plus.AdRequestCallback;
import ir.tapsell.plus.AdShowListener;
import ir.tapsell.plus.TapsellPlus;
import ir.tapsell.plus.TapsellPlusInitListener;
import ir.tapsell.plus.model.AdNetworkError;
import ir.tapsell.plus.model.AdNetworks;
import ir.tapsell.plus.model.TapsellPlusAdModel;
import ir.tapsell.plus.model.TapsellPlusErrorModel;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "PingRadarMain";
    private static final String DEFAULT_APP_KEY =
            "cidhbdsmrmohtjhcnbqrmcesdjkbfpoteildbghqqnqthksmttcdakqctgnccpfahaibgi";
    private static final String DEFAULT_ENTRY_ZONE = "6b1d2a5812a52b386e5f0e23";
    private static final String DEFAULT_VIDEO_ZONE = "6b1d2a8f7f32831103c8a67b";

    private volatile boolean tapsellReady = false;
    private volatile boolean tapsellFailed = false;
    private volatile String pendingEntryZone = null;
    private volatile String preloadedEntryResponseId = null;
    private volatile String preloadedVideoResponseId = null;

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

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.addJavascriptInterface(new NativeTapsellBridge(), "AndroidTapsell");
            webView.addJavascriptInterface(new NativeDnsBridge(), "AndroidDns");
            webView.reload();
        }

        initTapsellInternal(DEFAULT_APP_KEY);
    }

    private void initTapsellInternal(String appKey) {
        try {
            TapsellPlus.initialize(this, appKey, new TapsellPlusInitListener() {
                @Override
                public void onInitializeSuccess(AdNetworks adNetworks) {
                    tapsellReady = true;
                    tapsellFailed = false;
                    TapsellPlus.setGDPRConsent(MainActivity.this, true);
                    preloadInterstitial(DEFAULT_ENTRY_ZONE);
                    preloadRewardedVideo(DEFAULT_VIDEO_ZONE);

                    if (pendingEntryZone != null) {
                        String z = pendingEntryZone;
                        pendingEntryZone = null;
                        requestAndShowInterstitial(z);
                    }
                }

                @Override
                public void onInitializeFailed(AdNetworks adNetworks, AdNetworkError adNetworkError) {
                    tapsellFailed = true;
                    Log.e(TAG, "Tapsell init failed: " + (adNetworkError != null ? adNetworkError.getErrorMessage() : ""));
                    if (pendingEntryZone != null) {
                        pendingEntryZone = null;
                        evalJs("window.__onTapsellEntryFallback && window.__onTapsellEntryFallback();");
                    }
                }
            });
        } catch (Exception e) {
            tapsellFailed = true;
            Log.e(TAG, "Tapsell init exception", e);
        }
    }

    private void preloadInterstitial(String zoneId) {
        TapsellPlus.requestInterstitialAd(this, zoneId, new AdRequestCallback() {
            @Override
            public void response(TapsellPlusAdModel model) {
                super.response(model);
                preloadedEntryResponseId = model.getResponseId();
            }

            @Override
            public void error(@NonNull String message) {
                Log.w(TAG, "Preload interstitial error: " + message);
            }
        });
    }

    private void preloadRewardedVideo(String zoneId) {
        TapsellPlus.requestRewardedVideoAd(this, zoneId, new AdRequestCallback() {
            @Override
            public void response(TapsellPlusAdModel model) {
                super.response(model);
                preloadedVideoResponseId = model.getResponseId();
            }

            @Override
            public void error(@NonNull String message) {
                Log.w(TAG, "Preload rewarded error: " + message);
            }
        });
    }

    private void requestAndShowInterstitial(String zoneId) {
        if (preloadedEntryResponseId != null) {
            String rid = preloadedEntryResponseId;
            preloadedEntryResponseId = null;
            showInterstitialById(rid, zoneId);
            return;
        }

        TapsellPlus.requestInterstitialAd(this, zoneId, new AdRequestCallback() {
            @Override
            public void response(TapsellPlusAdModel model) {
                super.response(model);
                showInterstitialById(model.getResponseId(), zoneId);
            }

            @Override
            public void error(@NonNull String message) {
                Log.w(TAG, "Entry ad error: " + message);
                evalJs("window.__onTapsellEntryFallback && window.__onTapsellEntryFallback();");
            }
        });
    }

    private void showInterstitialById(String responseId, String zoneId) {
        TapsellPlus.showInterstitialAd(this, responseId, new AdShowListener() {
            @Override
            public void onClosed(TapsellPlusAdModel model) {
                super.onClosed(model);
                preloadInterstitial(zoneId);
                evalJs("window.__onTapsellEntryClosed && window.__onTapsellEntryClosed();");
            }

            @Override
            public void onError(TapsellPlusErrorModel err) {
                super.onError(err);
                evalJs("window.__onTapsellEntryFallback && window.__onTapsellEntryFallback();");
            }
        });
    }

    private void requestAndShowRewarded(String zoneId) {
        if (preloadedVideoResponseId != null) {
            String rid = preloadedVideoResponseId;
            preloadedVideoResponseId = null;
            showRewardedById(rid, zoneId);
            return;
        }

        TapsellPlus.requestRewardedVideoAd(this, zoneId, new AdRequestCallback() {
            @Override
            public void response(TapsellPlusAdModel model) {
                super.response(model);
                showRewardedById(model.getResponseId(), zoneId);
            }

            @Override
            public void error(@NonNull String message) {
                Log.w(TAG, "Rewarded ad error: " + message);
                evalJs("window.__onTapsellRewardedFallback && window.__onTapsellRewardedFallback();");
            }
        });
    }

    private void showRewardedById(String responseId, String zoneId) {
        final boolean[] rewarded = {false};
        TapsellPlus.showRewardedVideoAd(this, responseId, new AdShowListener() {
            @Override
            public void onRewarded(TapsellPlusAdModel model) {
                super.onRewarded(model);
                rewarded[0] = true;
            }

            @Override
            public void onClosed(TapsellPlusAdModel model) {
                super.onClosed(model);
                preloadRewardedVideo(zoneId);
                evalJs("window.__onTapsellRewarded && window.__onTapsellRewarded(" + rewarded[0] + ");");
            }

            @Override
            public void onError(TapsellPlusErrorModel err) {
                super.onError(err);
                evalJs("window.__onTapsellRewardedFallback && window.__onTapsellRewardedFallback();");
            }
        });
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

    public class NativeTapsellBridge {
        @JavascriptInterface
        public void initialize(String appKey) {
            runOnUiThread(() -> {
                if (!tapsellReady && !tapsellFailed) {
                    initTapsellInternal(appKey != null && !appKey.isEmpty() ? appKey : DEFAULT_APP_KEY);
                }
            });
        }

        @JavascriptInterface
        public void showEntryImageAd(String zoneId) {
            runOnUiThread(() -> {
                String z = (zoneId != null && !zoneId.isEmpty()) ? zoneId : DEFAULT_ENTRY_ZONE;
                if (tapsellFailed) {
                    evalJs("window.__onTapsellEntryFallback && window.__onTapsellEntryFallback();");
                    return;
                }
                if (!tapsellReady) {
                    pendingEntryZone = z;
                    return;
                }
                requestAndShowInterstitial(z);
            });
        }

        @JavascriptInterface
        public void showRewardedVideoAd(String zoneId) {
            runOnUiThread(() -> {
                String z = (zoneId != null && !zoneId.isEmpty()) ? zoneId : DEFAULT_VIDEO_ZONE;
                if (!tapsellReady || tapsellFailed) {
                    evalJs("window.__onTapsellRewardedFallback && window.__onTapsellRewardedFallback();");
                    return;
                }
                requestAndShowRewarded(z);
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
                String serverName
        ) {
            runOnUiThread(() -> {
                ArrayList<String> list = new ArrayList<>();
                if (primaryIp != null && !primaryIp.trim().isEmpty()) list.add(primaryIp.trim());
                if (backup1 != null && !backup1.trim().isEmpty()) list.add(backup1.trim());
                if (backup2 != null && !backup2.trim().isEmpty()) list.add(backup2.trim());
                if (backup3 != null && !backup3.trim().isEmpty()) list.add(backup3.trim());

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
