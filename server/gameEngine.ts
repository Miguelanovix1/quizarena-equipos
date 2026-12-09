import crypto from 'node:crypto';
import {
  ActiveCardState,
  BuzzPurpose,
  Card,
  Category,
  GameSettings,
  HistoryEvent,
  Player,
  PublicRoomSummary,
  RoomNotification,
  RoomState,
  Team,
} from './types.js';
import {
  createDefaultCategories,
  createDefaultSettings,
  createDefaultTeams,
} from './defaultData.js';
import { materializeDataImagesInCategories } from './uploads.js';
import {
  computeMetricAccuracy,
  normalizeMetricConfig,
  sanitizeMetricConfigForPlayer,
} from './metricUtils.js';
import {
  computeOrderingScore,
  normalizeMultipleChoiceConfig,
  normalizeOrderingConfig,
  sanitizeMultipleChoiceForPlayer,
  sanitizeOrderingForPlayer,
  shuffleOrderingIds,
} from './questionUtils.js';

function uid(prefix = ''): string {
  return `${prefix}${crypto.randomBytes(4).toString('hex')}`;
}

function generateNumericCode(length = 6): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += Math.floor(Math.random() * 10).toString();
  }
  return code;
}

function generateAdminCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `ADM-${suffix}`;
}

export class GameManager {
  private rooms = new Map<string, RoomState>();
  private buzzTimers = new Map<string, NodeJS.Timeout>();
  private transitionTimers = new Map<string, NodeJS.Timeout>();
  private onStateChanged: (room: RoomState) => void;

  constructor(initialRooms: RoomState[], onStateChanged: (room: RoomState) => void) {
    this.onStateChanged = onStateChanged;
    for (const r of initialRooms) {
      this.rooms.set(r.id, r);
    }
  }

  public getAllRooms(): RoomState[] {
    return Array.from(this.rooms.values());
  }

  public getRoomById(id: string): RoomState | undefined {
    return this.rooms.get(id);
  }

  public findRoomByPlayerCode(code: string): RoomState | undefined {
    const clean = code.trim().toUpperCase();
    for (const room of this.rooms.values()) {
      if (room.playerCode.toUpperCase() === clean) return room;
    }
    return undefined;
  }

  public findRoomByAdminCode(code: string): RoomState | undefined {
    const clean = code.trim().toUpperCase();
    for (const room of this.rooms.values()) {
      if (room.adminCode.toUpperCase() === clean) return room;
    }
    return undefined;
  }

  public findRoomByAnyCode(code: string): { room: RoomState; role: 'player' | 'admin' } | undefined {
    const clean = code.trim().toUpperCase();
    for (const room of this.rooms.values()) {
      if (room.adminCode.toUpperCase() === clean) return { room, role: 'admin' };
      if (room.playerCode.toUpperCase() === clean) return { room, role: 'player' };
    }
    return undefined;
  }

  public getPublicSummary(room: RoomState): PublicRoomSummary {
    return {
      id: room.id,
      name: room.name,
      playerCode: room.playerCode,
      phase: room.phase,
      allowPlayersJoinMidGame: room.settings.allowPlayersJoinMidGame,
      randomTeamAssignment: Boolean(room.settings.randomTeamAssignment),
      teams: room.teams.map((t) => ({
        id: t.id,
        name: t.name,
        color: t.color,
        emoji: t.emoji,
        playerCount: room.players.filter((p) => p.teamId === t.id).length,
      })),
    };
  }

  public sanitizeRoomForClient(room: RoomState, role: 'admin' | 'player' | 'display'): RoomState {
    const snapshot: RoomState = {
      ...room,
      serverTime: Date.now(),
    };
    if (role === 'admin') {
      return snapshot;
    }

    const activeCardId = room.activeCard?.cardId ?? null;
    const hintRevealed = room.activeCard?.hintRevealed ?? false;
    const answerRevealed = room.activeCard?.answerRevealed ?? false;

    const sanitizedActiveCard = room.activeCard
      ? {
          ...room.activeCard,
          metricSubmissions: room.activeCard.metricSubmissions
            ? Object.fromEntries(
                Object.entries(room.activeCard.metricSubmissions).map(([tid, sub]) => [
                  tid,
                  answerRevealed
                    ? sub
                    : {
                        teamId: sub.teamId,
                        playerId: sub.playerId,
                        playerName: sub.playerName,
                        submittedAt: sub.submittedAt,
                        values: sub.values,
                      },
                ])
              )
            : undefined,
          orderingSubmissions: room.activeCard.orderingSubmissions
            ? Object.fromEntries(
                Object.entries(room.activeCard.orderingSubmissions).map(([tid, sub]) => [
                  tid,
                  answerRevealed
                    ? sub
                    : {
                        teamId: sub.teamId,
                        playerId: sub.playerId,
                        playerName: sub.playerName,
                        submittedAt: sub.submittedAt,
                        orderedIds: sub.orderedIds,
                      },
                ])
              )
            : undefined,
        }
      : null;

    return {
      ...snapshot,
      adminCode: '',
      activeCard: sanitizedActiveCard,
      categories: room.categories.map((cat) => ({
        ...cat,
        cards: cat.cards.map((card) => {
          if (card.status === 'hidden') {
            return {
              ...card,
              title: '',
              prompt: '',
              hint: undefined,
              answer: '',
              imageUrl: undefined,
              metricConfig: undefined,
              multipleChoiceConfig: undefined,
              orderingConfig: undefined,
            };
          }
          if (card.id === activeCardId) {
            return {
              ...card,
              hint: hintRevealed ? card.hint : undefined,
              answer: answerRevealed ? card.answer : '',
              metricConfig: sanitizeMetricConfigForPlayer(card.metricConfig, answerRevealed),
              multipleChoiceConfig: sanitizeMultipleChoiceForPlayer(
                card.multipleChoiceConfig,
                answerRevealed
              ),
              orderingConfig: sanitizeOrderingForPlayer(
                card.orderingConfig,
                answerRevealed,
                room.activeCard?.orderingShuffledIds
              ),
            };
          }
          // Completed or failed cards keep title & prompt; answer stays hidden unless revealed or completed
          return {
            ...card,
            hint: undefined,
            answer: card.status === 'completed' ? card.answer : '',
            metricConfig: card.status === 'completed' ? card.metricConfig : undefined,
            multipleChoiceConfig:
              card.status === 'completed' ? card.multipleChoiceConfig : undefined,
            orderingConfig: card.status === 'completed' ? card.orderingConfig : undefined,
          };
        }),
      })),
    };
  }

  public createRoom(name?: string): RoomState {
    let playerCode = generateNumericCode(6);
    while (this.findRoomByAnyCode(playerCode)) {
      playerCode = generateNumericCode(6);
    }
    let adminCode = generateAdminCode();
    while (this.findRoomByAnyCode(adminCode)) {
      adminCode = generateAdminCode();
    }

    const room: RoomState = {
      id: uid('room-'),
      name: name?.trim() || 'Gran Torneo por Equipos',
      playerCode,
      adminCode,
      createdAt: Date.now(),
      phase: 'lobby',
      categories: createDefaultCategories(),
      teams: createDefaultTeams(),
      players: [],
      adminCount: 0,
      settings: createDefaultSettings(),
      buzz: null,
      selector: null,
      activeCard: null,
      showLeaderboardOverlay: false,
      history: [],
      lastNotification: null,
      serverTime: Date.now(),
    };

    this.pushHistory(room, 'system', `Sala "${room.name}" creada.`);
    this.rooms.set(room.id, room);
    this.emit(room);
    return room;
  }

  private clearTimers(roomId: string): void {
    const bt = this.buzzTimers.get(roomId);
    if (bt) {
      clearTimeout(bt);
      this.buzzTimers.delete(roomId);
    }
    const tt = this.transitionTimers.get(roomId);
    if (tt) {
      clearTimeout(tt);
      this.transitionTimers.delete(roomId);
    }
  }

  private notify(
    room: RoomState,
    kind: RoomNotification['kind'],
    title: string,
    subtitle?: string
  ): void {
    room.lastNotification = {
      id: uid('notif-'),
      kind,
      title,
      subtitle,
      timestamp: Date.now(),
    };
  }

  private pushHistory(
    room: RoomState,
    type: HistoryEvent['type'],
    message: string,
    teamId?: string,
    delta?: number
  ): void {
    room.history.unshift({
      id: uid('ev-'),
      timestamp: Date.now(),
      type,
      message,
      teamId,
      delta,
    });
    if (room.history.length > 100) {
      room.history.length = 100;
    }
  }

  private emit(room: RoomState): void {
    room.serverTime = Date.now();
    this.onStateChanged(room);
  }

  private findCard(room: RoomState, categoryId: string, cardId: string): { category: Category; card: Card } | null {
    const category = room.categories.find((c) => c.id === categoryId);
    if (!category) return null;
    const card = category.cards.find((c) => c.id === cardId);
    if (!card) return null;
    return { category, card };
  }

  private findTeam(room: RoomState, teamId: string | null | undefined): Team | undefined {
    if (!teamId) return undefined;
    return room.teams.find((t) => t.id === teamId);
  }

  private applyScoreDelta(room: RoomState, team: Team, delta: number): number {
    const next = team.score + delta;
    if (!room.settings.allowNegativeScores && next < 0) {
      const actualDelta = -team.score;
      team.score = 0;
      return actualDelta;
    }
    team.score = next;
    return delta;
  }

  // ===================== PLAYERS & CONNECTIONS =====================

  public joinOrReconnectPlayer(
    roomId: string,
    socketId: string,
    payload: { playerId?: string; name: string; teamId: string }
  ): { player?: Player; error?: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { error: 'Sala no encontrada.' };

    // Try reconnect by playerId first
    if (payload.playerId) {
      const existing = room.players.find((p) => p.id === payload.playerId);
      if (existing) {
        existing.socketId = socketId;
        existing.connected = true;
        if (payload.name?.trim()) {
          existing.name = payload.name.trim().slice(0, 28);
        }
        if (payload.teamId && room.teams.some((t) => t.id === payload.teamId)) {
          existing.teamId = payload.teamId;
        }
        this.emit(room);
        return { player: existing };
      }
    }

    if (room.phase !== 'lobby' && !room.settings.allowPlayersJoinMidGame) {
      return { error: 'La partida ya ha comenzado y no admite nuevos jugadores.' };
    }

    const cleanName = payload.name?.trim().slice(0, 28);
    if (!cleanName) return { error: 'Debes introducir tu nombre.' };

    const isRandomMode = Boolean(room.settings.randomTeamAssignment);
    let assignedTeamId = '';
    let assignedTeam: Team | undefined;

    if (isRandomMode && room.phase === 'lobby') {
      // Keep team unassigned until admin starts the game and runs the equitable random draw
      assignedTeamId = '';
    } else if (isRandomMode && room.phase !== 'lobby') {
      // Late joiner in random mode: assign randomly among the teams with the fewest current members
      const counts = room.teams.map((t) => ({
        team: t,
        count: room.players.filter((p) => p.teamId === t.id).length,
      }));
      const minCount = Math.min(...counts.map((c) => c.count));
      const smallest = counts.filter((c) => c.count === minCount);
      const picked = smallest[Math.floor(Math.random() * smallest.length)]?.team;
      if (!picked) return { error: 'No hay equipos disponibles.' };
      assignedTeam = picked;
      assignedTeamId = picked.id;
    } else {
      const team = room.teams.find((t) => t.id === payload.teamId);
      if (!team) return { error: 'El equipo seleccionado no existe.' };
      assignedTeam = team;
      assignedTeamId = team.id;
    }

    const newPlayer: Player = {
      id: payload.playerId || uid('plr-'),
      socketId,
      name: cleanName,
      teamId: assignedTeamId,
      connected: true,
      joinedAt: Date.now(),
      buzzHistory: [],
    };
    room.players.push(newPlayer);
    this.pushHistory(
      room,
      'system',
      assignedTeam
        ? `${newPlayer.name} se unió a ${assignedTeam.emoji} ${assignedTeam.name}.`
        : `${newPlayer.name} entró en la sala de espera (sorteo aleatorio de equipos).`,
      assignedTeam?.id
    );
    this.emit(room);
    return { player: newPlayer };
  }

  private assignPlayersRandomlyEquitably(room: RoomState): void {
    if (room.teams.length === 0 || room.players.length === 0) return;

    // Fisher-Yates shuffle players
    const shuffledPlayers = [...room.players];
    for (let i = shuffledPlayers.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffledPlayers[i], shuffledPlayers[j]] = [shuffledPlayers[j], shuffledPlayers[i]];
    }

    // Fisher-Yates shuffle teams so any +1 remainder is also fair/random
    const shuffledTeams = [...room.teams];
    for (let i = shuffledTeams.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffledTeams[i], shuffledTeams[j]] = [shuffledTeams[j], shuffledTeams[i]];
    }

    for (let i = 0; i < shuffledPlayers.length; i++) {
      shuffledPlayers[i].teamId = shuffledTeams[i % shuffledTeams.length].id;
    }
  }

  public shuffleTeamsNow(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room || room.teams.length === 0) return;
    this.assignPlayersRandomlyEquitably(room);
    this.notify(
      room,
      'success',
      '🎲 ¡Equipos sorteados aleatoriamente!',
      'Todos los jugadores han sido repartidos de forma equitativa.'
    );
    this.pushHistory(room, 'system', '🎲 El administrador sorteó aleatoriamente todos los equipos.');
    this.emit(room);
  }

  public disconnectSocket(socketId: string): void {
    for (const room of this.rooms.values()) {
      const player = room.players.find((p) => p.socketId === socketId);
      if (player) {
        player.connected = false;
        player.socketId = null;
        this.emit(room);
      }
    }
  }

  public setAdminCount(roomId: string, count: number): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    room.adminCount = Math.max(0, count);
    this.emit(room);
  }

  // ===================== GAME FLOW =====================

  public startGame(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    if (room.teams.length === 0) return;
    this.clearTimers(roomId);

    const shouldAssignRandom =
      Boolean(room.settings.randomTeamAssignment) ||
      room.players.some((p) => !p.teamId || !room.teams.some((t) => t.id === p.teamId));

    if (shouldAssignRandom && room.players.length > 0) {
      this.assignPlayersRandomlyEquitably(room);
    }

    room.phase = 'board_idle';
    room.buzz = null;
    room.selector = null;
    room.activeCard = null;
    room.showLeaderboardOverlay = false;
    this.notify(
      room,
      shouldAssignRandom ? 'success' : 'info',
      shouldAssignRandom ? '🎲 ¡Equipos sorteados! ¡Comienza la partida!' : '¡Comienza la partida!',
      shouldAssignRandom
        ? 'Mira tu equipo asignado arriba. Esperando la primera cuenta atrás.'
        : 'Esperando a que el administrador lance la cuenta atrás.'
    );
    this.pushHistory(
      room,
      'system',
      shouldAssignRandom
        ? '🎲 Equipos asignados de forma aleatoria y equitativa. ¡Comienza la partida!'
        : '¡La partida ha comenzado!'
    );
    this.emit(room);
  }

  public finishGame(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    this.clearTimers(roomId);
    room.phase = 'finished';
    room.buzz = null;
    room.selector = null;
    room.activeCard = null;
    room.showLeaderboardOverlay = true;
    this.notify(room, 'success', '¡Partida finalizada!', 'Consulta el podio final.');
    this.pushHistory(room, 'system', 'Partida finalizada por el administrador.');
    this.emit(room);
  }

  public resetGame(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    this.clearTimers(roomId);
    room.phase = 'board_idle';
    room.buzz = null;
    room.selector = null;
    room.activeCard = null;
    room.showLeaderboardOverlay = false;
    for (const team of room.teams) {
      team.score = 0;
      team.cardsWon = 0;
      team.battlesWon = 0;
      team.battlesLost = 0;
    }
    for (const player of room.players) {
      player.buzzHistory = [];
    }
    for (const cat of room.categories) {
      for (const card of cat.cards) {
        card.status = 'hidden';
        card.wonByTeamId = null;
        card.wasBattle = false;
        card.awardedPoints = undefined;
      }
    }
    this.notify(room, 'info', 'Partida reiniciada', 'Tablero y marcadores listos desde cero.');
    this.pushHistory(room, 'system', 'El administrador reinició la partida.');
    this.emit(room);
  }

  // ===================== BUZZ SYSTEM =====================

  public startBuzzCountdown(
    roomId: string,
    purpose?: BuzzPurpose,
    customAllowedTeamIds?: string[],
    customCountdownSec?: number
  ): { error?: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { error: 'Sala no encontrada.' };

    this.clearTimers(roomId);

    // Determine sensible default purpose based on current state
    let resolvedPurpose: BuzzPurpose = purpose ?? (room.activeCard ? (room.activeCard.battle ? 'battle' : 'answer_card') : 'select_card');

    // Determine allowed teams
    let allowedTeamIds: string[];
    if (customAllowedTeamIds && customAllowedTeamIds.length > 0) {
      allowedTeamIds = customAllowedTeamIds;
    } else if (room.activeCard?.battle) {
      resolvedPurpose = 'battle';
      allowedTeamIds = [
        room.activeCard.battle.challengerTeamId,
        room.activeCard.battle.defenderTeamId,
      ].filter((id) => !room.activeCard!.lockedOutTeamIds.includes(id));
    } else if (room.activeCard) {
      allowedTeamIds = room.teams
        .map((t) => t.id)
        .filter((id) => !room.activeCard!.lockedOutTeamIds.includes(id));
    } else {
      allowedTeamIds = room.teams.map((t) => t.id);
    }

    if (allowedTeamIds.length === 0) {
      return { error: 'No quedan equipos disponibles para pulsar el buzz.' };
    }

    const countdownSec = Math.max(
      0,
      Math.min(10, customCountdownSec ?? room.settings.countdownSeconds)
    );
    const now = Date.now();
    const countdownEndsAt = now + countdownSec * 1000;

    if (resolvedPurpose === 'select_card') {
      room.selector = null;
    }

    room.showLeaderboardOverlay = false;
    room.buzz = {
      purpose: resolvedPurpose,
      countdownSeconds: countdownSec,
      countdownEndsAt,
      openedAt: countdownSec === 0 ? now : null,
      allowedTeamIds,
      winner: null,
    };
    room.phase = countdownSec === 0 ? 'buzz_open' : 'buzz_countdown';

    const labelMap: Record<BuzzPurpose, string> = {
      select_card: '¡Cuenta atrás para ELEGIR tarjeta!',
      answer_card: '¡Cuenta atrás para RESPONDER!',
      rebound: '🔄 ¡REBOTE! Cuenta atrás para responder',
      battle: '⚔️ ¡BATALLA! Cuenta atrás para los duelistas',
    };
    this.notify(
      room,
      resolvedPurpose === 'rebound' ? 'rebound' : resolvedPurpose === 'battle' ? 'battle' : 'buzz',
      labelMap[resolvedPurpose],
      countdownSec > 0 ? `Preparados... ${countdownSec}s` : '¡PULSA YA!'
    );

    if (countdownSec > 0) {
      const timer = setTimeout(() => {
        const latest = this.rooms.get(roomId);
        if (!latest || !latest.buzz || latest.phase !== 'buzz_countdown') return;
        latest.phase = 'buzz_open';
        latest.buzz.openedAt = Date.now();
        this.emit(latest);
      }, countdownSec * 1000);
      this.buzzTimers.set(roomId, timer);
    }

    this.emit(room);
    return {};
  }

  public cancelBuzz(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    this.clearTimers(roomId);
    room.buzz = null;
    room.phase = room.activeCard ? 'card_active' : 'board_idle';
    this.notify(room, 'info', 'Cuenta atrás cancelada');
    this.emit(room);
  }

  public handlePlayerBuzz(roomId: string, playerId: string): { accepted: boolean; reason?: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { accepted: false, reason: 'Sala no encontrada.' };
    if (room.phase !== 'buzz_open' || !room.buzz) {
      return { accepted: false, reason: 'El pulsador no está abierto todavía.' };
    }
    if (room.buzz.winner) {
      return { accepted: false, reason: '¡Otro jugador se te adelantó!' };
    }

    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { accepted: false, reason: 'Jugador no encontrado.' };

    if (!room.buzz.allowedTeamIds.includes(player.teamId)) {
      return { accepted: false, reason: 'Tu equipo no puede pulsar en esta ronda.' };
    }

    const team = this.findTeam(room, player.teamId);
    if (!team) return { accepted: false, reason: 'Equipo no encontrado.' };

    const reactionMs = Math.max(1, Date.now() - (room.buzz.openedAt ?? Date.now()));
    const buzzHistoryId = uid('bz-');

    const activeCardLookup = room.activeCard
      ? this.findCard(room, room.activeCard.categoryId, room.activeCard.cardId)
      : null;

    player.buzzHistory.unshift({
      id: buzzHistoryId,
      timestamp: Date.now(),
      purpose: room.buzz.purpose,
      cardId: activeCardLookup?.card.id,
      cardTitle: activeCardLookup?.card.title,
      categoryName: activeCardLookup?.category.name,
      pointsAtBuzz: room.activeCard?.currentPoints,
      reactionMs,
      outcome: room.buzz.purpose === 'select_card' ? 'selected' : 'pending',
    });

    room.buzz.winner = {
      playerId: player.id,
      playerName: player.name,
      teamId: team.id,
      reactionMs,
      buzzHistoryId,
    };

    const purpose = room.buzz.purpose;

    this.notify(
      room,
      'buzz',
      `⚡ ¡BUZZ de ${player.name}!`,
      `${team.emoji} ${team.name} (${reactionMs} ms)`
    );
    this.pushHistory(
      room,
      'buzz',
      `⚡ ${player.name} (${team.emoji} ${team.name}) pulsó primero en ${reactionMs}ms.`,
      team.id
    );

    this.emit(room);

    // After a short dramatic reveal (1.6s), transition automatically to the next phase
    const t = setTimeout(() => {
      this.finalizeBuzzWinner(roomId, purpose);
    }, 1600);
    this.transitionTimers.set(roomId, t);

    return { accepted: true };
  }

  private finalizeBuzzWinner(roomId: string, purpose: BuzzPurpose): void {
    const room = this.rooms.get(roomId);
    if (!room || !room.buzz?.winner) return;

    const winner = room.buzz.winner;
    const team = this.findTeam(room, winner.teamId);
    room.buzz = null;

    if (purpose === 'select_card') {
      room.selector = {
        teamId: winner.teamId,
        playerId: winner.playerId,
        playerName: winner.playerName,
        buzzHistoryId: winner.buzzHistoryId,
        battleModeArmed: false,
        battleTargetTeamId: null,
      };
      room.phase = 'selecting_card';
      this.notify(
        room,
        'info',
        `${team?.emoji ?? ''} ${team?.name ?? 'Equipo'} elige tarjeta`,
        'El tablero está desbloqueado para su selección.'
      );
    } else if (room.activeCard) {
      room.activeCard.answeringTeamId = winner.teamId;
      room.activeCard.answeringPlayerId = winner.playerId;
      room.activeCard.answeringPlayerName = winner.playerName;
      room.activeCard.activeBuzzHistoryId = winner.buzzHistoryId;
      room.phase = 'card_active';
    } else {
      room.phase = 'board_idle';
    }

    this.emit(room);
  }

  public skipBuzzReveal(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room || !room.buzz?.winner) return;
    this.clearTimers(roomId);
    this.finalizeBuzzWinner(roomId, room.buzz.purpose);
  }

  // ===================== SELECTION & BATTLE SETUP =====================

  public assignSelectorManually(roomId: string, teamId: string): { error?: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { error: 'Sala no encontrada.' };
    const team = this.findTeam(room, teamId);
    if (!team) return { error: 'Equipo no encontrado.' };

    this.clearTimers(roomId);
    room.buzz = null;
    room.activeCard = null;
    room.showLeaderboardOverlay = false;
    room.selector = {
      teamId: team.id,
      playerId: null,
      playerName: null,
      buzzHistoryId: null,
      battleModeArmed: false,
      battleTargetTeamId: null,
    };
    room.phase = 'selecting_card';
    this.notify(
      room,
      'info',
      `Turno asignado a ${team.emoji} ${team.name}`,
      'Pueden elegir una tarjeta o declarar una Batalla.'
    );
    this.pushHistory(room, 'system', `Admin asignó turno de selección a ${team.emoji} ${team.name}.`, team.id);
    this.emit(room);
    return {};
  }

  private canPlayerControlSelection(room: RoomState, playerId: string): boolean {
    if (room.phase !== 'selecting_card' || !room.selector) return false;
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return false;
    if (player.teamId !== room.selector.teamId) return false;
    if (
      room.settings.whoCanSelectCard === 'buzz_winner' &&
      room.selector.playerId &&
      player.id !== room.selector.playerId
    ) {
      return false;
    }
    return true;
  }

  public updateSelectorBattleMode(
    roomId: string,
    actor: { isAdmin: boolean; playerId?: string },
    battleModeArmed: boolean,
    battleTargetTeamId: string | null
  ): { error?: string } {
    const room = this.rooms.get(roomId);
    if (!room || room.phase !== 'selecting_card' || !room.selector) {
      return { error: 'No estamos en fase de selección.' };
    }
    if (!room.settings.battleEnabled) {
      return { error: 'El modo batalla está desactivado en ajustes.' };
    }
    if (!actor.isAdmin) {
      if (!actor.playerId || !this.canPlayerControlSelection(room, actor.playerId)) {
        return { error: 'No tienes permiso para configurar la selección.' };
      }
    }

    if (battleModeArmed) {
      if (battleTargetTeamId && battleTargetTeamId === room.selector.teamId) {
        return { error: 'No puedes retar a tu propio equipo.' };
      }
      if (battleTargetTeamId && !room.teams.some((t) => t.id === battleTargetTeamId)) {
        return { error: 'Equipo rival no válido.' };
      }
      room.selector.battleModeArmed = true;
      room.selector.battleTargetTeamId = battleTargetTeamId;
    } else {
      room.selector.battleModeArmed = false;
      room.selector.battleTargetTeamId = null;
    }

    this.emit(room);
    return {};
  }

  public selectCard(
    roomId: string,
    actor: { isAdmin: boolean; playerId?: string },
    categoryId: string,
    cardId: string,
    explicitBattle?: { challengerTeamId: string; defenderTeamId: string } | null
  ): { error?: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { error: 'Sala no encontrada.' };

    const found = this.findCard(room, categoryId, cardId);
    if (!found) return { error: 'Tarjeta no encontrada.' };
    if (found.card.status !== 'hidden') {
      return { error: 'Esta tarjeta ya fue jugada.' };
    }

    if (!actor.isAdmin) {
      if (!actor.playerId || !this.canPlayerControlSelection(room, actor.playerId)) {
        return { error: 'El tablero está bloqueado para ti en este momento.' };
      }
      if (room.selector?.battleModeArmed && !room.selector.battleTargetTeamId) {
        return { error: 'Debes elegir contra qué equipo quieres luchar primero.' };
      }
    }

    this.clearTimers(roomId);

    const selectorSnapshot = room.selector;
    let battle: ActiveCardState['battle'] = null;

    if (explicitBattle) {
      if (explicitBattle.challengerTeamId === explicitBattle.defenderTeamId) {
        return { error: 'Una batalla requiere dos equipos distintos.' };
      }
      battle = explicitBattle;
    } else if (selectorSnapshot?.battleModeArmed && selectorSnapshot.battleTargetTeamId) {
      battle = {
        challengerTeamId: selectorSnapshot.teamId,
        defenderTeamId: selectorSnapshot.battleTargetTeamId,
      };
    }

    found.card.status = 'active';
    room.buzz = null;
    room.selector = null;
    room.showLeaderboardOverlay = false;

    const autoAssign = !battle && room.settings.autoAssignCardToSelector && selectorSnapshot;
    const answeringTeamId = autoAssign ? selectorSnapshot.teamId : null;
    const answeringPlayerId = autoAssign ? selectorSnapshot.playerId : null;
    const answeringPlayerName = autoAssign ? selectorSnapshot.playerName : null;

    // Link selector's buzz history item with the card they picked so team buzz history is super rich!
    let linkedBuzzId: string | null = null;
    if (selectorSnapshot?.playerId && selectorSnapshot.buzzHistoryId) {
      const p = room.players.find((pl) => pl.id === selectorSnapshot.playerId);
      const item = p?.buzzHistory.find((b) => b.id === selectorSnapshot.buzzHistoryId);
      if (item) {
        item.cardId = found.card.id;
        item.cardTitle = found.card.title;
        item.categoryName = found.category.name;
        item.pointsAtBuzz = found.card.points;
        if (autoAssign) {
          item.outcome = 'pending';
          linkedBuzzId = item.id;
        }
      }
    }

    const duration = found.card.timeLimitSeconds ?? room.settings.defaultCardTimerSeconds;

    room.activeCard = {
      categoryId: found.category.id,
      cardId: found.card.id,
      basePoints: found.card.points,
      currentPoints: found.card.points,
      reboundCount: 0,
      lockedOutTeamIds: [],
      answeringTeamId,
      answeringPlayerId,
      answeringPlayerName,
      activeBuzzHistoryId: linkedBuzzId,
      hintRevealed: false,
      answerRevealed: false,
      timerEndsAt: null,
      timerDuration: duration > 0 ? duration : null,
      timerPausedRemaining: duration > 0 ? duration : null,
      battle,
      metricSubmissions: {},
      mcEliminatedIndices: [],
      mcSelectedIndex: null,
      mcLastResult: null,
      mcLastTeamId: null,
      orderingShuffledIds:
        found.card.type === 'ordering' && found.card.orderingConfig
          ? shuffleOrderingIds(found.card.orderingConfig)
          : undefined,
      orderingSubmissions: {},
    };
    room.phase = 'card_active';

    if (battle) {
      const cTeam = this.findTeam(room, battle.challengerTeamId);
      const dTeam = this.findTeam(room, battle.defenderTeamId);
      this.notify(
        room,
        'battle',
        `⚔️ ¡BATALLA POR ${found.card.points} PTS!`,
        `${cTeam?.emoji} ${cTeam?.name} vs ${dTeam?.emoji} ${dTeam?.name}`
      );
      this.pushHistory(
        room,
        'battle',
        `⚔️ Batalla declarada: ${cTeam?.name} vs ${dTeam?.name} en ${found.category.name} (${found.card.points} pts).`
      );
    } else {
      const t = this.findTeam(room, answeringTeamId);
      this.notify(
        room,
        'info',
        `${found.category.icon} ${found.category.name} — ${found.card.points} pts`,
        t ? `Responde ${t.emoji} ${t.name}` : 'Tarjeta abierta'
      );
      this.pushHistory(
        room,
        'card',
        `Tarjeta abierta: ${found.category.name} (${found.card.points} pts) — "${found.card.title}".`,
        answeringTeamId ?? undefined
      );
    }

    this.emit(room);
    return {};
  }

  // ===================== ACTIVE CARD JUDGING & REBOUND =====================

  private updateBuzzOutcome(
    room: RoomState,
    playerId: string | null,
    buzzId: string | null,
    outcome: 'correct' | 'wrong' | 'battle_won' | 'battle_lost' | 'cancelled'
  ): void {
    if (!playerId || !buzzId) return;
    const player = room.players.find((p) => p.id === playerId);
    const entry = player?.buzzHistory.find((b) => b.id === buzzId);
    if (entry) {
      entry.outcome = outcome;
    }
  }

  public setAnsweringTeamManually(roomId: string, teamId: string | null): void {
    const room = this.rooms.get(roomId);
    if (!room || !room.activeCard) return;
    room.activeCard.answeringTeamId = teamId;
    room.activeCard.answeringPlayerId = null;
    room.activeCard.answeringPlayerName = null;
    room.activeCard.activeBuzzHistoryId = null;
    this.emit(room);
  }

  public toggleCardHint(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room || !room.activeCard) return;
    room.activeCard.hintRevealed = !room.activeCard.hintRevealed;
    this.emit(room);
  }

  public toggleCardAnswer(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room || !room.activeCard) return;
    room.activeCard.answerRevealed = !room.activeCard.answerRevealed;
    this.emit(room);
  }

  public submitMetricDrawing(
    roomId: string,
    playerId: string,
    values: number[]
  ): { error?: string } {
    const room = this.rooms.get(roomId);
    if (!room || room.phase !== 'card_active' || !room.activeCard) {
      return { error: 'No hay ninguna tarjeta activa.' };
    }
    const ac = room.activeCard;
    const found = this.findCard(room, ac.categoryId, ac.cardId);
    if (!found || found.card.type !== 'metric' || !found.card.metricConfig) {
      return { error: 'Esta tarjeta no es de tipo métrica.' };
    }

    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { error: 'Jugador no encontrado.' };
    const team = this.findTeam(room, player.teamId);
    if (!team) return { error: 'Equipo no encontrado.' };

    // Verify team eligibility
    if (ac.battle) {
      if (
        team.id !== ac.battle.challengerTeamId &&
        team.id !== ac.battle.defenderTeamId
      ) {
        return { error: 'Solo los equipos en batalla pueden enviar su gráfica.' };
      }
    } else if (ac.answeringTeamId) {
      if (team.id !== ac.answeringTeamId) {
        return { error: 'Solo el equipo que tiene el turno puede enviar su gráfica.' };
      }
    } else if (ac.lockedOutTeamIds.includes(team.id)) {
      return { error: 'Tu equipo ya falló esta tarjeta y no puede volver a intentarlo.' };
    }

    const config = found.card.metricConfig;
    const expectedCount = config.points.length - config.revealCount;
    if (!Array.isArray(values) || values.length !== expectedCount) {
      return { error: 'Debes completar todos los puntos de la gráfica antes de confirmar.' };
    }

    const cleanValues = values.map((v) => Number(v));
    if (cleanValues.some((v) => !Number.isFinite(v))) {
      return { error: 'Los valores dibujados no son válidos.' };
    }

    const scored = computeMetricAccuracy(config, cleanValues);
    if (!ac.metricSubmissions) {
      ac.metricSubmissions = {};
    }

    ac.metricSubmissions[team.id] = {
      teamId: team.id,
      playerId: player.id,
      playerName: player.name,
      submittedAt: Date.now(),
      values: cleanValues,
      accuracy: scored.accuracy,
      passed: scored.passed,
    };

    this.notify(
      room,
      'info',
      `📈 ${team.emoji} ${team.name} ha confirmado su gráfica`,
      `Enviada por ${player.name}`
    );
    this.pushHistory(
      room,
      'card',
      `📈 ${team.emoji} ${team.name} (${player.name}) envió gráfica en "${found.card.title}" — Exactitud: ${scored.accuracy}%.`,
      team.id
    );

    this.emit(room);
    return {};
  }

  public clearMetricSubmission(roomId: string, teamId: string): void {
    const room = this.rooms.get(roomId);
    if (!room || !room.activeCard?.metricSubmissions) return;
    delete room.activeCard.metricSubmissions[teamId];
    this.emit(room);
  }

  public submitMultipleChoiceAnswer(
    roomId: string,
    actor: { isAdmin: boolean; playerId?: string },
    optionIndex: number
  ): { error?: string; correct?: boolean } {
    const room = this.rooms.get(roomId);
    if (!room || room.phase !== 'card_active' || !room.activeCard) {
      return { error: 'No hay ninguna tarjeta activa.' };
    }
    const ac = room.activeCard;
    const found = this.findCard(room, ac.categoryId, ac.cardId);
    if (!found || found.card.type !== 'multiple_choice' || !found.card.multipleChoiceConfig) {
      return { error: 'Esta tarjeta no es de tipo opciones.' };
    }
    if (ac.mcLastResult === 'correct') {
      return { error: 'Esta pregunta ya fue acertada.' };
    }

    const idx = Math.floor(Number(optionIndex));
    if (!Number.isInteger(idx) || idx < 0 || idx > 3) {
      return { error: 'Opción no válida.' };
    }

    const eliminated = ac.mcEliminatedIndices ?? [];
    if (eliminated.includes(idx)) {
      return { error: 'Esa opción ya fue descartada.' };
    }

    let answeringTeam: Team | undefined;
    if (actor.isAdmin) {
      answeringTeam = this.findTeam(room, ac.answeringTeamId);
      if (!answeringTeam) {
        return { error: 'Asigna primero qué equipo está respondiendo.' };
      }
    } else {
      const player = room.players.find((p) => p.id === actor.playerId);
      if (!player) return { error: 'Jugador no encontrado.' };
      if (!ac.answeringTeamId) {
        return { error: 'Espera a que se asigne el turno o se lance el BUZZ.' };
      }
      if (player.teamId !== ac.answeringTeamId) {
        return { error: 'Solo el equipo que tiene el turno puede elegir una opción.' };
      }
      if (ac.lockedOutTeamIds.includes(player.teamId)) {
        return { error: 'Tu equipo ya respondió esta tarjeta y no puede volver a intentarlo.' };
      }
      answeringTeam = this.findTeam(room, player.teamId);
    }

    if (!answeringTeam) return { error: 'Equipo no encontrado.' };

    const letters = ['A', 'B', 'C', 'D'];
    const mc = found.card.multipleChoiceConfig;
    const isCorrect = idx === mc.correctIndex;

    ac.mcSelectedIndex = idx;
    ac.mcLastTeamId = answeringTeam.id;

    if (isCorrect) {
      ac.mcLastResult = 'correct';
      ac.answerRevealed = true;
      this.notify(
        room,
        'success',
        `✅ ¡OPCIÓN CORRECTA (${letters[idx]}) de ${answeringTeam.emoji} ${answeringTeam.name}!`,
        `El administrador ya puede asignar los +${ac.currentPoints} pts.`
      );
      this.pushHistory(
        room,
        'card',
        `✅ ${answeringTeam.emoji} ${answeringTeam.name} acertó la opción ${letters[idx]} en "${found.card.title}".`,
        answeringTeam.id
      );
      this.emit(room);
      return { correct: true };
    }

    // Wrong option: cross it out, lock out this team permanently for this card, clear turn so admin decides rebound!
    if (!ac.mcEliminatedIndices) ac.mcEliminatedIndices = [];
    if (!ac.mcEliminatedIndices.includes(idx)) {
      ac.mcEliminatedIndices.push(idx);
    }
    if (!ac.lockedOutTeamIds.includes(answeringTeam.id)) {
      ac.lockedOutTeamIds.push(answeringTeam.id);
    }
    this.updateBuzzOutcome(room, ac.answeringPlayerId, ac.activeBuzzHistoryId, 'wrong');

    ac.mcLastResult = 'wrong';
    ac.answeringTeamId = null;
    ac.answeringPlayerId = null;
    ac.answeringPlayerName = null;
    ac.activeBuzzHistoryId = null;

    if (ac.timerEndsAt) {
      ac.timerPausedRemaining = Math.max(0, Math.ceil((ac.timerEndsAt - Date.now()) / 1000));
      ac.timerEndsAt = null;
    }

    const remainingOpts = 4 - ac.mcEliminatedIndices.length;
    this.notify(
      room,
      'error',
      `❌ ¡FALLO! ${answeringTeam.emoji} ${answeringTeam.name} eligió ${letters[idx]}`,
      remainingOpts >= 2
        ? `Opción ${letters[idx]} tachada (quedan ${remainingOpts}). El admin puede lanzar rebote.`
        : 'Solo queda 1 opción disponible — sin más rebotes posibles.'
    );
    this.pushHistory(
      room,
      'card',
      `❌ ${answeringTeam.emoji} ${answeringTeam.name} falló eligiendo ${letters[idx]} ("${mc.options[idx]}") en "${found.card.title}".`,
      answeringTeam.id
    );
    this.emit(room);
    return { correct: false };
  }

  public submitOrderingAnswer(
    roomId: string,
    playerId: string,
    orderedIds: string[]
  ): { error?: string } {
    const room = this.rooms.get(roomId);
    if (!room || room.phase !== 'card_active' || !room.activeCard) {
      return { error: 'No hay ninguna tarjeta activa.' };
    }
    const ac = room.activeCard;
    const found = this.findCard(room, ac.categoryId, ac.cardId);
    if (!found || found.card.type !== 'ordering' || !found.card.orderingConfig) {
      return { error: 'Esta tarjeta no es de tipo ordenar.' };
    }

    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { error: 'Jugador no encontrado.' };
    const team = this.findTeam(room, player.teamId);
    if (!team) return { error: 'Equipo no encontrado.' };

    // All teams participate simultaneously in normal mode; in Battle only the 2 duelists
    if (ac.battle) {
      if (team.id !== ac.battle.challengerTeamId && team.id !== ac.battle.defenderTeamId) {
        return { error: 'Solo los equipos en batalla pueden enviar su orden.' };
      }
    }

    const config = found.card.orderingConfig;
    const validIds = new Set(config.items.map((it) => it.id));
    if (
      !Array.isArray(orderedIds) ||
      orderedIds.length !== config.items.length ||
      new Set(orderedIds).size !== config.items.length ||
      orderedIds.some((id) => !validIds.has(id))
    ) {
      return { error: 'El orden enviado no contiene todos los elementos correctamente.' };
    }

    const scored = computeOrderingScore(config, orderedIds);
    if (!ac.orderingSubmissions) ac.orderingSubmissions = {};

    ac.orderingSubmissions[team.id] = {
      teamId: team.id,
      playerId: player.id,
      playerName: player.name,
      submittedAt: Date.now(),
      orderedIds: [...orderedIds],
      exactMatches: scored.exactMatches,
      accuracy: scored.accuracy,
      isPerfect: scored.isPerfect,
    };

    this.notify(
      room,
      'info',
      `↕️ ${team.emoji} ${team.name} ha enviado su orden`,
      `Confirmado por ${player.name}`
    );
    this.pushHistory(
      room,
      'card',
      `↕️ ${team.emoji} ${team.name} (${player.name}) envió su orden en "${found.card.title}" — ${scored.exactMatches}/${config.items.length} exactos (${scored.accuracy}%).`,
      team.id
    );
    this.emit(room);
    return {};
  }

  public clearOrderingSubmission(roomId: string, teamId: string): void {
    const room = this.rooms.get(roomId);
    if (!room || !room.activeCard?.orderingSubmissions) return;
    delete room.activeCard.orderingSubmissions[teamId];
    this.emit(room);
  }

  public controlCardTimer(roomId: string, action: 'start' | 'pause' | 'reset', customSeconds?: number): void {
    const room = this.rooms.get(roomId);
    if (!room || !room.activeCard) return;
    const ac = room.activeCard;

    if (action === 'reset') {
      const base = customSeconds ?? ac.timerDuration ?? room.settings.defaultCardTimerSeconds;
      ac.timerDuration = base;
      ac.timerEndsAt = null;
      ac.timerPausedRemaining = base;
    } else if (action === 'start') {
      const remaining = customSeconds ?? ac.timerPausedRemaining ?? ac.timerDuration ?? 30;
      ac.timerEndsAt = Date.now() + remaining * 1000;
      ac.timerPausedRemaining = null;
    } else if (action === 'pause') {
      if (ac.timerEndsAt) {
        const rem = Math.max(0, Math.ceil((ac.timerEndsAt - Date.now()) / 1000));
        ac.timerPausedRemaining = rem;
        ac.timerEndsAt = null;
      }
    }
    this.emit(room);
  }

  public judgeCardCorrect(roomId: string, overrideTeamId?: string): { error?: string } {
    const room = this.rooms.get(roomId);
    if (!room || !room.activeCard) return { error: 'No hay tarjeta activa.' };
    const ac = room.activeCard;

    const winnerTeamId = overrideTeamId ?? ac.answeringTeamId;
    if (!winnerTeamId) return { error: 'Selecciona qué equipo ha acertado.' };

    // If this card is a Battle, delegate to resolveBattle so the rival loses the points!
    if (ac.battle) {
      if (
        winnerTeamId === ac.battle.challengerTeamId ||
        winnerTeamId === ac.battle.defenderTeamId
      ) {
        return this.resolveBattle(roomId, winnerTeamId);
      }
    }

    const team = this.findTeam(room, winnerTeamId);
    if (!team) return { error: 'Equipo no encontrado.' };

    const found = this.findCard(room, ac.categoryId, ac.cardId);
    const pts = ac.currentPoints;
    const applied = this.applyScoreDelta(room, team, pts);
    team.cardsWon += 1;

    this.updateBuzzOutcome(room, ac.answeringPlayerId, ac.activeBuzzHistoryId, 'correct');

    if (found) {
      found.card.status = 'completed';
      found.card.wonByTeamId = team.id;
      found.card.awardedPoints = pts;
      found.card.wasBattle = false;
    }

    this.clearTimers(roomId);
    room.activeCard = null;
    room.selector = null;
    room.buzz = null;
    room.phase = 'board_idle';

    this.notify(
      room,
      'success',
      `✅ ¡ACIERTO de ${team.emoji} ${team.name}!`,
      `+${applied} puntos${ac.reboundCount > 0 ? ` (tras ${ac.reboundCount} rebote${ac.reboundCount > 1 ? 's' : ''})` : ''}`
    );
    this.pushHistory(
      room,
      'score',
      `✅ ${team.emoji} ${team.name} acertó "${found?.card.title ?? ''}" (+${applied} pts).`,
      team.id,
      applied
    );

    this.emit(room);
    return {};
  }

  public judgeCardWrongAndRebound(roomId: string, autoLaunchCountdown = true): { error?: string; noTeamsLeft?: boolean } {
    const room = this.rooms.get(roomId);
    if (!room || !room.activeCard) return { error: 'No hay tarjeta activa.' };
    const ac = room.activeCard;

    const foundCard = this.findCard(room, ac.categoryId, ac.cardId);
    if (foundCard?.card.type === 'multiple_choice') {
      const remainingOpts = 4 - (ac.mcEliminatedIndices?.length ?? 0);
      if (remainingOpts < 2) {
        return { error: 'Solo queda 1 opción disponible; no se puede hacer más rebote (mínimo 2 opciones).' };
      }
    }

    const failedTeam = this.findTeam(room, ac.answeringTeamId);
    if (ac.answeringTeamId && !ac.lockedOutTeamIds.includes(ac.answeringTeamId)) {
      ac.lockedOutTeamIds.push(ac.answeringTeamId);
    }

    this.updateBuzzOutcome(room, ac.answeringPlayerId, ac.activeBuzzHistoryId, 'wrong');

    // Halve points on rebound (configurable divisor & rounding)
    const rawHalved = ac.currentPoints / (room.settings.reboundDivisor || 2);
    const nextPoints = Math.max(
      1,
      room.settings.reboundRounding === 'floor'
        ? Math.floor(rawHalved)
        : Math.round(rawHalved)
    );

    const prevPoints = ac.currentPoints;
    ac.currentPoints = nextPoints;
    ac.reboundCount += 1;
    ac.answeringTeamId = null;
    ac.answeringPlayerId = null;
    ac.answeringPlayerName = null;
    ac.activeBuzzHistoryId = null;
    ac.mcLastResult = null;
    ac.mcSelectedIndex = null;
    ac.mcLastTeamId = null;
    // Pause timer during rebound buzz
    if (ac.timerEndsAt) {
      ac.timerPausedRemaining = Math.max(0, Math.ceil((ac.timerEndsAt - Date.now()) / 1000));
      ac.timerEndsAt = null;
    }

    const eligibleTeams = ac.battle
      ? [ac.battle.challengerTeamId, ac.battle.defenderTeamId].filter(
          (id) => !ac.lockedOutTeamIds.includes(id)
        )
      : room.teams.map((t) => t.id).filter((id) => !ac.lockedOutTeamIds.includes(id));

    this.pushHistory(
      room,
      'card',
      `❌ Fallo${failedTeam ? ` de ${failedTeam.emoji} ${failedTeam.name}` : ''}. 🔄 Rebote #${ac.reboundCount}: puntos reducidos de ${prevPoints} a ${nextPoints} pts.`,
      failedTeam?.id
    );

    if (eligibleTeams.length === 0) {
      this.notify(
        room,
        'error',
        '❌ Fallo — Sin equipos para rebote',
        'Todos los equipos ya lo intentaron. Puedes cerrar o revelar la respuesta.'
      );
      this.emit(room);
      return { noTeamsLeft: true };
    }

    if (autoLaunchCountdown) {
      return this.startBuzzCountdown(roomId, 'rebound', eligibleTeams);
    }

    this.notify(
      room,
      'rebound',
      `🔄 Rebote activado (${nextPoints} pts)`,
      `Puntos reducidos a la mitad (${prevPoints} → ${nextPoints}).`
    );
    this.emit(room);
    return {};
  }

  public resolveBattle(roomId: string, winnerTeamId: string | null): { error?: string } {
    const room = this.rooms.get(roomId);
    if (!room || !room.activeCard || !room.activeCard.battle) {
      return { error: 'No hay ninguna batalla activa.' };
    }
    const ac = room.activeCard;
    const { challengerTeamId, defenderTeamId } = ac.battle!;
    const found = this.findCard(room, ac.categoryId, ac.cardId);

    if (winnerTeamId === null) {
      // Draw / cancel battle without score transfer
      if (found) {
        found.card.status = 'failed';
        found.card.wonByTeamId = null;
        found.card.wasBattle = true;
      }
      this.clearTimers(roomId);
      room.activeCard = null;
      room.selector = null;
      room.buzz = null;
      room.phase = 'board_idle';
      this.notify(room, 'info', '🤝 Batalla en empate', 'Nadie gana ni pierde puntos.');
      this.pushHistory(room, 'battle', '🤝 Batalla cerrada en empate sin intercambio de puntos.');
      this.emit(room);
      return {};
    }

    if (winnerTeamId !== challengerTeamId && winnerTeamId !== defenderTeamId) {
      return { error: 'El ganador debe ser uno de los dos equipos de la batalla.' };
    }

    const loserTeamId = winnerTeamId === challengerTeamId ? defenderTeamId : challengerTeamId;
    const winner = this.findTeam(room, winnerTeamId);
    const loser = this.findTeam(room, loserTeamId);
    if (!winner || !loser) return { error: 'Equipos de batalla no encontrados.' };

    const pts = ac.currentPoints;
    const gained = this.applyScoreDelta(room, winner, pts);
    const lost = this.applyScoreDelta(room, loser, -pts);

    winner.cardsWon += 1;
    winner.battlesWon += 1;
    loser.battlesLost += 1;

    if (ac.answeringTeamId === winner.id) {
      this.updateBuzzOutcome(room, ac.answeringPlayerId, ac.activeBuzzHistoryId, 'battle_won');
    } else if (ac.answeringTeamId === loser.id) {
      this.updateBuzzOutcome(room, ac.answeringPlayerId, ac.activeBuzzHistoryId, 'battle_lost');
    }

    if (found) {
      found.card.status = 'completed';
      found.card.wonByTeamId = winner.id;
      found.card.wasBattle = true;
      found.card.awardedPoints = pts;
    }

    this.clearTimers(roomId);
    room.activeCard = null;
    room.selector = null;
    room.buzz = null;
    room.phase = 'board_idle';

    this.notify(
      room,
      'battle',
      `⚔️ ¡${winner.emoji} ${winner.name} GANA LA BATALLA!`,
      `+${gained} pts para ${winner.name} | ${lost} pts a ${loser.name}`
    );
    this.pushHistory(
      room,
      'battle',
      `⚔️ Batalla ganada por ${winner.emoji} ${winner.name} (+${gained} pts) frente a ${loser.emoji} ${loser.name} (${lost} pts).`,
      winner.id,
      gained
    );

    this.emit(room);
    return {};
  }

  public closeActiveCard(roomId: string, restoreToHidden = false): void {
    const room = this.rooms.get(roomId);
    if (!room || !room.activeCard) return;
    const ac = room.activeCard;
    const found = this.findCard(room, ac.categoryId, ac.cardId);

    if (found) {
      if (restoreToHidden) {
        found.card.status = 'hidden';
        found.card.wonByTeamId = null;
        found.card.wasBattle = false;
        found.card.awardedPoints = undefined;
      } else {
        found.card.status = 'failed';
        found.card.wonByTeamId = null;
      }
    }

    this.updateBuzzOutcome(room, ac.answeringPlayerId, ac.activeBuzzHistoryId, 'cancelled');

    this.clearTimers(roomId);
    room.activeCard = null;
    room.selector = null;
    room.buzz = null;
    room.phase = 'board_idle';

    this.notify(
      room,
      'info',
      restoreToHidden ? 'Tarjeta devuelta al tablero' : 'Tarjeta cerrada sin ganador',
      'Tablero bloqueado hasta la próxima cuenta atrás.'
    );
    this.pushHistory(
      room,
      'card',
      restoreToHidden
        ? `Admin devolvió "${found?.card.title ?? ''}" a estado oculto.`
        : `Tarjeta "${found?.card.title ?? ''}" cerrada sin puntos.`
    );
    this.emit(room);
  }

  // ===================== ADMIN MANAGEMENT =====================

  public adjustTeamScore(roomId: string, teamId: string, delta: number, reason?: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const team = this.findTeam(room, teamId);
    if (!team || !Number.isFinite(delta) || delta === 0) return;

    const applied = this.applyScoreDelta(room, team, Math.round(delta));
    const sign = applied > 0 ? '+' : '';
    this.pushHistory(
      room,
      'score',
      `Ajuste manual a ${team.emoji} ${team.name}: ${sign}${applied} pts${reason ? ` (${reason})` : ''}.`,
      team.id,
      applied
    );
    this.notify(
      room,
      applied > 0 ? 'success' : 'info',
      `${team.emoji} ${team.name}: ${sign}${applied} pts`,
      reason || 'Ajuste del administrador'
    );
    this.emit(room);
  }

  public toggleLeaderboardOverlay(roomId: string, show?: boolean): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    room.showLeaderboardOverlay = show ?? !room.showLeaderboardOverlay;
    this.emit(room);
  }

  public addTeam(roomId: string, data: { name: string; color: string; emoji: string }): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const team: Team = {
      id: uid('team-'),
      name: data.name.trim().slice(0, 30) || `Equipo ${room.teams.length + 1}`,
      color: data.color || '#6366f1',
      emoji: data.emoji || '⭐',
      score: 0,
      cardsWon: 0,
      battlesWon: 0,
      battlesLost: 0,
    };
    room.teams.push(team);
    this.pushHistory(room, 'system', `Equipo creado: ${team.emoji} ${team.name}.`, team.id);
    this.emit(room);
  }

  public updateTeam(roomId: string, teamId: string, patch: Partial<Pick<Team, 'name' | 'color' | 'emoji' | 'score'>>): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const team = this.findTeam(room, teamId);
    if (!team) return;
    if (patch.name !== undefined) team.name = patch.name.trim().slice(0, 30) || team.name;
    if (patch.color !== undefined) team.color = patch.color;
    if (patch.emoji !== undefined) team.emoji = patch.emoji;
    if (patch.score !== undefined && Number.isFinite(patch.score)) {
      team.score = Math.round(patch.score);
    }
    this.emit(room);
  }

  public deleteTeam(roomId: string, teamId: string): { error?: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { error: 'Sala no encontrada.' };
    if (room.teams.length <= 2) return { error: 'Debe haber al menos 2 equipos.' };
    room.teams = room.teams.filter((t) => t.id !== teamId);
    const fallbackTeam = room.teams[0];
    for (const p of room.players) {
      if (p.teamId === teamId && fallbackTeam) {
        p.teamId = fallbackTeam.id;
      }
    }
    this.emit(room);
    return {};
  }

  public movePlayerToTeam(roomId: string, playerId: string, newTeamId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const player = room.players.find((p) => p.id === playerId);
    const team = this.findTeam(room, newTeamId);
    if (!player || !team) return;
    player.teamId = team.id;
    this.pushHistory(room, 'system', `Admin movió a ${player.name} al equipo ${team.emoji} ${team.name}.`, team.id);
    this.emit(room);
  }

  public kickPlayer(roomId: string, playerId: string): string | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const idx = room.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return null;
    const [removed] = room.players.splice(idx, 1);
    this.pushHistory(room, 'system', `Admin expulsó a ${removed.name}.`);
    this.emit(room);
    return removed.socketId;
  }

  // ===================== BOARD & SETTINGS EDITOR =====================

  public updateRoomName(roomId: string, name: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    room.name = name.trim().slice(0, 60) || room.name;
    this.emit(room);
  }

  public updateSettings(roomId: string, patch: Partial<GameSettings>): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    room.settings = {
      ...room.settings,
      ...patch,
    };
    this.emit(room);
  }

  public addCategory(roomId: string, data: { name: string; icon: string; color: string; rowPoints?: number[] }): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const catId = uid('cat-');
    const points = data.rowPoints && data.rowPoints.length > 0 ? data.rowPoints : [100, 200, 300, 400, 500];
    const category: Category = {
      id: catId,
      name: data.name.trim().slice(0, 32) || 'Nueva Categoría',
      icon: data.icon || '🎲',
      color: data.color || '#6366f1',
      cards: points.map((pts) => ({
        id: uid('card-'),
        categoryId: catId,
        points: pts,
        title: `Reto de ${pts} pts`,
        prompt: `Describe aquí la prueba o pregunta de ${pts} puntos.`,
        hint: '',
        answer: 'Respuesta esperada para el administrador.',
        type: 'question',
        timeLimitSeconds: room.settings.defaultCardTimerSeconds,
        status: 'hidden',
      })),
    };
    room.categories.push(category);
    this.emit(room);
  }

  public updateCategory(roomId: string, categoryId: string, patch: Partial<Pick<Category, 'name' | 'icon' | 'color'>>): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const cat = room.categories.find((c) => c.id === categoryId);
    if (!cat) return;
    if (patch.name !== undefined) cat.name = patch.name.trim().slice(0, 32) || cat.name;
    if (patch.icon !== undefined) cat.icon = patch.icon;
    if (patch.color !== undefined) cat.color = patch.color;
    this.emit(room);
  }

  public deleteCategory(roomId: string, categoryId: string): void {
    const room = this.rooms.get(roomId);
    if (!room || room.categories.length <= 1) return;
    room.categories = room.categories.filter((c) => c.id !== categoryId);
    this.emit(room);
  }

  public reorderCategories(roomId: string, orderedCategoryIds: string[]): void {
    const room = this.rooms.get(roomId);
    if (!room || !Array.isArray(orderedCategoryIds) || orderedCategoryIds.length === 0) return;
    const byId = new Map(room.categories.map((c) => [c.id, c]));
    const next: Category[] = [];
    for (const id of orderedCategoryIds) {
      const cat = byId.get(id);
      if (cat && !next.includes(cat)) {
        next.push(cat);
      }
    }
    // Append any categories not listed so nothing is ever lost
    for (const cat of room.categories) {
      if (!next.includes(cat)) next.push(cat);
    }
    room.categories = next;
    this.emit(room);
  }

  public addCard(roomId: string, categoryId: string, cardData: Partial<Card>): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const cat = room.categories.find((c) => c.id === categoryId);
    if (!cat) return;
    const maxPts = cat.cards.reduce((m, c) => Math.max(m, c.points), 0);
    const pts = cardData.points ?? maxPts + 100;
    const card: Card = {
      id: uid('card-'),
      categoryId,
      points: pts,
      title: cardData.title?.trim() || `Reto de ${pts} pts`,
      prompt: cardData.prompt?.trim() || 'Escribe aquí la pregunta o miniprueba...',
      hint: cardData.hint?.trim() || '',
      answer: cardData.answer?.trim() || '',
      type: cardData.type || 'question',
      timeLimitSeconds: cardData.timeLimitSeconds ?? room.settings.defaultCardTimerSeconds,
      imageUrl: cardData.imageUrl?.trim() || undefined,
      metricConfig: normalizeMetricConfig(cardData.metricConfig),
      multipleChoiceConfig: normalizeMultipleChoiceConfig(cardData.multipleChoiceConfig),
      orderingConfig: normalizeOrderingConfig(cardData.orderingConfig),
      status: 'hidden',
    };
    cat.cards.push(card);
    cat.cards.sort((a, b) => a.points - b.points);
    this.emit(room);
  }

  public updateCard(roomId: string, categoryId: string, cardId: string, patch: Partial<Card>): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const found = this.findCard(room, categoryId, cardId);
    if (!found) return;
    Object.assign(found.card, {
      ...patch,
      id: found.card.id,
      categoryId: found.card.categoryId,
    });
    if ('imageUrl' in patch && !String(patch.imageUrl || '').trim()) {
      delete found.card.imageUrl;
    }
    if ('metricConfig' in patch) {
      const normalized = normalizeMetricConfig(patch.metricConfig);
      if (normalized) {
        found.card.metricConfig = normalized;
      } else {
        delete found.card.metricConfig;
      }
    }
    if ('multipleChoiceConfig' in patch) {
      const normalized = normalizeMultipleChoiceConfig(patch.multipleChoiceConfig);
      if (normalized) {
        found.card.multipleChoiceConfig = normalized;
      } else {
        delete found.card.multipleChoiceConfig;
      }
    }
    if ('orderingConfig' in patch) {
      const normalized = normalizeOrderingConfig(patch.orderingConfig);
      if (normalized) {
        found.card.orderingConfig = normalized;
      } else {
        delete found.card.orderingConfig;
      }
    }
    if (patch.points !== undefined) {
      found.category.cards.sort((a, b) => a.points - b.points);
    }
    this.emit(room);
  }

  public deleteCard(roomId: string, categoryId: string, cardId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const cat = room.categories.find((c) => c.id === categoryId);
    if (!cat) return;
    cat.cards = cat.cards.filter((c) => c.id !== cardId);
    this.emit(room);
  }

  public resetCardToHidden(roomId: string, categoryId: string, cardId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const found = this.findCard(room, categoryId, cardId);
    if (!found) return;
    found.card.status = 'hidden';
    found.card.wonByTeamId = null;
    found.card.wasBattle = false;
    found.card.awardedPoints = undefined;
    this.emit(room);
  }

  public importCategories(roomId: string, categories: Category[]): { error?: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { error: 'Sala no encontrada.' };
    if (!Array.isArray(categories) || categories.length === 0) {
      return { error: 'El JSON debe contener un array de categorías válido.' };
    }
    const sanitized: Category[] = materializeDataImagesInCategories(
      categories.map((cat, idx) => {
        const catId = cat.id || uid(`cat-${idx}-`);
        return {
          id: catId,
          name: String(cat.name || `Categoría ${idx + 1}`).slice(0, 32),
          icon: String(cat.icon || '🎲'),
          color: String(cat.color || '#6366f1'),
          cards: Array.isArray(cat.cards)
            ? cat.cards.map((c, cIdx) => ({
                id: c.id || uid(`card-${cIdx}-`),
                categoryId: catId,
                points: Number(c.points) || (cIdx + 1) * 100,
                title: String(c.title || `Reto ${(cIdx + 1) * 100}`),
                prompt: String(c.prompt || ''),
                hint: c.hint ? String(c.hint) : '',
                answer: String(c.answer || ''),
                type: c.type || 'question',
                timeLimitSeconds: c.timeLimitSeconds ? Number(c.timeLimitSeconds) : 45,
                imageUrl: c.imageUrl ? String(c.imageUrl) : undefined,
                metricConfig: normalizeMetricConfig(c.metricConfig),
                multipleChoiceConfig: normalizeMultipleChoiceConfig(c.multipleChoiceConfig),
                orderingConfig: normalizeOrderingConfig(c.orderingConfig),
                status: 'hidden',
              }))
            : [],
        };
      })
    );
    this.clearTimers(roomId);
    room.categories = sanitized;
    room.activeCard = null;
    room.buzz = null;
    room.selector = null;
    if (room.phase !== 'lobby') {
      room.phase = 'board_idle';
    }
    this.pushHistory(room, 'system', `Tablero importado (${sanitized.length} categorías).`);
    this.emit(room);
    return {};
  }

  public duplicateRoom(sourceRoomId: string, customName?: string): { room?: RoomState; error?: string } {
    const src = this.rooms.get(sourceRoomId);
    if (!src) return { error: 'Partida no encontrada.' };

    const clone = this.createRoom(customName?.trim() || `${src.name} (Copia)`);
    clone.settings = { ...src.settings };
    clone.teams = src.teams.map((t) => ({
      ...t,
      id: uid('team-'),
      score: 0,
      cardsWon: 0,
      battlesWon: 0,
      battlesLost: 0,
    }));
    clone.categories = src.categories.map((cat) => {
      const newCatId = uid('cat-');
      return {
        ...cat,
        id: newCatId,
        cards: cat.cards.map((c) => ({
          ...c,
          id: uid('card-'),
          categoryId: newCatId,
          metricConfig: c.metricConfig
            ? {
                ...c.metricConfig,
                points: c.metricConfig.points.map((pt) => ({ ...pt })),
              }
            : undefined,
          multipleChoiceConfig: c.multipleChoiceConfig
            ? {
                ...c.multipleChoiceConfig,
                options: [...c.multipleChoiceConfig.options] as [string, string, string, string],
              }
            : undefined,
          orderingConfig: c.orderingConfig
            ? {
                ...c.orderingConfig,
                items: c.orderingConfig.items.map((it) => ({ ...it })),
              }
            : undefined,
          status: 'hidden',
          wonByTeamId: null,
          wasBattle: false,
          awardedPoints: undefined,
        })),
      };
    });
    this.pushHistory(clone, 'system', `Partida duplicada desde "${src.name}".`);
    this.emit(clone);
    return { room: clone };
  }

  public deleteRoom(roomId: string): boolean {
    const room = this.rooms.get(roomId);
    if (!room) return false;
    this.clearTimers(roomId);
    this.rooms.delete(roomId);
    // Notify persistence layer via dummy emit on another room or caller handles save
    return true;
  }

  public importFullRoom(payload: {
    name?: string;
    teams?: Team[];
    categories?: Category[];
    settings?: Partial<GameSettings>;
  }): { room?: RoomState; error?: string } {
    if (!payload || !Array.isArray(payload.categories) || payload.categories.length === 0) {
      return { error: 'El archivo de respaldo no contiene categorías válidas.' };
    }
    const created = this.createRoom(payload.name?.trim() || 'Partida Importada');
    if (payload.settings && typeof payload.settings === 'object') {
      created.settings = { ...created.settings, ...payload.settings };
    }
    if (Array.isArray(payload.teams) && payload.teams.length >= 2) {
      created.teams = payload.teams.map((t, i) => ({
        id: uid('team-'),
        name: String(t.name || `Equipo ${i + 1}`).slice(0, 30),
        color: String(t.color || '#6366f1'),
        emoji: String(t.emoji || '⭐'),
        score: 0,
        cardsWon: 0,
        battlesWon: 0,
        battlesLost: 0,
      }));
    }
    const res = this.importCategories(created.id, payload.categories);
    if (res.error) {
      this.rooms.delete(created.id);
      return { error: res.error };
    }
    this.pushHistory(created, 'system', `Partida "${created.name}" importada desde archivo.`);
    this.emit(created);
    return { room: created };
  }
}
