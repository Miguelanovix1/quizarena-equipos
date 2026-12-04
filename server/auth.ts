import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ensureDataDir } from './storage.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const ADMIN_FILE = path.join(DATA_DIR, 'admin.json');

interface AdminStore {
  username: string;
  salt: string;
  passwordHash: string;
  sessions: Array<{ token: string; createdAt: number }>;
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function loadStore(): AdminStore | null {
  try {
    ensureDataDir();
    if (!fs.existsSync(ADMIN_FILE)) return null;
    const raw = fs.readFileSync(ADMIN_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as AdminStore;
    if (!parsed?.username || !parsed?.passwordHash || !parsed?.salt) return null;
    parsed.sessions = Array.isArray(parsed.sessions) ? parsed.sessions : [];
    return parsed;
  } catch {
    return null;
  }
}

function saveStore(store: AdminStore): void {
  ensureDataDir();
  fs.writeFileSync(ADMIN_FILE, JSON.stringify(store, null, 2), 'utf-8');
}

// Optional env bootstrap for cloud hosting (e.g., Render ADMIN_USERNAME + ADMIN_PASSWORD)
function ensureEnvAdminIfConfigured(): AdminStore | null {
  const existing = loadStore();
  if (existing) return existing;

  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (envPass) {
    const username = process.env.ADMIN_USERNAME?.trim() || 'admin';
    const salt = crypto.randomBytes(16).toString('hex');
    const store: AdminStore = {
      username,
      salt,
      passwordHash: hashPassword(envPass, salt),
      sessions: [],
    };
    saveStore(store);
    return store;
  }
  return null;
}

export function isAdminConfigured(): boolean {
  return ensureEnvAdminIfConfigured() !== null;
}

export function setupAdminAccount(
  username: string,
  password: string
): { token?: string; username?: string; error?: string } {
  if (isAdminConfigured()) {
    return { error: 'Ya existe una cuenta de administrador configurada.' };
  }
  const cleanUser = username.trim().slice(0, 32);
  if (cleanUser.length < 2) {
    return { error: 'El usuario debe tener al menos 2 caracteres.' };
  }
  if (password.length < 4) {
    return { error: 'La contraseña debe tener al menos 4 caracteres.' };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const token = crypto.randomBytes(32).toString('hex');
  const store: AdminStore = {
    username: cleanUser,
    salt,
    passwordHash: hashPassword(password, salt),
    sessions: [{ token, createdAt: Date.now() }],
  };
  saveStore(store);
  return { token, username: cleanUser };
}

export function loginAdminAccount(
  username: string,
  password: string
): { token?: string; username?: string; error?: string } {
  const store = ensureEnvAdminIfConfigured();
  if (!store) {
    return { error: 'Aún no se ha creado la cuenta de administrador.' };
  }
  const cleanUser = username.trim().toLowerCase();
  if (cleanUser !== store.username.toLowerCase()) {
    return { error: 'Usuario o contraseña incorrectos.' };
  }
  const candidateHash = hashPassword(password, store.salt);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(store.passwordHash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { error: 'Usuario o contraseña incorrectos.' };
  }

  const token = crypto.randomBytes(32).toString('hex');
  store.sessions.unshift({ token, createdAt: Date.now() });
  // Keep latest 15 active sessions
  store.sessions = store.sessions.slice(0, 15);
  saveStore(store);
  return { token, username: store.username };
}

export function verifyAdminToken(token: string | undefined | null): { username: string } | null {
  if (!token) return null;
  const store = ensureEnvAdminIfConfigured();
  if (!store) return null;
  const found = store.sessions.some((s) => s.token === token);
  if (!found) return null;
  return { username: store.username };
}

export function logoutAdminToken(token: string | undefined | null): void {
  if (!token) return;
  const store = loadStore();
  if (!store) return;
  store.sessions = store.sessions.filter((s) => s.token !== token);
  saveStore(store);
}
