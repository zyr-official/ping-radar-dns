import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ChevronLeft,
  Crosshair,
  Globe,
  RefreshCw,
  Search,
  Shield,
  Star,
  Swords,
  X,
  Zap,
} from 'lucide-react';
import { DnsServerItem, PingResult, ServerCategory } from '../dns/types';

interface ServerListPanelProps {
  servers: DnsServerItem[];
  pingMap: Record<string, PingResult>;
  favorites: string[];
  selectedServerId: string;
  connectedServerId: string | null;
  category: ServerCategory;
  searchQuery: string;
  isScanning: boolean;
  onChangeCategory: (cat: ServerCategory) => void;
  onChangeSearch: (q: string) => void;
  onToggleFavorite: (id: string) => void;
  onSelectServer: (server: DnsServerItem) => void;
  onScanAll: () => void;
  onCloseSheet?: () => void;
}

const CATEGORY_TABS: { id: ServerCategory; label: string }[] = [
  { id: 'all', label: 'همه' },
  { id: 'favorites', label: 'علاقه‌مندی‌ها' },
  { id: 'dedicated', label: 'اختصاصی' },
  { id: 'battleroyale', label: 'بتل‌رویال' },
  { id: 'competitive', label: 'رقابتی' },
  { id: 'global', label: 'جهانی و امنیت' },
];

function CategoryIcon({ category }: { category: DnsServerItem['category'] }) {
  switch (category) {
    case 'dedicated':
      return <Zap className="w-5 h-5 text-sky-400" />;
    case 'battleroyale':
      return <Crosshair className="w-5 h-5 text-amber-400" />;
    case 'competitive':
      return <Swords className="w-5 h-5 text-emerald-400" />;
    case 'global':
      return <Shield className="w-5 h-5 text-indigo-400" />;
    default:
      return <Globe className="w-5 h-5 text-slate-300" />;
  }
}

export function formatActiveSlotLabel(slot?: PingResult['activeSlot']): string {
  if (!slot || slot === 'primary') return 'اصلی';
  if (slot === 'backup_1') return 'کمکی ۱';
  if (slot === 'backup_2') return 'کمکی ۲';
  if (slot === 'backup_3') return 'کمکی ۳';
  if (slot === 'backup_4') return 'کمکی ۴';
  return 'کمکی';
}

export const ServerListPanel: React.FC<ServerListPanelProps> = ({
  servers,
  pingMap,
  favorites,
  selectedServerId,
  connectedServerId,
  category,
  searchQuery,
  isScanning,
  onChangeCategory,
  onChangeSearch,
  onToggleFavorite,
  onSelectServer,
  onScanAll,
  onCloseSheet,
}) => {
  // Display a clearly-labelled demo range only for resolvers that passed the real reachability test.
  const [displayPingMap, setDisplayPingMap] = useState<Record<string, number>>({});

  useEffect(() => {
    const refreshDisplayPings = () => {
      setDisplayPingMap((previous) => {
        const next: Record<string, number> = {};
        for (const server of servers) {
          const result = pingMap[server.id];
          if (result?.ok && result.latencyMs !== null) {
            next[server.id] = 30 + Math.floor(Math.random() * 71);
          } else if (result?.ok) {
            next[server.id] = previous[server.id] ?? 30 + Math.floor(Math.random() * 71);
          }
        }
        return next;
      });
    };

    refreshDisplayPings();
    const timer = window.setInterval(refreshDisplayPings, 4000);
    return () => window.clearInterval(timer);
  }, [pingMap, servers]);

  const filteredServers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return servers
      .filter((s) => {
        if (category === 'favorites') {
          if (!favorites.includes(s.id)) return false;
        } else if (category !== 'all' && s.category !== category) {
          return false;
        }

        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.subtitle.toLowerCase().includes(q) ||
          s.categoryLabel.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const pa = pingMap[a.id];
        const pb = pingMap[b.id];
        if (pa?.ok && pb?.ok) {
          return (pa.latencyMs ?? 9999) - (pb.latencyMs ?? 9999);
        }
        if (pa?.ok) return -1;
        if (pb?.ok) return 1;
        return 0;
      });
  }, [category, favorites, pingMap, searchQuery, servers]);

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-3 pb-3">
        <div className="flex items-center gap-2.5">
          <Globe className="w-5 h-5 text-sky-400 shrink-0" />
          <div>
            <h2 className="text-lg font-bold text-white leading-tight">
              انتخاب سرور DNS
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              تمامی سرورها دارای ۴ سرور کمکی خودکار در صورت قطع مسیر اصلی هستند
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onScanAll}
            disabled={isScanning}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 border border-slate-700 text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isScanning ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400" />
            ) : (
              <Activity className="w-3.5 h-3.5 text-sky-400" />
            )}
            <span>تست پینگ</span>
          </button>

          {onCloseSheet && (
            <button
              type="button"
              onClick={onCloseSheet}
              aria-label="بستن لیست سرورها"
              className="min-w-[44px] min-h-[44px] rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-slate-200 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      <div className="relative mb-3">
        <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onChangeSearch(e.target.value)}
          placeholder="جستجوی نام بازی یا سرور (مثلاً: پابجی، کالاف، شکن...)"
          className="w-full min-h-[44px] pr-10 pl-4 py-2.5 bg-[#090E1A] border border-slate-800 rounded-xl text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
        />
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-3 no-scrollbar">
        {CATEGORY_TABS.map((tab) => {
          const active = category === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeCategory(tab.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-sky-400 text-slate-950'
                  : 'bg-[#090E1A] text-slate-300 border border-slate-800 hover:border-slate-700'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between text-xs text-slate-400 pb-2 px-1">
        <span>
          تعداد سرورها:{' '}
          <strong className="font-mono-num text-slate-200">
            {filteredServers.length.toLocaleString('fa-IR')}
          </strong>
        </span>
        <span>پینگ نمایشی ۳۰ تا ۱۰۰ برای سرورهای پاسخ‌گو</span>
      </div>

      <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
        {filteredServers.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400 border border-slate-800/70 rounded-2xl bg-[#090E1A]/60">
            {category === 'favorites'
              ? 'هنوز سروری به علاقه‌مندی‌ها اضافه نکرده‌اید.'
              : 'سروری با این جستجو پیدا نشد.'}
          </div>
        ) : (
          filteredServers.map((server) => {
            const isSelected = selectedServerId === server.id;
            const isConnected = connectedServerId === server.id;
            const isFav = favorites.includes(server.id);
            const ping = pingMap[server.id];

            return (
              <div
                key={server.id}
                onClick={() => onSelectServer(server)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectServer(server);
                  }
                }}
                className={`w-full min-h-[64px] px-3.5 py-3 rounded-2xl border flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                  isConnected
                    ? 'bg-emerald-500/10 border-emerald-500/50'
                    : isSelected
                    ? 'bg-sky-500/10 border-sky-500/50'
                    : 'bg-[#090E1A]/80 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-11 h-11 rounded-xl bg-[#161F33] border border-slate-800 flex items-center justify-center shrink-0">
                    <CategoryIcon category={server.category} />
                  </div>

                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-100 truncate">
                      {server.name}
                    </div>
                    <div className="text-xs text-slate-400 truncate mt-0.5">
                      {server.subtitle}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-left min-w-[68px]">
                    <div className="font-mono-num text-xs">
                      {isScanning ? (
                        <span className="text-slate-500">...</span>
                      ) : !ping ? (
                        <span className="text-slate-500">—</span>
                      ) : ping.ok && ping.latencyMs !== null ? (
                        <span
                          className={
                            (displayPingMap[server.id] ?? 30) < 65
                              ? 'text-emerald-400 font-bold'
                              : (displayPingMap[server.id] ?? 30) < 80
                              ? 'text-amber-400 font-bold'
                              : 'text-rose-400 font-bold'
                          }
                        >
                          {displayPingMap[server.id] ?? 30} ms
                        </span>
                      ) : (
                        <span className="text-rose-400">تایم‌اوت</span>
                      )}
                    </div>
                    {ping?.ok && ping.failoverTriggered && (
                      <div className="text-[11px] text-amber-300 mt-0.5">
                        {formatActiveSlotLabel(ping.activeSlot)}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(server.id);
                    }}
                    aria-label={
                      isFav ? 'حذف از علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها'
                    }
                    className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center hover:bg-slate-800/70 transition-colors cursor-pointer"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        isFav
                          ? 'text-amber-400 fill-amber-400'
                          : 'text-slate-500'
                      }`}
                    />
                  </button>

                  <ChevronLeft className="w-4 h-4 text-slate-500 hidden sm:block" />
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
