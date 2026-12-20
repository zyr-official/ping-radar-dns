import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronLeft,
  Power,
  RefreshCw,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import {
  initAdiverySdk,
  tryShowNativeConnectAd,
  tryShowNativeEntryAd,
} from './ads/adiveryBridge';
import {
  ConnectAdModal,
  EntryAdModal,
} from './components/AdiveryAdModal';
import {
  formatActiveSlotLabel,
  ServerListPanel,
} from './components/ServerListPanel';
import { DNS_SERVERS } from './dns/providers';
import { benchmarkFromDevice } from './dns/clientProbe';
import { connectNativeDns, disconnectNativeDns } from './dns/nativeDnsBridge';
import { DnsServerItem, PingResult, ServerCategory } from './dns/types';

const FAVORITES_KEY = 'ping_radar_favorites_v1';

function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60)
    .toString()
    .padStart(2, '0');
  const s = (sec % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

type PendingConnectAction =
  | { type: 'auto' }
  | { type: 'server'; server: DnsServerItem };

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [selectedServerId, setSelectedServerId] = useState<string>(
    DNS_SERVERS[0].id
  );
  const [connectedServerId, setConnectedServerId] = useState<string | null>(
    null
  );
  const [autoLowestPing, setAutoLowestPing] = useState<boolean>(true);

  const [category, setCategory] = useState<ServerCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [favorites, setFavorites] = useState<string[]>(loadFavorites);

  const [pingMap, setPingMap] = useState<Record<string, PingResult>>({});
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [failoverNotice, setFailoverNotice] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [connectedSeconds, setConnectedSeconds] = useState(0);

  // Adivery Ad States
  const [showEntryAd, setShowEntryAd] = useState(false);
  const [pendingConnect, setPendingConnect] =
    useState<PendingConnectAction | null>(null);
  const [showConnectAd, setShowConnectAd] = useState(false);
  const entryTriggeredRef = useRef(false);

  const selectedServer = useMemo(
    () =>
      DNS_SERVERS.find((s) => s.id === selectedServerId) || DNS_SERVERS[0],
    [selectedServerId]
  );

  const connectedServer = useMemo(
    () =>
      connectedServerId
        ? DNS_SERVERS.find((s) => s.id === connectedServerId) || null
        : null,
    [connectedServerId]
  );

  // Keep the branded launch screen visible briefly after the app mounts.
  useEffect(() => {
    const splashTimer = window.setTimeout(() => setShowSplash(false), 2200);
    return () => window.clearTimeout(splashTimer);
  }, []);

  // Initialize Adivery & Trigger Entry Ad after the launch screen.
  useEffect(() => {
    if (showSplash || entryTriggeredRef.current) return;
    entryTriggeredRef.current = true;
    initAdiverySdk();
    const handledNatively = tryShowNativeEntryAd(
      () => setShowEntryAd(false),
      () => setShowEntryAd(true)
    );
    if (!handledNatively) setShowEntryAd(true);
  }, [showSplash]);

  // Listen to native Android VpnService state callbacks
  useEffect(() => {
    window.__onNativeDnsState = (connected: boolean, message?: string) => {
      if (!connected) {
        setConnectedServerId(null);
        if (message) setScanError(message);
      }
    };
    return () => {
      delete window.__onNativeDnsState;
    };
  }, []);

  // Live connection timer when connected
  useEffect(() => {
    if (!connectedServerId) {
      setConnectedSeconds(0);
      return;
    }
    const timer = setInterval(() => {
      setConnectedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [connectedServerId]);

  const handleToggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id)
        ? prev.filter((x) => x !== id)
        : [...prev, id];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const runPingScan = useCallback(
    async (
      pool: DnsServerItem[],
      connectToBest: boolean,
      excludeId?: string
    ): Promise<DnsServerItem | null> => {
      if (pool.length === 0) return null;
      setIsScanning(true);
      setScanError(null);

      try {
        let results: PingResult[] | null = null;
        try {
          const res = await fetch('/api/dns/benchmark', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              domain: 'cloudflare.com',
              items: pool.map((s) => ({
                id: s.id,
                ip: s.resolverIp,
                backupIps: s.backupIps,
              })),
            }),
          });
          if (res.ok) {
            const payload = (await res.json()) as { results?: PingResult[] };
            if (Array.isArray(payload.results)) {
              results = payload.results;
            }
          }
        } catch {
          // Standalone APK has no Express backend; fall back to device probe
        }

        if (!results) {
          results = await benchmarkFromDevice(pool);
        }

        const nextMap: Record<string, PingResult> = { ...pingMap };
        for (const r of results) {
          nextMap[r.id] = r;
        }
        setPingMap(nextMap);

        if (connectToBest) {
          let best: DnsServerItem | null = null;
          let bestMs = Infinity;
          for (const s of pool) {
            if (excludeId && s.id === excludeId) continue;
            const p = nextMap[s.id];
            if (p?.ok && p.latencyMs !== null && p.latencyMs < bestMs) {
              bestMs = p.latencyMs;
              best = s;
            }
          }

          if (best) {
            setSelectedServerId(best.id);
            setConnectedServerId(best.id);
            setConnectedSeconds(0);
            connectNativeDns(best);
            return best;
          }
          setScanError(
            'هیچ سروری در این دسته پاسخ نداد. دوباره تلاش کنید یا دسته «همه» را انتخاب کنید.'
          );
        }
        return null;
      } catch (err) {
        setScanError(
          err instanceof Error ? err.message : 'خطا در ارتباط با سرور تست پینگ'
        );
        return null;
      } finally {
        setIsScanning(false);
      }
    },
    [pingMap]
  );

  // Initial background ping check on mount
  useEffect(() => {
    runPingScan(DNS_SERVERS, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatic Background Failover Watchdog every 18s while connected
  useEffect(() => {
    if (!connectedServer) return;

    const watchdog = setInterval(async () => {
      try {
        let check: PingResult | undefined;
        try {
          const res = await fetch('/api/dns/benchmark', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              domain: 'cloudflare.com',
              items: [
                {
                  id: connectedServer.id,
                  ip: connectedServer.resolverIp,
                  backupIps: connectedServer.backupIps,
                },
              ],
            }),
          });
          if (res.ok) {
            const payload = (await res.json()) as { results?: PingResult[] };
            check = payload.results?.[0];
          }
        } catch {
          // Standalone APK fallback
        }

        if (!check) {
          const localRes = await benchmarkFromDevice([connectedServer]);
          check = localRes[0];
        }
        if (!check) return;

        setPingMap((prev) => ({ ...prev, [check.id]: check }));

        if (check.ok && check.failoverTriggered) {
          setFailoverNotice(
            `مسیر اصلی پاسخ نداد — انتقال خودکار به ${formatActiveSlotLabel(check.activeSlot)}`
          );
        } else if (!check.ok) {
          const sameCategory = DNS_SERVERS.filter(
            (s) =>
              s.category === connectedServer.category &&
              s.id !== connectedServer.id
          );
          const switched = await runPingScan(
            sameCategory.length > 0 ? sameCategory : DNS_SERVERS,
            true,
            connectedServer.id
          );
          if (switched) {
            setFailoverNotice(
              `سرور قبلی از دسترس خارج شد — انتقال خودکار به ${switched.name}`
            );
          }
        }
      } catch {
        // Ignore transient errors
      }
    }, 18000);

    return () => clearInterval(watchdog);
  }, [connectedServer, runPingScan]);

  const completeConnection = useCallback(
    async (action: PendingConnectAction) => {
      if (action.type === 'server') {
        setSelectedServerId(action.server.id);
        setConnectedServerId(action.server.id);
        setConnectedSeconds(0);
        connectNativeDns(action.server);
        await runPingScan([action.server], false);
        return;
      }

      if (autoLowestPing) {
        const pool =
          category === 'all'
            ? DNS_SERVERS
            : category === 'favorites'
            ? DNS_SERVERS.filter((s) => favorites.includes(s.id))
            : DNS_SERVERS.filter((s) => s.category === category);
        await runPingScan(pool.length > 0 ? pool : DNS_SERVERS, true);
      } else {
        setConnectedServerId(selectedServer.id);
        setConnectedSeconds(0);
        connectNativeDns(selectedServer);
        await runPingScan([selectedServer], false);
      }
    },
    [autoLowestPing, category, favorites, runPingScan, selectedServer]
  );

  const startConnectAdFlow = useCallback(
    (action: PendingConnectAction) => {
      setPendingConnect(action);
      const handledNatively = tryShowNativeConnectAd(
        (completed) => {
          setShowConnectAd(false);
          if (completed) {
            completeConnection(action);
          } else {
            setScanError('برای اتصال باید تبلیغ را تا پایان مشاهده کنید.');
          }
          setPendingConnect(null);
        },
        () => {
          setShowConnectAd(true);
        }
      );

      if (!handledNatively) {
        setShowConnectAd(true);
      }
    },
    [completeConnection]
  );

  const handlePowerPress = async () => {
    if (isScanning || showConnectAd) return;
    setFailoverNotice(null);
    if (connectedServerId) {
      disconnectNativeDns();
      setConnectedServerId(null);
      return;
    }
    startConnectAdFlow({ type: 'auto' });
  };

  const handleSwitchToBackup = async () => {
    if (!connectedServer || isScanning) return;
    setFailoverNotice(null);
    const sameCategory = DNS_SERVERS.filter(
      (s) =>
        s.category === connectedServer.category && s.id !== connectedServer.id
    );
    const pool = sameCategory.length > 0 ? sameCategory : DNS_SERVERS;
    const switched = await runPingScan(pool, true, connectedServer.id);
    if (switched) {
      setFailoverNotice(`انتقال به سرور کمکی پرسرعت: ${switched.name}`);
    }
  };

  const handleSelectServer = async (server: DnsServerItem) => {
    setFailoverNotice(null);
    setSheetOpen(false);
    // If already connected, allow seamless switch; if disconnected, require connect ad gate
    if (connectedServerId) {
      await completeConnection({ type: 'server', server });
    } else {
      setSelectedServerId(server.id);
      startConnectAdFlow({ type: 'server', server });
    }
  };

  const activePing = connectedServer
    ? pingMap[connectedServer.id]
    : pingMap[selectedServer.id];

  const connectAdTargetLabel =
    pendingConnect?.type === 'server'
      ? pendingConnect.server.name
      : autoLowestPing
      ? 'سریع‌ترین سرور (کم‌ترین پینگ)'
      : selectedServer.name;

  return (
    <div
      className="relative min-h-full"
    >
      {showSplash && (
        <div className="launch-splash" role="status" aria-label="در حال آماده‌سازی رادار پینگ">
          <img className="launch-splash__logo" src="/ping-radar-icon.png" alt="Ping Radar" draggable={false} />
        </div>
      )}
      <div className="min-h-screen w-full bg-[#090E1A] text-slate-100 flex flex-col">
      {/* Compact Top Bar */}
      <header className="sticky top-0 z-20 bg-[#090E1A]/90 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-8 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center">
            <ShieldCheck className="w-4 h-4 text-sky-400" />
          </div>
          <span className="font-bold text-base tracking-tight text-white whitespace-nowrap shrink-0">
            رادار پینگ
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline text-xs text-slate-400">
            {DNS_SERVERS.length.toLocaleString('fa-IR')} سرور با پشتیبانی کمکی خودکار
          </span>
          <button
            type="button"
            onClick={() => runPingScan(DNS_SERVERS, false)}
            disabled={isScanning}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 border border-slate-700 text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isScanning ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400" />
            ) : (
              <Activity className="w-3.5 h-3.5 text-sky-400" />
            )}
            <span>تست پینگ همه</span>
          </button>
        </div>
      </header>

      {/* Main Responsive Workspace */}
      <main className="flex-1 w-full max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Power Hub Column */}
        <section className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-3xl p-6 sm:p-8 flex flex-col justify-between items-center text-center">
          {/* Connection Status Readout (ZERO IPs) */}
          <div className="w-full max-w-xs border border-slate-800 bg-[#090E1A] rounded-2xl px-5 py-3.5">
            <div className="text-xs text-slate-400 mb-1">وضعیت اتصال</div>
            {isScanning && !connectedServer ? (
              <div className="text-base font-bold text-sky-400">
                در حال یافتن کم‌ترین پینگ...
              </div>
            ) : connectedServer ? (
              <div className="space-y-1">
                <div className="text-base font-bold text-emerald-400">
                  متصل · {connectedServer.name}
                </div>
                <div className="flex items-center justify-center gap-2.5 text-xs text-slate-300 font-mono-num">
                  <span>
                    پینگ:{' '}
                    <strong className="text-emerald-400">
                      {activePing?.ok && activePing.latencyMs !== null
                        ? `${activePing.latencyMs} ms`
                        : 'در حال سنجش...'}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    مسیر:{' '}
                    <strong
                      className={
                        activePing?.failoverTriggered
                          ? 'text-amber-300'
                          : 'text-slate-200'
                      }
                    >
                      {formatActiveSlotLabel(activePing?.activeSlot)}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDuration(connectedSeconds)}</span>
                </div>
              </div>
            ) : (
              <div className="text-base font-bold text-rose-400">
                متصل نیست
              </div>
            )}
          </div>

          {/* Centerpiece Power Button */}
          <div className="my-7 flex flex-col items-center">
            <button
              type="button"
              onClick={handlePowerPress}
              disabled={isScanning}
              aria-label={
                connectedServer ? 'قطع اتصال' : 'اتصال به سرور با کم‌ترین پینگ'
              }
              className={`w-44 h-44 rounded-full border-[5px] flex flex-col items-center justify-center gap-2.5 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sky-400/40 ${
                isScanning
                  ? 'border-sky-400 bg-sky-500/10 text-sky-300'
                  : connectedServer
                  ? 'border-emerald-400 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20'
                  : 'border-sky-400/80 bg-[#090E1A] text-white hover:border-sky-300 hover:bg-sky-500/10'
              }`}
            >
              {isScanning ? (
                <RefreshCw className="w-14 h-14 animate-spin text-sky-400" />
              ) : (
                <Power className="w-14 h-14" />
              )}
              <span className="text-xs font-bold">
                {isScanning
                  ? 'اسکن پینگ...'
                  : connectedServer
                  ? 'متصل · قطع'
                  : autoLowestPing
                  ? 'اتصال به کم‌ترین پینگ'
                  : 'اتصال'}
              </span>
            </button>

            {/* Auto Lowest Ping Mode Switch */}
            <div className="mt-6 flex items-center gap-1.5 p-1 bg-[#090E1A] border border-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => setAutoLowestPing(true)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  autoLowestPing
                    ? 'bg-sky-400 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                خودکار (کم‌ترین پینگ)
              </button>
              <button
                type="button"
                onClick={() => setAutoLowestPing(false)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  !autoLowestPing
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                سرور انتخاب‌شده
              </button>
            </div>

            {connectedServer && (
              <button
                type="button"
                disabled={isScanning}
                onClick={handleSwitchToBackup}
                className="mt-3 min-h-[40px] px-4 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                <span>سوئیچ به سرور کمکی سریع‌تر</span>
              </button>
            )}
          </div>

          {failoverNotice && (
            <div className="w-full mb-3 bg-amber-500/10 border border-amber-500/40 text-amber-200 rounded-xl px-3.5 py-2.5 text-xs">
              {failoverNotice}
            </div>
          )}

          {scanError && (
            <div className="w-full mb-3 bg-rose-950/40 border border-rose-500/40 text-rose-200 rounded-xl px-3.5 py-2.5 text-xs">
              {scanError}
            </div>
          )}

          {/* Selected Server Bar (ZERO IPs) */}
          <div className="w-full space-y-2.5">
            <div className="flex items-center justify-center gap-3 text-xs text-slate-300">
              <span className="h-px flex-1 bg-slate-800" />
              <span>اتصال به DNS</span>
              <span className="h-px flex-1 bg-slate-800" />
            </div>

            <div className="w-full bg-[#090E1A] border border-slate-800 rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div className="text-right min-w-0 flex-1">
                <div className="text-xs text-slate-400">
                  سرور انتخاب شده · دارای{' '}
                  {(connectedServer || selectedServer).backupIps.length.toLocaleString(
                    'fa-IR'
                  )}{' '}
                  سرور کمکی
                </div>
                <div className="text-sm font-bold text-white truncate mt-0.5">
                  {connectedServer ? connectedServer.name : selectedServer.name}
                </div>
                <div className="text-xs text-slate-400 mt-0.5 font-mono-num">
                  {activePing?.ok && activePing.latencyMs !== null
                    ? `پینگ لحظه‌ای: ${activePing.latencyMs} ms · مسیر ${formatActiveSlotLabel(activePing.activeSlot)}`
                    : 'پینگ: آماده سنجش'}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                className="lg:hidden min-h-[44px] px-4 py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>انتخاب سرور</span>
                <ChevronLeft className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={isScanning}
                onClick={() =>
                  runPingScan([connectedServer || selectedServer], false)
                }
                className="hidden lg:inline-flex min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-xs items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Activity className="w-4 h-4 text-sky-400" />
                <span>سنجش پینگ این سرور</span>
              </button>
            </div>
          </div>
        </section>

        {/* Desktop Always-Visible Server Directory (7 cols) */}
        <section className="hidden lg:flex lg:col-span-7 bg-[#111827] border border-slate-800 rounded-3xl p-6 flex-col h-[calc(100vh-8rem)] min-h-[620px]">
          <ServerListPanel
            servers={DNS_SERVERS}
            pingMap={pingMap}
            favorites={favorites}
            selectedServerId={selectedServerId}
            connectedServerId={connectedServerId}
            category={category}
            searchQuery={searchQuery}
            isScanning={isScanning}
            onChangeCategory={setCategory}
            onChangeSearch={setSearchQuery}
            onToggleFavorite={handleToggleFavorite}
            onSelectServer={handleSelectServer}
            onScanAll={() => runPingScan(DNS_SERVERS, false)}
          />
        </section>
      </main>

      {/* Mobile Bottom Sheet for Server Selection */}
      {sheetOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden bg-black/65 backdrop-blur-sm flex flex-col justify-end"
          onClick={() => setSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full h-[86vh] bg-[#111827] border-t border-sky-500/40 rounded-t-3xl px-4 pt-2 pb-4 flex flex-col"
          >
            <div className="w-12 h-1.5 bg-slate-700 rounded-full mx-auto mb-3 shrink-0" />
            <div className="flex-1 min-h-0">
              <ServerListPanel
                servers={DNS_SERVERS}
                pingMap={pingMap}
                favorites={favorites}
                selectedServerId={selectedServerId}
                connectedServerId={connectedServerId}
                category={category}
                searchQuery={searchQuery}
                isScanning={isScanning}
                onChangeCategory={setCategory}
                onChangeSearch={setSearchQuery}
                onToggleFavorite={handleToggleFavorite}
                onSelectServer={handleSelectServer}
                onScanAll={() => runPingScan(DNS_SERVERS, false)}
                onCloseSheet={() => setSheetOpen(false)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Adivery App Launch Ad Gate */}
      {showEntryAd && (
        <EntryAdModal onFinish={() => setShowEntryAd(false)} />
      )}

      {/* Adivery Pre-Connect Ad Gate */}
      {showConnectAd && pendingConnect && (
        <ConnectAdModal
          targetLabel={connectAdTargetLabel}
          onComplete={() => {
            const action = pendingConnect;
            setShowConnectAd(false);
            setPendingConnect(null);
            completeConnection(action);
          }}
          onCancel={() => {
            setShowConnectAd(false);
            setPendingConnect(null);
          }}
        />
      )}
      </div>
    </div>
  );
}
