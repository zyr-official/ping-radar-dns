export const ADIVERY_CONFIG = {
  appId: '896e0e81-034a-4fde-a7dc-0ec6c5188aa0',
  entryPlacementId: '8cd2e682-3b88-4406-ae35-1da0e6c411e1',
  connectPlacementId: 'b4b65a71-d21b-4a4a-b0b4-9ec905f4be19',
} as const;

interface AndroidAdiveryBridge {
  configure?: (appId: string) => void;
  showEntryAd?: (placementId: string) => void;
  showConnectAd?: (placementId: string) => void;
}

declare global {
  interface Window {
    AndroidAdivery?: AndroidAdiveryBridge;
    __onAdiveryEntryClosed?: () => void;
    __onAdiveryEntryFallback?: () => void;
    __onAdiveryConnectResult?: (completed: boolean) => void;
    __onAdiveryConnectFallback?: () => void;
  }
}

let configured = false;

export function initAdiverySdk(): void {
  if (configured || typeof window === 'undefined') return;
  try {
    if (window.AndroidAdivery?.configure) {
      window.AndroidAdivery.configure(ADIVERY_CONFIG.appId);
      configured = true;
    }
  } catch {
    // Native bridge unavailable in browser preview
  }
}

export function hasNativeAdiveryBridge(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.AndroidAdivery?.showEntryAd);
}

/**
 * Attempts to display the Adivery app-launch placement (8cd2e682-3b88-4406-ae35-1da0e6c411e1).
 * Returns true if delegated to Android native SDK; falls back to web ad gate if no fill / unavailable.
 */
export function tryShowNativeEntryAd(
  onDone: () => void,
  onFallback?: () => void
): boolean {
  initAdiverySdk();

  if (window.AndroidAdivery?.showEntryAd) {
    window.__onAdiveryEntryClosed = onDone;
    window.__onAdiveryEntryFallback = () => {
      if (onFallback) onFallback();
      else onDone();
    };
    window.AndroidAdivery.showEntryAd(ADIVERY_CONFIG.entryPlacementId);
    return true;
  }

  return false;
}

/**
 * Attempts to display the Adivery power/connect placement (b4b65a71-d21b-4a4a-b0b4-9ec905f4be19).
 * Calls onComplete(true) when finished/rewarded, or invokes onFallback() if native ad is unavailable.
 */
export function tryShowNativeConnectAd(
  onComplete: (completed: boolean) => void,
  onFallback?: () => void
): boolean {
  initAdiverySdk();

  if (window.AndroidAdivery?.showConnectAd) {
    window.__onAdiveryConnectResult = onComplete;
    window.__onAdiveryConnectFallback = () => {
      if (onFallback) onFallback();
      else onComplete(false);
    };
    window.AndroidAdivery.showConnectAd(ADIVERY_CONFIG.connectPlacementId);
    return true;
  }

  return false;
}
