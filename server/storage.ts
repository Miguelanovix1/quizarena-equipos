import fs from 'node:fs';
import path from 'node:path';
import { RoomState } from './types.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const ROOMS_FILE = path.join(DATA_DIR, 'rooms.json');

export function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadRoomsFromDisk(): RoomState[] {
  try {
    ensureDataDir();
    if (!fs.existsSync(ROOMS_FILE)) {
      return [];
    }
    const raw = fs.readFileSync(ROOMS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Mark all players as disconnected on fresh boot and clear transient socketIds
    return parsed.map((room: RoomState) => ({
      ...room,
      adminCount: 0,
      players: (room.players || []).map((p) => ({
        ...p,
        socketId: null,
        connected: false,
      })),
      // If server crashed mid-buzz, return safely to idle or card_active
      phase:
        room.phase === 'buzz_countdown' || room.phase === 'buzz_open'
          ? room.activeCard
            ? 'card_active'
            : 'board_idle'
          : room.phase,
      buzz: null,
    }));
  } catch (err) {
    console.error('[storage] Failed to load rooms:', err);
    return [];
  }
}

let saveTimer: NodeJS.Timeout | null = null;

export function scheduleSaveRooms(getRooms: () => RoomState[]): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
  }
  saveTimer = setTimeout(() => {
    try {
      ensureDataDir();
      const rooms = getRooms();
      fs.writeFileSync(ROOMS_FILE, JSON.stringify(rooms, null, 2), 'utf-8');
    } catch (err) {
      console.error('[storage] Failed to save rooms:', err);
    }
  }, 400);
}
