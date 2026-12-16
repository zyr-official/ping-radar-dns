export type ServerCategory =
  | 'all'
  | 'favorites'
  | 'dedicated'
  | 'battleroyale'
  | 'competitive'
  | 'global';

export interface DnsServerItem {
  id: string;
  name: string;
  subtitle: string;
  category: Exclude<ServerCategory, 'all' | 'favorites'>;
  categoryLabel: string;
  /** Used internally for real latency measurement; never shown in UI */
  resolverIp: string;
  /** Real backup resolvers used automatically if primary goes down */
  backupIps: string[];
  badgeCode: string;
}

export interface PingResult {
  id: string;
  ok: boolean;
  latencyMs: number | null;
  activeSlot?: 'primary' | 'backup_1' | 'backup_2' | 'backup_3' | 'backup_4';
  failoverTriggered?: boolean;
  error?: string;
}
