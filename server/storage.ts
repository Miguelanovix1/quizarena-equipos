import fs from 'node:fs';
import path from 'node:path';
import { RoomState } from './types.js';
import { cloudGetJson, cloudSetJson, isCloudDbEnabled } from './db.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const ROOMS_FILE = path.join(DATA_DIR, 'rooms.json');

export function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function normalizeLoadedRooms(parsed: unknown): RoomState[] {
  if (!Array.isArray(parsed)) return [];
  return parsed.map((room: RoomState) => ({
    ...room,
    adminCount: 0,
    players: (room.players || []).map((p) => ({
      ...p,
      socketId: null,
      connected: false,
    })),
    phase:
      room.phase === 'buzz_countdown' || room.phase === 'buzz_open'
        ? room.activeCard
          ? 'card_active'
          : 'board_idle'
        : room.phase,
    buzz: null,
  }));
}

export function loadRoomsFromDisk(): RoomState[] {
  try {
    ensureDataDir();
    if (!fs.existsSync(ROOMS_FILE)) {
      return [];
    }
    const raw = fs.readFileSync(ROOMS_FILE, 'utf-8');
    return normalizeLoadedRooms(JSON.parse(raw));
  } catch (err) {
    console.error('[storage] Failed to load rooms from disk:', err);
    return [];
  }
}

export async function loadInitialRooms(): Promise<RoomState[]> {
  if (isCloudDbEnabled()) {
    const cloudRooms = await cloudGetJson<RoomState[]>('rooms');
    if (cloudRooms && Array.isArray(cloudRooms)) {
      console.log(`☁️  Cargadas ${cloudRooms.length} partida(s) desde PostgreSQL.`);
      return normalizeLoadedRooms(cloudRooms);
    }
  }
  return loadRoomsFromDisk();
}

let saveTimer: NodeJS.Timeout | null = null;

export function scheduleSaveRooms(getRooms: () => RoomState[]): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
  }
  saveTimer = setTimeout(() => {
    const rooms = getRooms();
    try {
      ensureDataDir();
      fs.writeFileSync(ROOMS_FILE, JSON.stringify(rooms, null, 2), 'utf-8');
    } catch (err) {
      console.error('[storage] Failed to save rooms to disk:', err);
    }
    if (isCloudDbEnabled()) {
      cloudSetJson('rooms', rooms).catch((err) => {
        console.error('[storage] Failed to save rooms to cloud DB:', err);
      });
    }
  }, 400);
}
