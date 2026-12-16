import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Play,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { TAPSELL_CONFIG } from '../ads/tapsellBridge';

interface EntryImageAdModalProps {
  onFinish: () => void;
}

export const EntryImageAdModal: React.FC<EntryImageAdModalProps> = ({
  onFinish,
}) => {
  const [phase, setPhase] = useState<'banner' | 'reentered' | 'completed'>('banner');
  const [hasEnteredAd, setHasEnteredAd] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(5);

  useEffect(() => {
    if (phase === 'completed') return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setPhase('completed');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [phase]);

  const enterAdView = () => {
    setHasEnteredAd(true);
    setPhase('reentered');
    setSecondsLeft(4);
  };

  const handleCloseClick = () => {
    if (!hasEnteredAd) {
      enterAdView();
      return;
    }
    if (phase === 'completed') {
      onFinish();
      return;
    }
    enterAdView();
  };

  return (
    <div className="fixed inset-0 z-50 w-full h-full bg-[#050811] flex flex-col justify-between">
      <div className="px-4 sm:px-8 py-4 bg-[#090E1A] border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-300">
          <span className="font-bold text-sky-400">تبلیغ تمام‌صفحه تپسل</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-num text-slate-300">
            {phase === 'completed' && hasEnteredAd
              ? 'پایان یافت'
              : `${secondsLeft.toLocaleString('fa-IR')} ثانیه`}
          </span>
        </div>

        <button
          type="button"
          onClick={handleCloseClick}
          aria-label="بستن تبلیغ"
          className="min-w-[44px] min-h-[44px] rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-slate-100 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10 bg-gradient-to-br from-[#090E1A] via-[#0F1B33] to-[#060913] text-center">
        <div className="max-w-xl w-full space-y-6">
          <div className="w-20 h-20 mx-auto rounded-3xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center">
            <ShieldCheck className="w-10 h-10 text-sky-400" />
          </div>

          <h2 className="text-2xl sm:text-4xl font-extrabold text-white leading-tight">
            {phase === 'reentered'
              ? 'نمای کامل تبلیغ ورودی تپسل'
              : 'سرویس ویژه کاهش پینگ و اتصال پایدار'}
          </h2>

          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-md mx-auto">
            {phase === 'reentered'
              ? 'تا پایان شمارش معکوس روی صفحه تبلیغ بمانید؛ پس از اتمام می‌توانید وارد برنامه شوید.'
              : 'دسترسی سریع و بدون افت سرعت برای بازی‌های آنلاین، بتل‌رویال و شبکه‌های بین‌المللی.'}
          </p>

          <div className="text-xs text-slate-500 font-mono-num">
            Tapsell App: {TAPSELL_CONFIG.appKey.slice(0, 12)}... · Zone:{' '}
            {TAPSELL_CONFIG.entryImageZoneId}
          </div>
        </div>
      </div>

      <div className="p-4 sm:p-6 bg-[#090E1A] border-t border-slate-800 shrink-0">
        <div className="max-w-xl mx-auto">
          {phase === 'completed' && hasEnteredAd ? (
            <button
              type="button"
              onClick={onFinish}
              className="w-full min-h-[52px] py-3.5 px-6 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-base flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-5 h-5" />
              <span>پایان تبلیغ · ورود به برنامه</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={enterAdView}
              className="w-full min-h-[52px] py-3.5 px-6 rounded-2xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-base flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <ExternalLink className="w-5 h-5" />
              <span>
                {hasEnteredAd
                  ? `در حال نمایش تبلیغ (${secondsLeft.toLocaleString('fa-IR')} ثانیه)`
                  : 'مشاهده تبلیغ'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface RewardedVideoAdModalProps {
  targetLabel: string;
  onRewarded: () => void;
  onCancel: () => void;
}

export const RewardedVideoAdModal: React.FC<RewardedVideoAdModalProps> = ({
  targetLabel,
  onRewarded,
  onCancel,
}) => {
  const totalSeconds = 8;
  const [elapsed, setElapsed] = useState(0);
  const [muted, setMuted] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const [inAdLanding, setInAdLanding] = useState(false);
  const [landingLeft, setLandingLeft] = useState(3);

  useEffect(() => {
    if (completed) return;
    const timer = setInterval(() => {
      setElapsed((prev) => {
        const next = prev + 1;
        if (next >= totalSeconds) {
          clearInterval(timer);
          setCompleted(true);
          setNotice(null);
          return totalSeconds;
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [completed]);

  useEffect(() => {
    if (!inAdLanding || landingLeft <= 0) return;
    const timer = setInterval(() => {
      setLandingLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [inAdLanding, landingLeft]);

  const remaining = Math.max(0, totalSeconds - elapsed);
  const progressPct = Math.min(100, Math.round((elapsed / totalSeconds) * 100));

  const enterAdLanding = () => {
    setInAdLanding(true);
    setLandingLeft(3);
  };

  const handleCloseClick = () => {
    if (!completed) {
      setNotice('برای روشن شدن و اتصال باید فیلم تبلیغ را کامل ببینید.');
      return;
    }

    if (!inAdLanding) {
      enterAdLanding();
      return;
    }

    if (landingLeft <= 0) {
      onRewarded();
    } else {
      setNotice(
        `لطفاً ${landingLeft.toLocaleString('fa-IR')} ثانیه تا خروج از صفحه تبلیغ صبر کنید.`
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 w-full h-full bg-[#050811] flex flex-col justify-between">
      <div className="px-4 sm:px-8 py-4 bg-[#090E1A] border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-300">
          <span className="font-bold text-amber-400">
            {inAdLanding ? 'صفحه تبلیغ تپسل' : 'ویدیوی تمام‌صفحه تپسل'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-num text-slate-200">
            {inAdLanding
              ? landingLeft > 0
                ? `${landingLeft.toLocaleString('fa-IR')} ثانیه`
                : 'آماده بازگشت'
              : completed
              ? 'ویدیو کامل شد'
              : `${remaining.toLocaleString('fa-IR')} ثانیه باقی‌مانده`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!inAdLanding && (
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'روشن کردن صدا' : 'قطع صدا'}
              className="min-w-[44px] min-h-[44px] rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-slate-100 cursor-pointer"
            >
              {muted ? (
                <VolumeX className="w-5 h-5 text-slate-400" />
              ) : (
                <Volume2 className="w-5 h-5 text-sky-400" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleCloseClick}
            aria-label="بستن"
            className="min-w-[44px] min-h-[44px] rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {inAdLanding ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10 bg-gradient-to-br from-[#090E1A] via-[#132238] to-[#060913] text-center">
          <div className="max-w-xl w-full space-y-5">
            <div className="w-20 h-20 mx-auto rounded-3xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center">
              <ExternalLink className="w-9 h-9 text-sky-400" />
            </div>

            <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
              نمایش صفحه تبلیغ
            </h2>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              {landingLeft > 0
                ? `پس از ${landingLeft.toLocaleString('fa-IR')} ثانیه با زدن ضربدر از تبلیغ خارج شده و به «${targetLabel}» متصل می‌شوید.`
                : `اکنون با زدن ضربدر از تبلیغ خارج شوید تا اتصال به «${targetLabel}» برقرار شود.`}
            </p>

            {notice && (
              <div className="bg-amber-500/10 border border-amber-500/40 text-amber-200 rounded-2xl px-4 py-3 text-xs sm:text-sm max-w-md mx-auto">
                {notice}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div
          onClick={() => {
            if (completed) enterAdLanding();
          }}
          className={`relative flex-1 flex flex-col items-center justify-center p-6 sm:p-10 bg-gradient-to-b from-[#070B14] via-[#0C1426] to-[#060913] text-center ${
            completed ? 'cursor-pointer' : ''
          }`}
        >
          <div className="max-w-xl w-full space-y-5">
            <div
              className={`w-24 h-24 mx-auto rounded-full border-2 flex items-center justify-center ${
                completed
                  ? 'bg-emerald-500/15 border-emerald-400/60'
                  : 'bg-amber-500/15 border-amber-400/60'
              }`}
            >
              {completed ? (
                <CheckCircle2 className="w-12 h-12 text-emerald-400" />
              ) : (
                <Play className="w-10 h-10 text-amber-400 fill-amber-400" />
              )}
            </div>

            <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
              {completed
                ? 'فیلم تبلیغ به پایان رسید'
                : 'در حال پخش فیلم تبلیغ تپسل'}
            </h2>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              {completed
                ? 'برای ادامه روی ضربدر بزنید.'
                : `پس از اتمام کامل ویدیو، اتصال به «${targetLabel}» فعال می‌شود.`}
            </p>

            <div className="text-xs text-slate-500 font-mono-num">
              Tapsell Video Zone: {TAPSELL_CONFIG.connectVideoZoneId} ·{' '}
              {progressPct}٪
            </div>

            {notice && !completed && (
              <div className="bg-amber-500/10 border border-amber-500/40 text-amber-200 rounded-2xl px-4 py-3 text-xs sm:text-sm flex items-center justify-between gap-3 max-w-md mx-auto">
                <span>{notice}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCancel();
                  }}
                  className="text-rose-300 hover:text-rose-200 font-bold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  انصراف
                </button>
              </div>
            )}
          </div>

          <div className="absolute bottom-0 inset-x-0 h-2 bg-slate-800">
            <div
              className={`h-full transition-all duration-300 ${
                completed ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      <div className="p-4 sm:p-6 bg-[#090E1A] border-t border-slate-800 shrink-0">
        <div className="max-w-xl mx-auto">
          <div className="w-full min-h-[48px] py-3 px-5 rounded-2xl bg-slate-900 border border-slate-800 text-slate-300 font-medium text-xs sm:text-sm flex items-center justify-between">
            <span>
              {inAdLanding
                ? landingLeft > 0
                  ? 'در حال نمایش تبلیغ...'
                  : 'با زدن ضربدر خارج شوید و متصل شوید'
                : completed
                ? 'پخش ویدیو کامل شد'
                : 'لطفاً تا پایان فیلم تبلیغ صبر کنید'}
            </span>
            <span className="font-mono-num font-bold text-amber-400">
              {inAdLanding
                ? `${landingLeft.toLocaleString('fa-IR')} ثانیه`
                : `${progressPct}٪`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
