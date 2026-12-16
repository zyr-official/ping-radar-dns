import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ExternalLink, Globe, ShieldCheck, X } from 'lucide-react';
import { ADIVERY_CONFIG } from '../ads/adiveryBridge';

const ADVERTISER_SITE_URL = 'https://www.adivery.com';

interface FullscreenNativeStyleAdProps {
  placementId: string;
  actionLabel: string;
  onComplete: () => void;
}

/**
 * Full-screen overlay styled after the reference native ad layout:
 * - Translucent dark backdrop over the app
 * - Red X button at top-left
 * - Center banner card, brand icon + headline + "پیشنهاد ویژه", description, and wide dark pill CTA ("نصب / مشاهده")
 * - Tapping X, the banner, or the CTA opens the advertiser's site; returning completes the ad & proceeds/connects DNS.
 */
const FullscreenNativeStyleAd: React.FC<FullscreenNativeStyleAdProps> = ({
  placementId,
  actionLabel,
  onComplete,
}) => {
  const [openedSite, setOpenedSite] = useState(false);
  const leftTabRef = useRef(false);
  const externalLinkRef = useRef<HTMLAnchorElement | null>(null);
  const completedRef = useRef(false);

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  };

  useEffect(() => {
    if (!openedSite) return;

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        leftTabRef.current = true;
      } else if (document.visibilityState === 'visible' && leftTabRef.current) {
        finishOnce();
      }
    };

    const handleBlur = () => {
      leftTabRef.current = true;
    };

    const handleFocus = () => {
      if (leftTabRef.current) {
        finishOnce();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
    };
  }, [openedSite]);

  const openAdvertiserSite = () => {
    if (!openedSite) {
      setOpenedSite(true);
      try {
        externalLinkRef.current?.click();
      } catch {
        // Embedded preview fallback view handles completion
      }
      return;
    }
    finishOnce();
  };

  return (
    <div
      className="fixed inset-0 z-50 w-full h-full bg-black/90 backdrop-blur-sm flex flex-col justify-between px-5 py-6 select-none"
      data-placement-id={placementId}
      data-app-id={ADIVERY_CONFIG.appId}
    >
      <a
        ref={externalLinkRef}
        href={ADVERTISER_SITE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="hidden"
        aria-hidden="true"
      >
        سایت تبلیغ‌دهنده
      </a>

      {/* Top Bar with Red X on Left (in RTL, justify-end places it on the left) */}
      <div className="w-full max-w-md mx-auto flex items-center justify-end shrink-0">
        <button
          type="button"
          onClick={openAdvertiserSite}
          aria-label="بستن تبلیغ و باز کردن سایت تبلیغ‌دهنده"
          className="w-11 h-11 rounded-full flex items-center justify-center text-rose-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
        >
          <X className="w-7 h-7 stroke-[2.5]" />
        </button>
      </div>

      {/* Center Creative Card + Headline + Description + CTA */}
      {openedSite ? (
        <div className="w-full max-w-md mx-auto my-auto bg-[#090F1E] border border-sky-400/35 rounded-3xl p-6 text-center space-y-5 shadow-2xl">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center">
            <Globe className="w-8 h-8 text-sky-400" />
          </div>

          <h2 className="text-xl font-extrabold text-white">
            سایت تبلیغ‌دهنده باز شد
          </h2>

          <p className="text-sm text-slate-300 leading-relaxed">
            پس از بازدید از صفحه تبلیغ‌دهنده و بازگشت به برنامه، {actionLabel}.
          </p>

          <div className="space-y-3 pt-1">
            <a
              href={ADVERTISER_SITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-12 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              <span>باز کردن دوباره سایت تبلیغ‌دهنده</span>
            </a>

            <button
              type="button"
              onClick={finishOnce}
              className="w-full h-12 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>بازگشت و {actionLabel}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="w-full max-w-md mx-auto my-auto flex flex-col items-stretch">
          {/* Rectangular Visual Banner (clickable -> opens advertiser site) */}
          <button
            type="button"
            onClick={openAdvertiserSite}
            className="w-full rounded-xl overflow-hidden bg-gradient-to-br from-[#EFE3C8] via-[#E2CFA8] to-[#C8AF7E] p-5 sm:p-6 text-center shadow-2xl border border-amber-200/30 cursor-pointer transition-transform active:scale-[0.99]"
          >
            <div className="text-xl sm:text-2xl font-black text-[#4A4031] leading-snug">
              سرویس پرسرعت و اختصاصی گیمینگ
            </div>
            <div className="text-xs sm:text-sm font-bold text-[#6B5D47] mt-1.5">
              کاهش پینگ پایدار و اتصال امن در لحظه
            </div>

            <div className="mt-5 flex items-center justify-between gap-4 px-2">
              <div className="w-16 h-16 rounded-2xl bg-[#0F172A] border border-amber-400/50 flex items-center justify-center shadow-lg shrink-0">
                <ShieldCheck className="w-8 h-8 text-amber-400" />
              </div>

              <div className="text-right space-y-2">
                <div className="text-sm font-extrabold text-[#3E3528]">
                  پیشنهاد ویژه کاربران رادار پینگ
                </div>
                <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white text-[#2A241B] text-xs font-extrabold shadow-sm">
                  <span>مشاهده آگهی</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          </button>

          {/* Headline + Sponsor Icon Row */}
          <div
            onClick={openAdvertiserSite}
            className="mt-6 flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="text-right min-w-0 flex-1">
              <h2 className="text-lg sm:text-xl font-extrabold text-white truncate">
                پیشنهاد ویژه اتصال پرسرعت و امن
              </h2>
              <div className="text-xs text-slate-400 mt-0.5">پیشنهاد ویژه</div>
            </div>

            <div className="w-11 h-11 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-sky-400" />
            </div>
          </div>

          {/* Short Description */}
          <p
            onClick={openAdvertiserSite}
            className="mt-4 text-right text-sm font-semibold text-slate-200 leading-relaxed cursor-pointer"
          >
            برای مشاهده جزئیات و ورود به صفحه تبلیغ‌دهنده کلیک کنید
          </p>

          {/* Bottom Pill CTA Button ("نصب / مشاهده") */}
          <button
            type="button"
            onClick={openAdvertiserSite}
            className="mt-7 w-full h-13 rounded-full bg-[#060D1A] hover:bg-[#0B172B] border border-sky-400/35 shadow-[0_0_24px_rgba(56,189,248,0.18)] text-white font-bold text-base flex items-center justify-center transition-colors cursor-pointer"
          >
            نصب / مشاهده
          </button>
        </div>
      )}

      <div className="h-4 shrink-0" />
    </div>
  );
};

interface EntryAdModalProps {
  onFinish: () => void;
}

export const EntryAdModal: React.FC<EntryAdModalProps> = ({ onFinish }) => {
  return (
    <FullscreenNativeStyleAd
      placementId={ADIVERY_CONFIG.entryPlacementId}
      actionLabel="ورود به برنامه"
      onComplete={onFinish}
    />
  );
};

interface ConnectAdModalProps {
  targetLabel: string;
  onComplete: () => void;
  onCancel?: () => void;
}

export const ConnectAdModal: React.FC<ConnectAdModalProps> = ({
  targetLabel,
  onComplete,
}) => {
  return (
    <FullscreenNativeStyleAd
      placementId={ADIVERY_CONFIG.connectPlacementId}
      actionLabel={`اتصال به ${targetLabel}`}
      onComplete={onComplete}
    />
  );
};
