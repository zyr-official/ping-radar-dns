export const TAPSELL_CONFIG = {
  appKey:
    'cidhbdsmrmohtjhcnbqrmcesdjkbfpoteildbghqqnqthksmttcdakqctgnccpfahaibgi',
  entryImageZoneId: '6b1d2a5812a52b386e5f0e23',
  connectVideoZoneId: '6b1d2a8f7f32831103c8a67b',
} as const;

interface TapsellPlusCordova {
  initialize?: (appKey: string) => void;
  requestInterstitialAd?: (
    zoneId: string,
    onSuccess: (responseId: string) => void,
    onError: (err: unknown) => void
  ) => void;
  showInterstitialAd?: (
    responseId: string,
    onOpened?: () => void,
    onClosed?: () => void,
    onError?: (err: unknown) => void
  ) => void;
  requestRewardedVideoAd?: (
    zoneId: string,
    onSuccess: (responseId: string) => void,
    onError: (err: unknown) => void
  ) => void;
  showRewardedVideoAd?: (
    responseId: string,
    onOpened?: () => void,
    onClosed?: () => void,
    onRewarded?: () => void,
    onError?: (err: unknown) => void
  ) => void;
}

interface AndroidTapsellBridge {
  initialize?: (appKey: string) => void;
  showEntryImageAd?: (zoneId: string) => void;
  showRewardedVideoAd?: (zoneId: string) => void;
}

declare global {
  interface Window {
    TapsellPlus?: TapsellPlusCordova;
    AndroidTapsell?: AndroidTapsellBridge;
    __onTapsellEntryClosed?: () => void;
    __onTapsellEntryFallback?: () => void;
    __onTapsellRewarded?: (completed: boolean) => void;
    __onTapsellRewardedFallback?: () => void;
  }
}

let initialized = false;

export function initTapsellSdk(): void {
  if (initialized || typeof window === 'undefined') return;
  try {
    if (window.TapsellPlus?.initialize) {
      window.TapsellPlus.initialize(TAPSELL_CONFIG.appKey);
      initialized = true;
    } else if (window.AndroidTapsell?.initialize) {
      window.AndroidTapsell.initialize(TAPSELL_CONFIG.appKey);
      initialized = true;
    }
  } catch {
    // Bridge unavailable in standard browser
  }
}

export function hasNativeTapsellBridge(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.TapsellPlus?.requestInterstitialAd ||
      window.AndroidTapsell?.showEntryImageAd
  );
}

export function tryShowNativeEntryAd(
  onDone: () => void,
  onFallback?: () => void
): boolean {
  initTapsellSdk();

  if (
    window.TapsellPlus?.requestInterstitialAd &&
    window.TapsellPlus?.showInterstitialAd
  ) {
    window.TapsellPlus.requestInterstitialAd(
      TAPSELL_CONFIG.entryImageZoneId,
      (responseId) => {
        window.TapsellPlus?.showInterstitialAd?.(
          responseId,
          undefined,
          () => onDone(),
          () => (onFallback ? onFallback() : onDone())
        );
      },
      () => (onFallback ? onFallback() : onDone())
    );
    return true;
  }

  if (window.AndroidTapsell?.showEntryImageAd) {
    window.__onTapsellEntryClosed = onDone;
    window.__onTapsellEntryFallback = () => {
      if (onFallback) onFallback();
      else onDone();
    };
    window.AndroidTapsell.showEntryImageAd(TAPSELL_CONFIG.entryImageZoneId);
    return true;
  }

  return false;
}

export function tryShowNativeRewardedVideo(
  onComplete: (rewarded: boolean) => void,
  onFallback?: () => void
): boolean {
  initTapsellSdk();

  if (
    window.TapsellPlus?.requestRewardedVideoAd &&
    window.TapsellPlus?.showRewardedVideoAd
  ) {
    let rewarded = false;
    window.TapsellPlus.requestRewardedVideoAd(
      TAPSELL_CONFIG.connectVideoZoneId,
      (responseId) => {
        window.TapsellPlus?.showRewardedVideoAd?.(
          responseId,
          undefined,
          () => onComplete(rewarded),
          () => {
            rewarded = true;
          },
          () => (onFallback ? onFallback() : onComplete(false))
        );
      },
      () => (onFallback ? onFallback() : onComplete(false))
    );
    return true;
  }

  if (window.AndroidTapsell?.showRewardedVideoAd) {
    window.__onTapsellRewarded = onComplete;
    window.__onTapsellRewardedFallback = () => {
      if (onFallback) onFallback();
      else onComplete(false);
    };
    window.AndroidTapsell.showRewardedVideoAd(
      TAPSELL_CONFIG.connectVideoZoneId
    );
    return true;
  }

  return false;
          }
