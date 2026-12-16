import { DnsServerItem, PingResult } from './types';

const ENDPOINT_MAP: Record<string, string> = {
  '1.1.1.1': 'https://1.1.1.1/cdn-cgi/trace',
  '1.0.0.1': 'https://1.0.0.1/cdn-cgi/trace',
  '1.1.1.2': 'https://1.1.1.2/dns-query',
  '1.0.0.2': 'https://1.0.0.2/dns-query',
  '1.1.1.3': 'https://1.1.1.3/dns-query',
  '8.8.8.8': 'https://8.8.8.8/resolve?name=cloudflare.com',
  '8.8.4.4': 'https://8.8.4.4/resolve?name=cloudflare.com',
  '9.9.9.9': 'https://dns.quad9.net/dns-query',
  '149.112.112.112': 'https://dns.quad9.net/dns-query',
  '9.9.9.10': 'https://dns10.quad9.net/dns-query',
  '149.112.112.10': 'https://dns10.quad9.net/dns-query',
  '94.140.14.14': 'https://dns.adguard-dns.com/dns-query',
  '94.140.15.15': 'https://dns.adguard-dns.com/dns-query',
  '94.140.14.15': 'https://family.adguard-dns.com/dns-query',
  '94.140.15.16': 'https://family.adguard-dns.com/dns-query',
  '94.140.14.140': 'https://unfiltered.adguard-dns.com/dns-query',
  '94.140.14.141': 'https://unfiltered.adguard-dns.com/dns-query',
  '76.76.2.0': 'https://freedns.controld.com/p0',
  '76.76.10.0': 'https://freedns.controld.com/p0',
  '76.76.2.1': 'https://freedns.controld.com/p1',
  '76.76.10.1': 'https://freedns.controld.com/p1',
  '76.76.2.2': 'https://freedns.controld.com/p2',
  '76.76.10.2': 'https://freedns.controld.com/p2',
  '194.242.2.4': 'https://dns.mullvad.net/dns-query',
  '194.242.2.3': 'https://adblock.dns.mullvad.net/dns-query',
  '208.67.222.222': 'https://doh.opendns.com/dns-query',
  '208.67.220.220': 'https://doh.opendns.com/dns-query',
  '208.67.222.123': 'https://doh.familyshield.opendns.com/dns-query',
  '185.222.222.222': 'https://doh.dns.sb/dns-query',
  '45.11.45.11': 'https://doh.dns.sb/dns-query',
  '185.228.168.9': 'https://doh.cleanbrowsing.org/doh/security-filter/',
  '185.228.169.9': 'https://doh.cleanbrowsing.org/doh/security-filter/',
  '178.22.122.100': 'https://free.shecan.ir/dns-query',
  '185.51.200.2': 'https://free.shecan.ir/dns-query',
  '78.157.42.100': 'https://electrotm.org',
  '78.157.42.101': 'https://electrotm.org',
  '10.202.10.202': 'https://403.online',
  '10.202.10.102': 'https://403.online',
  '10.202.10.10': 'https://radar.game',
  '10.202.10.11': 'https://radar.game',
  '185.55.226.26': 'https://begzar.ir',
  '185.55.225.25': 'https://begzar.ir',
  '95.85.95.85': 'https://dns.gcore.com',
  '2.56.220.2': 'https://dns.gcore.com',
};

async function probeEndpoint(url: string, timeoutMs = 2500): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = performance.now();
  try {
    const sep = url.includes('?') ? '&' : '?';
    await fetch(`${url}${sep}_t=${Date.now()}`, {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    return Math.max(1, Math.round(performance.now() - started));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function benchmarkFromDevice(
  pool: DnsServerItem[]
): Promise<PingResult[]> {
  const urlCache = new Map<string, Promise<number | null>>();

  const testIp = (ip: string): Promise<number | null> => {
    const url = ENDPOINT_MAP[ip];
    if (!url) return Promise.resolve(null);
    const existing = urlCache.get(url);
    if (existing) return existing;
    const p = probeEndpoint(url, 2600);
    urlCache.set(url, p);
    return p;
  };

  return Promise.all(
    pool.map(async (server): Promise<PingResult> => {
      const primaryMs = await testIp(server.resolverIp);
      if (primaryMs !== null) {
        return {
          id: server.id,
          ok: true,
          latencyMs: primaryMs,
          activeSlot: 'primary',
          failoverTriggered: false,
        };
      }

      for (let i = 0; i < server.backupIps.length; i++) {
        const ms = await testIp(server.backupIps[i]);
        if (ms !== null) {
          return {
            id: server.id,
            ok: true,
            latencyMs: ms,
            activeSlot: `backup_${i + 1}` as PingResult['activeSlot'],
            failoverTriggered: true,
          };
        }
      }

      return {
        id: server.id,
        ok: false,
        latencyMs: null,
        activeSlot: 'primary',
        failoverTriggered: false,
        error: 'پاسخ نداد',
      };
    })
  );
    }
