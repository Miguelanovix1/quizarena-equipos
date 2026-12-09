import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import QRCode from 'qrcode';
import { Server, Socket } from 'socket.io';
import { GameManager } from './gameEngine.js';
import { loadInitialRooms, scheduleSaveRooms } from './storage.js';
import { RoomState } from './types.js';
import { initCloudDb, isCloudDbEnabled } from './db.js';
import {
  initAuthStore,
  isAdminConfigured,
  loginAdminAccount,
  logoutAdminToken,
  setupAdminAccount,
  verifyAdminToken,
} from './auth.js';
import {
  embedLocalImagesInCategoriesAsync,
  ensureUploadsDir,
  getUploadFile,
  saveBase64ImageAsync,
} from './uploads.js';

const PORT = Number(process.env.PORT || 3000);
const app = express();
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '15mb' }));

// Serve uploaded local card images (disk cache + automatic cloud PostgreSQL fallback!)
ensureUploadsDir();
app.get('/uploads/:filename', async (req, res) => {
  try {
    const file = await getUploadFile(String(req.params.filename || ''));
    if (!file) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', file.mime);
    res.setHeader('Cache-Control', 'public, max-age=2592000');
    res.send(file.data);
  } catch {
    res.status(500).end();
  }
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
  pingInterval: 10000,
  pingTimeout: 20000,
});

interface SocketMeta {
  roomId?: string;
  role?: 'admin' | 'player' | 'display';
  playerId?: string;
}

const socketMeta = new Map<string, SocketMeta>();

function broadcastRoomState(room: RoomState): void {
  const adminView = manager.sanitizeRoomForClient(room, 'admin');
  const publicView = manager.sanitizeRoomForClient(room, 'player');

  io.to(`room:${room.id}:admin`).emit('room:state', adminView);
  io.to(`room:${room.id}:player`).emit('room:state', publicView);
  io.to(`room:${room.id}:display`).emit('room:state', publicView);

  scheduleSaveRooms(() => manager.getAllRooms());
}

let manager = new GameManager([], broadcastRoomState);

function getLanAddresses(): string[] {
  const nets = os.networkInterfaces();
  const addresses: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        addresses.push(net.address);
      }
    }
  }
  return addresses;
}

function updateAdminCountForRoom(roomId: string): void {
  const roomSet = io.sockets.adapter.rooms.get(`room:${roomId}:admin`);
  manager.setAdminCount(roomId, roomSet ? roomSet.size : 0);
}

// ===================== REST API =====================

let runtimePublicUrl: string | null = process.env.PUBLIC_URL?.trim().replace(/\/+$/, '') || null;

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    rooms: manager.getAllRooms().length,
    cloudDb: isCloudDbEnabled(),
    uptime: process.uptime(),
  });
});

app.post('/api/internal/public-url', (req, res) => {
  const remote = req.socket.remoteAddress || '';
  const isLocalReq =
    remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
  if (!isLocalReq) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  const url = typeof req.body?.url === 'string' ? req.body.url.trim().replace(/\/+$/, '') : '';
  if (url.startsWith('https://')) {
    runtimePublicUrl = url;
    console.log(`\n🌐 URL Pública Online activa: ${runtimePublicUrl}\n   (Los códigos QR ahora apuntan a este enlace HTTPS para iOS, Android y 4G/5G)\n`);
    res.json({ ok: true, publicUrl: runtimePublicUrl });
    return;
  }
  res.status(400).json({ error: 'Invalid HTTPS URL' });
});

app.get('/api/network-info', (req, res) => {
  const lanIps = getLanAddresses();
  const envPublicUrl = runtimePublicUrl || '';
  const protoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const hostHeader = req.headers.host || `localhost:${PORT}`;
  const isLocalHost =
    hostHeader.startsWith('localhost') ||
    hostHeader.startsWith('127.0.0.1') ||
    /^\d+\.\d+\.\d+\.\d+(:\d+)?$/.test(hostHeader);
  const primaryLanIp = lanIps[0] || null;
  const preferredBaseUrl = envPublicUrl
    ? envPublicUrl
    : !isLocalHost
      ? `${protoHeader}://${hostHeader}`
      : primaryLanIp
        ? `http://${primaryLanIp}:${PORT}`
        : `http://localhost:${PORT}`;

  res.json({
    port: PORT,
    lanIps,
    publicUrl: envPublicUrl || (!isLocalHost ? `${protoHeader}://${hostHeader}` : null),
    preferredBaseUrl,
    localUrl: `http://localhost:${PORT}`,
  });
});

app.get('/api/qr', async (req, res) => {
  const text = String(req.query.text || '');
  if (!text) {
    res.status(400).json({ error: 'Missing text parameter' });
    return;
  }
  try {
    const dataUrl = await QRCode.toDataURL(text, {
      width: 300,
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    });
    res.json({ dataUrl });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate QR' });
  }
});

app.post('/api/rooms', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name : undefined;
  const room = manager.createRoom(name);
  res.json({
    roomId: room.id,
    name: room.name,
    playerCode: room.playerCode,
    adminCode: room.adminCode,
  });
});

app.get('/api/rooms', (_req, res) => {
  const list = manager.getAllRooms()
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 12)
    .map((r) => ({
      id: r.id,
      name: r.name,
      playerCode: r.playerCode,
      phase: r.phase,
      teamCount: r.teams.length,
      playerCount: r.players.length,
      createdAt: r.createdAt,
    }));
  res.json({ rooms: list });
});

app.get('/api/rooms/lookup/:code', (req, res) => {
  const code = String(req.params.code || '').trim();
  const match = manager.findRoomByAnyCode(code);
  if (!match) {
    res.status(404).json({ error: 'Código no encontrado. Comprueba que esté bien escrito.' });
    return;
  }
  res.json({
    role: match.role,
    summary: manager.getPublicSummary(match.room),
  });
});

// ===================== ORGANIZER AUTH & SAVED ROOMS =====================

function extractBearerToken(req: express.Request): string | null {
  const h = String(req.headers.authorization || '');
  if (h.toLowerCase().startsWith('bearer ')) {
    return h.slice(7).trim();
  }
  return null;
}

function requireOrganizer(req: express.Request, res: express.Response): { username: string } | null {
  const token = extractBearerToken(req);
  const user = verifyAdminToken(token);
  if (!user) {
    res.status(401).json({ error: 'Sesión de administrador no válida o expirada.' });
    return null;
  }
  return user;
}

app.get('/api/admin/auth/status', (req, res) => {
  const configured = isAdminConfigured();
  const user = verifyAdminToken(extractBearerToken(req));
  res.json({
    configured,
    authenticated: Boolean(user),
    username: user?.username ?? null,
    cloudDb: isCloudDbEnabled(),
  });
});

app.post('/api/admin/auth/setup', (req, res) => {
  const username = String(req.body?.username || '');
  const password = String(req.body?.password || '');
  const result = setupAdminAccount(username, password);
  if (result.error) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({ ok: true, token: result.token, username: result.username });
});

app.post('/api/admin/auth/login', (req, res) => {
  const username = String(req.body?.username || '');
  const password = String(req.body?.password || '');
  const result = loginAdminAccount(username, password);
  if (result.error) {
    res.status(401).json({ error: result.error });
    return;
  }
  res.json({ ok: true, token: result.token, username: result.username });
});

app.post('/api/admin/auth/logout', (req, res) => {
  logoutAdminToken(extractBearerToken(req));
  res.json({ ok: true });
});

app.get('/api/admin/rooms', (req, res) => {
  if (!requireOrganizer(req, res)) return;
  const rooms = manager
    .getAllRooms()
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((r) => ({
      id: r.id,
      name: r.name,
      playerCode: r.playerCode,
      adminCode: r.adminCode,
      phase: r.phase,
      createdAt: r.createdAt,
      teamCount: r.teams.length,
      playerCount: r.players.length,
      categoryCount: r.categories.length,
      cardCount: r.categories.reduce((acc, c) => acc + c.cards.length, 0),
    }));
  res.json({ rooms });
});

app.post('/api/admin/rooms/:id/duplicate', (req, res) => {
  if (!requireOrganizer(req, res)) return;
  const name = typeof req.body?.name === 'string' ? req.body.name : undefined;
  const result = manager.duplicateRoom(String(req.params.id), name);
  if (result.error || !result.room) {
    res.status(404).json({ error: result.error || 'No se pudo duplicar.' });
    return;
  }
  res.json({
    ok: true,
    room: {
      id: result.room.id,
      name: result.room.name,
      playerCode: result.room.playerCode,
      adminCode: result.room.adminCode,
    },
  });
});

app.delete('/api/admin/rooms/:id', (req, res) => {
  if (!requireOrganizer(req, res)) return;
  const ok = manager.deleteRoom(String(req.params.id));
  if (!ok) {
    res.status(404).json({ error: 'Partida no encontrada.' });
    return;
  }
  scheduleSaveRooms(() => manager.getAllRooms());
  res.json({ ok: true });
});

app.get('/api/admin/rooms/:id/export', async (req, res) => {
  const tokenUser = verifyAdminToken(extractBearerToken(req));
  const adminCodeHeader = String(req.headers['x-admin-code'] || '');
  const room = manager.getRoomById(String(req.params.id));
  if (!room) {
    res.status(404).json({ error: 'Partida no encontrada.' });
    return;
  }
  if (!tokenUser && room.adminCode.toUpperCase() !== adminCodeHeader.trim().toUpperCase()) {
    res.status(401).json({ error: 'No autorizado.' });
    return;
  }
  const embeddedCategories = await embedLocalImagesInCategoriesAsync(room.categories);
  res.json({
    format: 'quizarena-full-room-v1',
    exportedAt: Date.now(),
    name: room.name,
    settings: room.settings,
    teams: room.teams.map((t) => ({
      name: t.name,
      color: t.color,
      emoji: t.emoji,
    })),
    categories: embeddedCategories,
  });
});

app.post('/api/admin/rooms/import', (req, res) => {
  if (!requireOrganizer(req, res)) return;
  const result = manager.importFullRoom(req.body || {});
  if (result.error || !result.room) {
    res.status(400).json({ error: result.error || 'No se pudo importar la partida.' });
    return;
  }
  res.json({
    ok: true,
    room: {
      id: result.room.id,
      name: result.room.name,
      playerCode: result.room.playerCode,
      adminCode: result.room.adminCode,
    },
  });
});

// ===================== LOCAL IMAGE UPLOAD =====================

app.post('/api/uploads', async (req, res) => {
  const tokenUser = verifyAdminToken(extractBearerToken(req));
  const adminCodeHeader = String(req.headers['x-admin-code'] || '').trim();
  const validRoomAdmin = adminCodeHeader ? Boolean(manager.findRoomByAdminCode(adminCodeHeader)) : false;

  if (!tokenUser && !validRoomAdmin) {
    res.status(401).json({ error: 'Solo los administradores pueden subir imágenes.' });
    return;
  }

  const dataUrl = String(req.body?.dataUrl || '');
  const saved = await saveBase64ImageAsync(dataUrl);
  if (saved.error || !saved.url) {
    res.status(400).json({ error: saved.error || 'Error al guardar la imagen.' });
    return;
  }
  res.json({ ok: true, url: saved.url });
});

// ===================== SOCKET.IO =====================

function requireAdmin(socket: Socket): { roomId: string } | null {
  const meta = socketMeta.get(socket.id);
  if (!meta?.roomId || meta.role !== 'admin') {
    socket.emit('room:error', 'Acción reservada para administradores.');
    return null;
  }
  return { roomId: meta.roomId };
}

io.on('connection', (socket) => {
  socketMeta.set(socket.id, {});

  socket.on('admin:join', (payload: { adminCode: string }, cb?: (res: unknown) => void) => {
    const room = manager.findRoomByAdminCode(payload?.adminCode || '');
    if (!room) {
      cb?.({ ok: false, error: 'Código de administrador inválido.' });
      return;
    }

    // Leave any previous room channels
    const prev = socketMeta.get(socket.id);
    if (prev?.roomId && prev.role) {
      socket.leave(`room:${prev.roomId}:${prev.role}`);
    }

    socketMeta.set(socket.id, { roomId: room.id, role: 'admin' });
    socket.join(`room:${room.id}:admin`);
    updateAdminCountForRoom(room.id);

    const state = manager.sanitizeRoomForClient(room, 'admin');
    socket.emit('room:state', state);
    cb?.({ ok: true, roomId: room.id, state });
  });

  socket.on('display:join', (payload: { playerCode: string }, cb?: (res: unknown) => void) => {
    const room = manager.findRoomByPlayerCode(payload?.playerCode || '');
    if (!room) {
      cb?.({ ok: false, error: 'Código de sala no encontrado.' });
      return;
    }
    socketMeta.set(socket.id, { roomId: room.id, role: 'display' });
    socket.join(`room:${room.id}:display`);

    const state = manager.sanitizeRoomForClient(room, 'display');
    socket.emit('room:state', state);
    cb?.({ ok: true, roomId: room.id, state });
  });

  socket.on(
    'player:join',
    (
      payload: { playerCode: string; playerId?: string; name: string; teamId: string },
      cb?: (res: unknown) => void
    ) => {
      const room = manager.findRoomByPlayerCode(payload?.playerCode || '');
      if (!room) {
        cb?.({ ok: false, error: 'Código de sala no encontrado.' });
        return;
      }

      const result = manager.joinOrReconnectPlayer(room.id, socket.id, {
        playerId: payload.playerId,
        name: payload.name,
        teamId: payload.teamId,
      });

      if (result.error || !result.player) {
        cb?.({ ok: false, error: result.error || 'No se pudo unir a la sala.' });
        return;
      }

      socketMeta.set(socket.id, {
        roomId: room.id,
        role: 'player',
        playerId: result.player.id,
      });
      socket.join(`room:${room.id}:player`);

      const state = manager.sanitizeRoomForClient(room, 'player');
      socket.emit('room:state', state);
      cb?.({ ok: true, roomId: room.id, player: result.player, state });
    }
  );

  // ---- Player gameplay actions ----

  socket.on('player:buzz', (...args: unknown[]) => {
    const maybeCb = args[args.length - 1];
    const cb = typeof maybeCb === 'function' ? (maybeCb as (res: unknown) => void) : undefined;
    const meta = socketMeta.get(socket.id);
    if (!meta?.roomId || meta.role !== 'player' || !meta.playerId) {
      cb?.({ accepted: false, reason: 'No estás conectado como jugador.' });
      return;
    }
    const res = manager.handlePlayerBuzz(meta.roomId, meta.playerId);
    cb?.(res);
  });

  socket.on(
    'player:setBattleMode',
    (payload: { armed: boolean; targetTeamId: string | null }, cb?: (res: unknown) => void) => {
      const meta = socketMeta.get(socket.id);
      if (!meta?.roomId) return;
      const res = manager.updateSelectorBattleMode(
        meta.roomId,
        { isAdmin: meta.role === 'admin', playerId: meta.playerId },
        Boolean(payload?.armed),
        payload?.targetTeamId ?? null
      );
      cb?.(res);
    }
  );

  socket.on(
    'player:selectCard',
    (payload: { categoryId: string; cardId: string }, cb?: (res: unknown) => void) => {
      const meta = socketMeta.get(socket.id);
      if (!meta?.roomId || meta.role !== 'player' || !meta.playerId) {
        cb?.({ error: 'No estás conectado como jugador.' });
        return;
      }
      const res = manager.selectCard(
        meta.roomId,
        { isAdmin: false, playerId: meta.playerId },
        payload.categoryId,
        payload.cardId
      );
      if (typeof cb === 'function') cb(res);
    }
  );

  socket.on(
    'player:submitMetric',
    (payload: { values: number[] }, cb?: (res: unknown) => void) => {
      const meta = socketMeta.get(socket.id);
      if (!meta?.roomId || meta.role !== 'player' || !meta.playerId) {
        if (typeof cb === 'function') cb({ error: 'No estás conectado como jugador.' });
        return;
      }
      const res = manager.submitMetricDrawing(meta.roomId, meta.playerId, payload?.values);
      if (typeof cb === 'function') cb(res);
    }
  );

  socket.on(
    'player:submitMultipleChoice',
    (payload: { optionIndex: number }, cb?: (res: unknown) => void) => {
      const meta = socketMeta.get(socket.id);
      if (!meta?.roomId || meta.role !== 'player' || !meta.playerId) {
        if (typeof cb === 'function') cb({ error: 'No estás conectado como jugador.' });
        return;
      }
      const res = manager.submitMultipleChoiceAnswer(
        meta.roomId,
        { isAdmin: false, playerId: meta.playerId },
        payload?.optionIndex
      );
      if (typeof cb === 'function') cb(res);
    }
  );

  socket.on(
    'player:submitOrdering',
    (payload: { orderedIds: string[] }, cb?: (res: unknown) => void) => {
      const meta = socketMeta.get(socket.id);
      if (!meta?.roomId || meta.role !== 'player' || !meta.playerId) {
        if (typeof cb === 'function') cb({ error: 'No estás conectado como jugador.' });
        return;
      }
      const res = manager.submitOrderingAnswer(meta.roomId, meta.playerId, payload?.orderedIds);
      if (typeof cb === 'function') cb(res);
    }
  );

  // ---- Admin live controls ----

  socket.on('admin:startGame', () => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.startGame(ctx.roomId);
  });

  socket.on('admin:finishGame', () => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.finishGame(ctx.roomId);
  });

  socket.on('admin:resetGame', () => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.resetGame(ctx.roomId);
  });

  socket.on(
    'admin:startBuzz',
    (
      payload: { purpose?: 'select_card' | 'answer_card' | 'rebound' | 'battle'; allowedTeamIds?: string[]; countdownSeconds?: number } = {},
      cb?: (res: unknown) => void
    ) => {
      const ctx = requireAdmin(socket);
      if (!ctx) return;
      const res = manager.startBuzzCountdown(
        ctx.roomId,
        payload.purpose,
        payload.allowedTeamIds,
        payload.countdownSeconds
      );
      cb?.(res);
    }
  );

  socket.on('admin:cancelBuzz', () => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.cancelBuzz(ctx.roomId);
  });

  socket.on('admin:skipBuzzReveal', () => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.skipBuzzReveal(ctx.roomId);
  });

  socket.on('admin:assignSelector', (payload: { teamId: string }, cb?: (res: unknown) => void) => {
    const ctx = requireAdmin(socket);
    if (!ctx) return;
    const res = manager.assignSelectorManually(ctx.roomId, payload?.teamId);
    if (typeof cb === 'function') cb(res);
  });

  socket.on(
    'admin:openCard',
    (
      payload: {
        categoryId: string;
        cardId: string;
        battle?: { challengerTeamId: string; defenderTeamId: string } | null;
      },
      cb?: (res: unknown) => void
    ) => {
      const ctx = requireAdmin(socket);
      if (!ctx) return;
      const res = manager.selectCard(
        ctx.roomId,
        { isAdmin: true },
        payload.categoryId,
        payload.cardId,
        payload.battle ?? null
      );
      if (typeof cb === 'function') cb(res);
    }
  );

  socket.on('admin:setAnsweringTeam', (payload: { teamId: string | null }) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.setAnsweringTeamManually(ctx.roomId, payload?.teamId ?? null);
  });

  socket.on('admin:toggleHint', () => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.toggleCardHint(ctx.roomId);
  });

  socket.on('admin:toggleAnswer', () => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.toggleCardAnswer(ctx.roomId);
  });

  socket.on('admin:clearMetricSubmission', (payload: { teamId: string }) => {
    const ctx = requireAdmin(socket);
    if (ctx && payload?.teamId) manager.clearMetricSubmission(ctx.roomId, payload.teamId);
  });

  socket.on(
    'admin:submitMultipleChoice',
    (payload: { optionIndex: number }, cb?: (res: unknown) => void) => {
      const ctx = requireAdmin(socket);
      if (!ctx) return;
      const res = manager.submitMultipleChoiceAnswer(
        ctx.roomId,
        { isAdmin: true },
        payload?.optionIndex
      );
      if (typeof cb === 'function') cb(res);
    }
  );

  socket.on('admin:clearOrderingSubmission', (payload: { teamId: string }) => {
    const ctx = requireAdmin(socket);
    if (ctx && payload?.teamId) manager.clearOrderingSubmission(ctx.roomId, payload.teamId);
  });

  socket.on('admin:shuffleTeams', () => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.shuffleTeamsNow(ctx.roomId);
  });

  socket.on('admin:timer', (payload: { action: 'start' | 'pause' | 'reset'; seconds?: number }) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.controlCardTimer(ctx.roomId, payload.action, payload.seconds);
  });

  socket.on('admin:judgeCorrect', (payload: { teamId?: string } = {}, cb?: (res: unknown) => void) => {
    const ctx = requireAdmin(socket);
    if (!ctx) return;
    const res = manager.judgeCardCorrect(ctx.roomId, payload?.teamId);
    if (typeof cb === 'function') cb(res);
  });

  socket.on(
    'admin:judgeWrongRebound',
    (payload: { autoLaunchCountdown?: boolean } = {}, cb?: (res: unknown) => void) => {
      const ctx = requireAdmin(socket);
      if (!ctx) return;
      const res = manager.judgeCardWrongAndRebound(ctx.roomId, payload?.autoLaunchCountdown ?? true);
      if (typeof cb === 'function') cb(res);
    }
  );

  socket.on('admin:resolveBattle', (payload: { winnerTeamId: string | null }, cb?: (res: unknown) => void) => {
    const ctx = requireAdmin(socket);
    if (!ctx) return;
    const res = manager.resolveBattle(ctx.roomId, payload?.winnerTeamId ?? null);
    if (typeof cb === 'function') cb(res);
  });

  socket.on('admin:closeCard', (payload: { restoreToHidden?: boolean } = {}) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.closeActiveCard(ctx.roomId, Boolean(payload.restoreToHidden));
  });

  socket.on('admin:toggleLeaderboard', (payload: { show?: boolean } = {}) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.toggleLeaderboardOverlay(ctx.roomId, payload.show);
  });

  // ---- Manual Team / Score / Player Management ----

  socket.on('admin:adjustScore', (payload: { teamId: string; delta: number; reason?: string }) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.adjustTeamScore(ctx.roomId, payload.teamId, payload.delta, payload.reason);
  });

  socket.on('admin:addTeam', (payload: { name: string; color: string; emoji: string }) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.addTeam(ctx.roomId, payload);
  });

  socket.on('admin:updateTeam', (payload: { teamId: string; patch: { name?: string; color?: string; emoji?: string; score?: number } }) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.updateTeam(ctx.roomId, payload.teamId, payload.patch);
  });

  socket.on('admin:deleteTeam', (payload: { teamId: string }, cb?: (res: unknown) => void) => {
    const ctx = requireAdmin(socket);
    if (!ctx) return;
    const res = manager.deleteTeam(ctx.roomId, payload?.teamId);
    if (typeof cb === 'function') cb(res);
  });

  socket.on('admin:movePlayer', (payload: { playerId: string; newTeamId: string }) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.movePlayerToTeam(ctx.roomId, payload.playerId, payload.newTeamId);
  });

  socket.on('admin:kickPlayer', (payload: { playerId: string }) => {
    const ctx = requireAdmin(socket);
    if (!ctx) return;
    const kickedSocketId = manager.kickPlayer(ctx.roomId, payload.playerId);
    if (kickedSocketId) {
      io.to(kickedSocketId).emit('player:kicked', 'Has sido expulsado de la sala por el administrador.');
    }
  });

  // ---- Board & Settings Editor ----

  socket.on('admin:updateRoomName', (payload: { name: string }) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.updateRoomName(ctx.roomId, payload.name);
  });

  socket.on('admin:updateSettings', (payload: Record<string, unknown>) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.updateSettings(ctx.roomId, payload);
  });

  socket.on('admin:addCategory', (payload: { name: string; icon: string; color: string; rowPoints?: number[] }) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.addCategory(ctx.roomId, payload);
  });

  socket.on('admin:updateCategory', (payload: { categoryId: string; patch: { name?: string; icon?: string; color?: string } }) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.updateCategory(ctx.roomId, payload.categoryId, payload.patch);
  });

  socket.on('admin:deleteCategory', (payload: { categoryId: string }) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.deleteCategory(ctx.roomId, payload.categoryId);
  });

  socket.on('admin:reorderCategories', (payload: { orderedCategoryIds: string[] }) => {
    const ctx = requireAdmin(socket);
    if (ctx && Array.isArray(payload?.orderedCategoryIds)) {
      manager.reorderCategories(ctx.roomId, payload.orderedCategoryIds);
    }
  });

  socket.on('admin:addCard', (payload: { categoryId: string; card: Record<string, unknown> }) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.addCard(ctx.roomId, payload.categoryId, payload.card);
  });

  socket.on('admin:updateCard', (payload: { categoryId: string; cardId: string; patch: Record<string, unknown> }) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.updateCard(ctx.roomId, payload.categoryId, payload.cardId, payload.patch);
  });

  socket.on('admin:deleteCard', (payload: { categoryId: string; cardId: string }) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.deleteCard(ctx.roomId, payload.categoryId, payload.cardId);
  });

  socket.on('admin:resetCard', (payload: { categoryId: string; cardId: string }) => {
    const ctx = requireAdmin(socket);
    if (ctx) manager.resetCardToHidden(ctx.roomId, payload.categoryId, payload.cardId);
  });

  socket.on('admin:importCategories', (payload: { categories: unknown }, cb?: (res: unknown) => void) => {
    const ctx = requireAdmin(socket);
    if (!ctx) return;
    const res = manager.importCategories(ctx.roomId, payload?.categories as never);
    if (typeof cb === 'function') cb(res);
  });

  socket.on('disconnect', () => {
    const meta = socketMeta.get(socket.id);
    socketMeta.delete(socket.id);
    if (meta?.role === 'player') {
      manager.disconnectSocket(socket.id);
    } else if (meta?.role === 'admin' && meta.roomId) {
      setTimeout(() => updateAdminCountForRoom(meta.roomId!), 50);
    }
  });
});

// Serve built frontend if present (unified single-port deployment!)
const distPath = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

async function bootstrap() {
  await initCloudDb();
  await initAuthStore();
  const initialRooms = await loadInitialRooms();
  manager = new GameManager(initialRooms, broadcastRoomState);

  server.listen(PORT, '0.0.0.0', () => {
    const lans = getLanAddresses();
    console.log(`\n🎮 QuizArena Server escuchando en:`);
    console.log(`   Local:   http://localhost:${PORT}`);
    for (const ip of lans) {
      console.log(`   Red WiFi: http://${ip}:${PORT}  <-- Abre esto en los móviles`);
    }
    console.log(
      isCloudDbEnabled()
        ? `   Almacenamiento: ☁️  PostgreSQL en la nube (permanente)`
        : `   Almacenamiento: 💾 Disco local (data/)`
    );
    console.log('');
  });
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
