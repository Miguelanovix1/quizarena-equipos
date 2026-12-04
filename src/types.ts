export * from '../server/types';

export type ClientRole = 'admin' | 'player' | 'display';

export interface SavedSession {
  role: ClientRole;
  code: string;
  playerId?: string;
  playerName?: string;
  teamId?: string;
}

export interface NetworkInfo {
  port: number;
  lanIps: string[];
  publicUrl?: string | null;
  preferredBaseUrl: string;
  localUrl: string;
}
