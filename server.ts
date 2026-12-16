import { Resolver } from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_RECORD_TYPES = new Set([
  'A',
  'AAAA',
  'CNAME',
  'MX',
  'TXT',
  'NS',
  'SOA',
  'CAA',
  'SRV',
]);

const DOMAIN_REGEX =
  /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;

function sanitizeDomain(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  let cleaned = input.trim().toLowerCase();
  cleaned = cleaned.replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
  cleaned = cleaned.replace(/\.$/, '');
  if (!DOMAIN_REGEX.test(cleaned)) return null;
  return cleaned;
}

function isValidIp(ip: unknown): ip is string {
  return typeof ip === 'string' && net.isIP(ip.trim()) !== 0;
}

async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  onTimeout?: () => void
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      if (onTimeout) {
        try {
          onTimeout();
        } catch {
          // ignore
        }
      }
      reject(new Error('TIMEOUT'));
    }, ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

interface LookupRecordItem {
  type: string;
  value: string;
  extra?: string;
}

async function resolveByType(
  resolver: Resolver,
  domain: string,
  type: string
): Promise<LookupRecordItem[]> {
  switch (type) {
    case 'A': {
      const ips = await resolver.resolve4(domain, { ttl: true });
      return ips.map((r) => ({
        type: 'A',
        value: r.address,
        extra: `TTL: ${r.ttl}s`,
      }));
    }
    case 'AAAA': {
      const ips = await resolver.resolve6(domain, { ttl: true });
      return ips.map((r) => ({
        type: 'AAAA',
        value: r.address,
        extra: `TTL: ${r.ttl}s`,
      }));
    }
    case 'CNAME': {
      const cnames = await resolver.resolveCname(domain);
      return cnames.map((c) => ({ type: 'CNAME', value: c }));
    }
    case 'MX': {
      const mxs = await resolver.resolveMx(domain);
      return mxs
        .sort((a, b) => a.priority - b.priority)
        .map((m) => ({
          type: 'MX',
          value: m.exchange,
          extra: `اولویت: ${m.priority}`,
        }));
    }
    case 'TXT': {
      const txts = await resolver.resolveTxt(domain);
      return txts.map((chunks) => ({
        type: 'TXT',
        value: chunks.join(''),
      }));
    }
    case 'NS': {
      const nss = await resolver.resolveNs(domain);
      return nss.map((n) => ({ type: 'NS', value: n }));
    }
    case 'SOA': {
      const soa = await resolver.resolveSoa(domain);
      return [
        {
          type: 'SOA',
          value: `${soa.nsname} · ${soa.hostmaster}`,
          extra: `Serial: ${soa.serial} · Refresh: ${soa.refresh}s`,
        },
      ];
    }
    case 'CAA': {
      const caas = await resolver.resolveCaa(domain);
      return caas.map((c) => ({
        type: 'CAA',
        value: `${c.issue || c.issuewild || c.iodef || ''}`,
        extra: `Critical: ${c.critical}`,
      }));
    }
    case 'SRV': {
      const srvs = await resolver.resolveSrv(domain);
      return srvs.map((s) => ({
        type: 'SRV',
        value: `${s.name}:${s.port}`,
        extra: `Priority: ${s.priority} · Weight: ${s.weight}`,
      }));
    }
    default:
      return [];
  }
}

async function testSingleResolver(
  ip: string,
  domain: string,
  timeoutMs = 2400
): Promise<{
  ip: string;
  ok: boolean;
  latencyMs: number | null;
  addresses: string[];
  error?: string;
}> {
  const resolver = new Resolver({ timeout: timeoutMs, tries: 1 });
  resolver.setServers([ip]);
  const started = performance.now();
  try {
    const addresses = await withTimeout(resolver.resolve4(domain), timeoutMs, () =>
      resolver.cancel()
    );
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    return { ip, ok: true, latencyMs, addresses };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'ERROR';
    return {
      ip,
      ok: false,
      latencyMs: null,
      addresses: [],
      error: msg === 'TIMEOUT' ? 'پاسخ نداد (Timeout)' : 'خطا در اتصال',
    };
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.post('/api/dns/lookup', async (req, res) => {
    const domain = sanitizeDomain(req.body?.domain);
    if (!domain) {
      res.status(400).json({ error: 'نام دامنه معتبر نیست (مثال: google.com).' });
      return;
    }

    const rawType =
      typeof req.body?.type === 'string'
        ? req.body.type.trim().toUpperCase()
        : 'ALL';

    const resolverIp = req.body?.resolverIp;
    const resolver = new Resolver({ timeout: 2800, tries: 1 });
    let usedResolver = 'سیستم پیش‌فرض';
    if (resolverIp && typeof resolverIp === 'string' && resolverIp.trim() !== '') {
      if (!isValidIp(resolverIp)) {
        res.status(400).json({ error: 'آدرس IP سرور DNS معتبر نیست.' });
        return;
      }
      resolver.setServers([resolverIp.trim()]);
      usedResolver = resolverIp.trim();
    }

    const typesToQuery =
      rawType === 'ALL'
        ? ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SOA']
        : ALLOWED_RECORD_TYPES.has(rawType)
        ? [rawType]
        : null;

    if (!typesToQuery) {
      res.status(400).json({ error: 'نوع رکورد پشتیبانی نمی‌شود.' });
      return;
    }

    const started = performance.now();
    const records: LookupRecordItem[] = [];
    const errors: Record<string, string> = {};

    await Promise.all(
      typesToQuery.map(async (t) => {
        try {
          const items = await withTimeout(
            resolveByType(resolver, domain, t),
            3000,
            () => resolver.cancel()
          );
          records.push(...items);
        } catch (err) {
          const code =
            err && typeof err === 'object' && 'code' in err
              ? String((err as { code?: string }).code)
              : 'ERR';
          if (code !== 'ENODATA' && code !== 'ENOTFOUND') {
            errors[t] = code;
          }
        }
      })
    );

    const elapsedMs = Math.max(1, Math.round(performance.now() - started));
    res.json({
      domain,
      resolver: usedResolver,
      elapsedMs,
      records,
      errors,
    });
  });

  app.post('/api/dns/benchmark', async (req, res) => {
    const domain = sanitizeDomain(req.body?.domain) || 'cloudflare.com';

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : null;
    if (rawItems) {
      interface ValidBenchItem {
        id: string;
        ip: string;
        backupIps: string[];
      }

      const validItems: ValidBenchItem[] = rawItems
        .filter(
          (item: unknown): item is { id: string; ip: string; backupIps?: unknown } =>
            Boolean(
              item &&
                typeof item === 'object' &&
                typeof (item as { id?: unknown }).id === 'string' &&
                isValidIp((item as { ip?: unknown }).ip)
            )
        )
        .map((item: { id: string; ip: string; backupIps?: unknown }) => ({
          id: item.id,
          ip: item.ip.trim(),
          backupIps: Array.isArray(item.backupIps)
            ? item.backupIps
                .filter((b: unknown): b is string => isValidIp(b))
                .map((b: string) => b.trim())
                .slice(0, 4)
            : [],
        }))
        .slice(0, 120);

      if (validItems.length === 0) {
        res.status(400).json({ error: 'حداقل یک سرور معتبر ارسال کنید.' });
        return;
      }

      const ipCache = new Map<string, Awaited<ReturnType<typeof testSingleResolver>>>();
      const testWithCache = async (ip: string) => {
        const existing = ipCache.get(ip);
        if (existing) return existing;
        const result = await testSingleResolver(ip, domain, 2000);
        ipCache.set(ip, result);
        return result;
      };

      const uniquePrimaries = Array.from(new Set(validItems.map((i) => i.ip)));
      await Promise.all(uniquePrimaries.map((ip) => testWithCache(ip)));

      const results = await Promise.all(
        validItems.map(async (item) => {
          const primaryRes = ipCache.get(item.ip);
          if (primaryRes?.ok) {
            return {
              id: item.id,
              ok: true,
              latencyMs: primaryRes.latencyMs,
              activeSlot: 'primary' as const,
              failoverTriggered: false,
            };
          }

          for (let bIdx = 0; bIdx < item.backupIps.length; bIdx++) {
            const backupIp = item.backupIps[bIdx];
            const bRes = await testWithCache(backupIp);
            if (bRes.ok) {
              return {
                id: item.id,
                ok: true,
                latencyMs: bRes.latencyMs,
                activeSlot: `backup_${bIdx + 1}` as const,
                failoverTriggered: true,
              };
            }
          }

          return {
            id: item.id,
            ok: false,
            latencyMs: null,
            activeSlot: 'primary' as const,
            failoverTriggered: false,
            error: primaryRes?.error || 'عدم پاسخ اصلی و کمکی',
          };
        })
      );

      res.json({
        domain,
        testedAt: new Date().toISOString(),
        results,
      });
      return;
    }

    const rawServers = Array.isArray(req.body?.servers) ? req.body.servers : [];
    const validIps: string[] = rawServers
      .filter((s: unknown): s is string => isValidIp(s))
      .map((s: string) => s.trim())
      .slice(0, 120);

    if (validIps.length === 0) {
      res.status(400).json({ error: 'حداقل یک آدرس DNS معتبر ارسال کنید.' });
      return;
    }

    const results = await Promise.all(
      validIps.map((ip: string) => testSingleResolver(ip, domain, 2200))
    );

    res.json({
      domain,
      testedAt: new Date().toISOString(),
      results,
    });
  });

  app.post('/api/dns/compare', async (req, res) => {
    const domain = sanitizeDomain(req.body?.domain);
    if (!domain) {
      res.status(400).json({ error: 'نام دامنه معتبر نیست.' });
      return;
    }
    const rawServers = Array.isArray(req.body?.servers) ? req.body.servers : [];
    const validIps: string[] = rawServers
      .filter((s: unknown): s is string => isValidIp(s))
      .map((s: string) => s.trim())
      .slice(0, 10);

    if (validIps.length === 0) {
      res.status(400).json({ error: 'سرورهای مقایسه معتبر نیستند.' });
      return;
    }

    const results = await Promise.all(
      validIps.map((ip: string) => testSingleResolver(ip, domain, 2500))
    );

    res.json({ domain, results });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(3000, '0.0.0.0', () => {
    console.log('DNS Radar server running on http://0.0.0.0:3000');
  });
}

startServer();
