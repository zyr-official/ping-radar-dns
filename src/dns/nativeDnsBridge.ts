import { DnsServerItem } from './types';

interface AndroidDnsBridge {
  connectDns?: (
    primaryIp: string,
    backup1: string,
    backup2: string,
    backup3: string,
    backup4: string,
    serverName: string
  ) => void;
  disconnectDns?: () => void;
  isConnected?: () => boolean;
}

declare global {
  interface Window {
    AndroidDns?: AndroidDnsBridge;
    __onNativeDnsState?: (connected: boolean, message?: string) => void;
  }
}

export function hasNativeDnsBridge(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.AndroidDns?.connectDns);
}

export function connectNativeDns(server: DnsServerItem): boolean {
  if (typeof window === 'undefined' || !window.AndroidDns?.connectDns) {
    return false;
  }
  const [b1 = '1.1.1.1', b2 = '8.8.8.8', b3 = '9.9.9.9', b4 = '178.22.122.100'] = server.backupIps;
  window.AndroidDns.connectDns(server.resolverIp, b1, b2, b3, b4, server.name);
  return true;
}

export function disconnectNativeDns(): boolean {
  if (typeof window === 'undefined' || !window.AndroidDns?.disconnectDns) {
    return false;
  }
  window.AndroidDns.disconnectDns();
  return true;
}
