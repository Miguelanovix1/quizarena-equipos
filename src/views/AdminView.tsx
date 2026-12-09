import React from 'react';
import {
  Zap,
  LayoutGrid,
  Users,
  Edit3,
  Settings,
  Trophy,
  QrCode,
  Play,
  Flag,
  RotateCcw,
  Swords,
  Volume2,
  VolumeX,
  LogOut,
  Plus,
  Trash2,
  UserMinus,
  History,
  Shield,
  Hand,
  FolderOpen,
} from 'lucide-react';
import { Card, Category, GameSettings, RoomState } from '../types';
import { GameBoard } from '../components/GameBoard';
import { CardModal } from '../components/CardModal';
import { BuzzOverlay } from '../components/BuzzOverlay';
import { LeaderboardModal } from '../components/LeaderboardModal';
import { QRShareModal } from '../components/QRShareModal';
import { BoardEditorPanel } from '../components/BoardEditorPanel';
import { sound } from '../utils/sound';

export interface AdminActions {
  startGame: () => void;
  finishGame: () => void;
  resetGame: () => void;
  startBuzz: (purpose?: 'select_card' | 'answer_card' | 'rebound' | 'battle', allowedTeamIds?: string[]) => void;
  cancelBuzz: () => void;
  skipBuzzReveal: () => void;
  assignSelector: (teamId: string) => void;
  openCard: (categoryId: string, cardId: string, battle?: { challengerTeamId: string; defenderTeamId: string } | null) => void;
  setAnsweringTeam: (teamId: string | null) => void;
  toggleHint: () => void;
  toggleAnswer: () => void;
  clearMetricSubmission: (teamId: string) => void;
  submitMultipleChoice: (optionIndex: number) => void;
  clearOrderingSubmission: (teamId: string) => void;
  shuffleTeams: () => void;
  timerControl: (action: 'start' | 'pause' | 'reset', seconds?: number) => void;
  judgeCorrect: (teamId?: string) => void;
  judgeWrongRebound: (autoLaunchCountdown: boolean) => void;
  resolveBattle: (winnerTeamId: string | null) => void;
  closeCard: (restoreToHidden: boolean) => void;
  toggleLeaderboard: (show?: boolean) => void;
  adjustScore: (teamId: string, delta: number, reason?: string) => void;
  addTeam: (data: { name: string; color: string; emoji: string }) => void;
  updateTeam: (teamId: string, patch: { name?: string; color?: string; emoji?: string; score?: number }) => void;
  deleteTeam: (teamId: string) => void;
  movePlayer: (playerId: string, newTeamId: string) => void;
  kickPlayer: (playerId: string) => void;
  updateRoomName: (name: string) => void;
  updateSettings: (patch: Partial<GameSettings>) => void;
  addCategory: (data: { name: string; icon: string; color: string; rowPoints?: number[] }) => void;
  updateCategory: (categoryId: string, patch: { name?: string; icon?: string; color?: string }) => void;
  deleteCategory: (categoryId: string) => void;
  reorderCategories: (orderedCategoryIds: string[]) => void;
  addCard: (categoryId: string, card: Partial<Card>) => void;
  updateCard: (categoryId: string, cardId: string, patch: Partial<Card>) => void;
  deleteCard: (categoryId: string, cardId: string) => void;
  resetCard: (categoryId: string, cardId: string) => void;
  importCategories: (categories: Category[]) => Promise<string | null>;
}

interface AdminViewProps {
  room: RoomState;
  serverOffsetMs: number;
  adminToken?: string | null;
  actions: AdminActions;
  onOpenDashboard?: () => void;
  onLeave: () => void;
}

const TEAM_COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#a855f7', '#ec4899', '#06b6d4', '#f97316'];
const TEAM_EMOJIS = ['🔥', '🌊', '🌿', '⚡', '🦁', '🐉', '🚀', '💎', '🦊', '👑'];

export const AdminView: React.FC<AdminViewProps> = ({
  room,
  serverOffsetMs,
  adminToken,
  actions,
  onOpenDashboard,
  onLeave,
}) => {
  const [tab, setTab] = React.useState<'live' | 'teams' | 'editor' | 'settings'>('live');
  const [qrOpen, setQrOpen] = React.useState(false);
  const [muted, setMuted] = React.useState(sound.isMuted());

  // Manual battle launcher state on Live tab
  const [manualBattleOpen, setManualBattleOpen] = React.useState(false);
  const [battleTeamA, setBattleTeamA] = React.useState(room.teams[0]?.id ?? '');
  const [battleTeamB, setBattleTeamB] = React.useState(room.teams[1]?.id ?? '');

  // Team creation & custom score inputs
  const [newTeamName, setNewTeamName] = React.useState('');
  const [newTeamColor, setNewTeamColor] = React.useState('#a855f7');
  const [newTeamEmoji, setNewTeamEmoji] = React.useState('🚀');
  const [customDeltaByTeam, setCustomDeltaByTeam] = React.useState<Record<string, string>>({});
  const [customReasonByTeam, setCustomReasonByTeam] = React.useState<Record<string, string>>({});
  const lastNotifIdRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    const n = room.lastNotification;
    if (!n || n.id === lastNotifIdRef.current) return;
    lastNotifIdRef.current = n.id;
    if (n.kind === 'success') sound.correct();
    else if (n.kind === 'error' || n.kind === 'rebound') sound.wrong();
    else if (n.kind === 'battle') sound.battle();
  }, [room.lastNotification]);

  React.useEffect(() => {
    if (!room.teams.some((t) => t.id === battleTeamA) && room.teams[0]) {
      setBattleTeamA(room.teams[0].id);
    }
    if (!room.teams.some((t) => t.id === battleTeamB) && room.teams[1]) {
      setBattleTeamB(room.teams[1].id);
    }
  }, [room.teams, battleTeamA, battleTeamB]);

  const toggleMute = () => {
    const next = !muted;
    sound.setMuted(next);
    setMuted(next);
  };

  const handleBoardCardClick = (categoryId: string, card: Card) => {
    if (manualBattleOpen && battleTeamA && battleTeamB && battleTeamA !== battleTeamB) {
      actions.openCard(categoryId, card.id, {
        challengerTeamId: battleTeamA,
        defenderTeamId: battleTeamB,
      });
      setManualBattleOpen(false);
      return;
    }
    actions.openCard(categoryId, card.id, null);
  };

  const handleCreateTeam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeamName.trim()) return;
    actions.addTeam({ name: newTeamName.trim(), color: newTeamColor, emoji: newTeamEmoji });
    setNewTeamName('');
  };

  const totalCards = room.categories.reduce((acc, c) => acc + c.cards.length, 0);
  const remainingCards = room.categories.reduce(
    (acc, c) => acc + c.cards.filter((cd) => cd.status === 'hidden').length,
    0
  );
  const onlinePlayers = room.players.filter((p) => p.connected).length;

  return (
    <div className="min-h-dvh flex flex-col pb-20 md:pb-8">
      {/* Top Admin Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/95 backdrop-blur-lg px-3.5 py-2.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-300">
              <Shield className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-black text-sm sm:text-base text-white truncate max-w-[170px] sm:max-w-xs">
                  {room.name}
                </span>
                <span className="hidden sm:inline-flex items-center rounded-full bg-amber-500/15 border border-amber-400/40 px-2 py-0.5 text-[10px] font-black uppercase text-amber-300">
                  ADMIN ({room.adminCount})
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span>
                  Sala: <strong className="font-mono text-indigo-300">{room.playerCode}</strong>
                </span>
                <span>•</span>
                <span>{onlinePlayers}/{room.players.length} jug.</span>
                <span>•</span>
                <span>{remainingCards}/{totalCards} tarjetas</span>
              </div>
            </div>
          </div>

          {/* Right Quick Actions */}
          <div className="flex items-center gap-1.5">
            {onOpenDashboard && (
              <button
                type="button"
                onClick={onOpenDashboard}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3 py-2 text-xs font-extrabold text-slate-200 transition cursor-pointer"
                title="Volver a Mis Partidas Guardadas"
              >
                <FolderOpen className="h-4 w-4 text-amber-300" />
                <span className="hidden lg:inline">Mis Partidas</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/50 bg-indigo-600/25 hover:bg-indigo-600/40 px-3 py-2 text-xs font-extrabold text-indigo-100 transition cursor-pointer"
            >
              <QrCode className="h-4 w-4" />
              <span className="hidden sm:inline">Códigos / QR</span>
            </button>

            <button
              type="button"
              onClick={() => actions.toggleLeaderboard()}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition cursor-pointer ${
                room.showLeaderboardOverlay
                  ? 'border-amber-400 bg-amber-500 text-slate-950'
                  : 'border-slate-700 bg-slate-900 hover:bg-slate-800 text-amber-300'
              }`}
              title="Mostrar/ocultar clasificación en todos los dispositivos"
            >
              <Trophy className="h-4 w-4" />
              <span className="hidden sm:inline">
                {room.showLeaderboardOverlay ? 'Ocultar Ranking' : 'Proyectar Ranking'}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleMute}
              className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:text-white cursor-pointer"
              title={muted ? 'Activar sonido' : 'Silenciar'}
            >
              {muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onLeave}
              className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-400 hover:text-rose-300 cursor-pointer"
              title="Salir"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Desktop Sub-Nav Tabs */}
        <div className="hidden md:flex max-w-7xl mx-auto mt-2.5 gap-1.5">
          {[
            { id: 'live', label: 'Control en Directo', icon: LayoutGrid },
            { id: 'teams', label: `Equipos y Puntos (${room.teams.length})`, icon: Users },
            { id: 'editor', label: 'Editor de Tablero', icon: Edit3 },
            { id: 'settings', label: 'Reglas y Ajustes', icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 py-4 space-y-5">
        {/* Live Notification Banner for Admin */}
        {room.lastNotification && (
          <div
            className={`rounded-2xl border px-4 py-2.5 text-xs sm:text-sm font-bold flex items-center justify-between gap-2 ${
              room.lastNotification.kind === 'battle'
                ? 'border-orange-500/60 bg-orange-500/15 text-orange-200'
                : room.lastNotification.kind === 'success'
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                  : room.lastNotification.kind === 'rebound'
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                    : room.lastNotification.kind === 'error'
                      ? 'border-rose-500/50 bg-rose-500/15 text-rose-200'
                      : 'border-slate-700 bg-slate-900/80 text-slate-200'
            }`}
          >
            <div>
              <div className="font-extrabold">{room.lastNotification.title}</div>
              {room.lastNotification.subtitle && (
                <div className="text-xs opacity-85 font-medium">{room.lastNotification.subtitle}</div>
              )}
            </div>
          </div>
        )}
        {/* ================= TAB 1: LIVE CONTROL ================= */}
        {tab === 'live' && (
          <div className="space-y-4">
            {/* Compact Live Team Scoreboard with Quick Manual +/- */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {room.teams.map((t) => {
                const count = room.players.filter((p) => p.teamId === t.id && p.connected).length;
                const isSelecting = room.phase === 'selecting_card' && room.selector?.teamId === t.id;
                const isAnswering = room.activeCard?.answeringTeamId === t.id;
                return (
                  <div
                    key={t.id}
                    className={`rounded-2xl border p-3 transition ${
                      isSelecting || isAnswering
                        ? 'ring-2 ring-amber-400 shadow-lg'
                        : 'border-slate-800 bg-slate-900/90'
                    }`}
                    style={{
                      borderColor: isSelecting || isAnswering ? t.color : `${t.color}55`,
                      background: `linear-gradient(145deg, ${t.color}1c, #0f172a 85%)`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-lg">{t.emoji}</span>
                        <span className="font-extrabold text-xs sm:text-sm text-white truncate">
                          {t.name}
                        </span>
                      </div>
                      <span className="font-mono text-lg sm:text-xl font-black text-amber-300 tabular-nums">
                        {t.score}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-1">
                      <span className="text-[11px] text-slate-400">{count} online</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => actions.adjustScore(t.id, -50, 'Ajuste rápido')}
                          className="rounded-md bg-rose-950/80 hover:bg-rose-800 border border-rose-500/30 px-1.5 py-0.5 text-[11px] font-bold text-rose-200 cursor-pointer"
                        >
                          -50
                        </button>
                        <button
                          type="button"
                          onClick={() => actions.adjustScore(t.id, 50, 'Ajuste rápido')}
                          className="rounded-md bg-emerald-950/80 hover:bg-emerald-800 border border-emerald-500/30 px-1.5 py-0.5 text-[11px] font-bold text-emerald-200 cursor-pointer"
                        >
                          +50
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* LOBBY START BANNER */}
            {room.phase === 'lobby' && (
              <div className="rounded-3xl border border-emerald-500/40 bg-gradient-to-br from-emerald-950/50 via-slate-900 to-slate-900 p-5 sm:p-6 shadow-xl space-y-4">
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider text-emerald-300">
                      Sala en espera (Lobby){room.settings.randomTeamAssignment ? ' · 🎲 Sorteo Aleatorio Activo' : ''}
                    </div>
                    <h2 className="mt-1 text-xl sm:text-2xl font-black text-white">
                      Comparte el código <span className="font-mono text-indigo-300">{room.playerCode}</span> para que se unan los jugadores
                    </h2>
                    <p className="mt-1 text-xs sm:text-sm text-slate-300">
                      Ya hay <strong className="text-white">{room.players.length}</strong> jugador(es) conectados para {room.teams.length} equipos.
                      {room.settings.randomTeamAssignment
                        ? ' Al pulsar Iniciar se repartirán aleatoriamente y de forma equitativa.'
                        : ' También pueden unirse con la partida ya empezada.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setQrOpen(true)}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-2xl border border-indigo-400/50 bg-indigo-600/20 hover:bg-indigo-600/35 px-4 py-3 text-sm font-bold text-indigo-100 cursor-pointer"
                    >
                      <QrCode className="h-4 w-4" />
                      Ver QR
                    </button>
                    <button
                      type="button"
                      onClick={actions.startGame}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 px-6 py-3 text-sm sm:text-base font-black text-slate-950 shadow-lg cursor-pointer"
                    >
                      <Play className="h-5 w-5 fill-slate-950" />
                      {room.settings.randomTeamAssignment
                        ? '🎲 Sortear Equipos e Iniciar'
                        : '¡Iniciar Partida!'}
                    </button>
                  </div>
                </div>

                {room.players.some((p) => !p.teamId) && (
                  <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-3.5 space-y-2">
                    <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                      🎲 Jugadores esperando el sorteo ({room.players.filter((p) => !p.teamId).length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {room.players
                        .filter((p) => !p.teamId)
                        .map((p) => (
                          <span
                            key={p.id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-slate-950/80 px-2.5 py-1 text-xs font-bold text-white"
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${
                                p.connected ? 'bg-emerald-400' : 'bg-slate-600'
                              }`}
                            />
                            {p.name}
                          </span>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ACTIVE CARD ADMIN DECK */}
            {room.phase === 'card_active' && room.activeCard && (
              <CardModal
                room={room}
                serverOffsetMs={serverOffsetMs}
                role="admin"
                onStartBuzz={(purpose) => actions.startBuzz(purpose)}
                onJudgeCorrect={(teamId) => actions.judgeCorrect(teamId)}
                onJudgeWrongRebound={(auto) => actions.judgeWrongRebound(auto)}
                onResolveBattle={(winnerId) => actions.resolveBattle(winnerId)}
                onCloseCard={(restore) => actions.closeCard(restore)}
                onSetAnsweringTeam={(teamId) => actions.setAnsweringTeam(teamId)}
                onToggleHint={actions.toggleHint}
                onToggleAnswer={actions.toggleAnswer}
                onTimerControl={actions.timerControl}
                onClearMetricSubmission={actions.clearMetricSubmission}
                onSubmitMultipleChoice={actions.submitMultipleChoice}
                onClearOrderingSubmission={actions.clearOrderingSubmission}
              />
            )}

            {/* BOARD IDLE / SELECTING CARD CONTROLS */}
            {(room.phase === 'board_idle' || room.phase === 'selecting_card' || room.phase === 'finished') && (
              <div className="space-y-4">
                {/* Master Live Command Bar */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-black uppercase tracking-wider text-indigo-300">
                        {room.phase === 'selecting_card' && room.selector
                          ? `Turno de selección: ${room.teams.find((t) => t.id === room.selector!.teamId)?.emoji ?? ''} ${room.teams.find((t) => t.id === room.selector!.teamId)?.name ?? ''}`
                          : 'Tablero bloqueado para jugadores'}
                      </div>
                      <p className="text-xs text-slate-400">
                        {room.phase === 'selecting_card'
                          ? 'El equipo ganador del buzz puede elegir tarjeta (o declarar Batalla). También puedes abrirla tú directamente.'
                          : 'Lanza la cuenta atrás para que los jugadores pulsen BUZZ, o asigna turno / abre una tarjeta manualmente.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => actions.startBuzz('select_card')}
                        className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-red-500 via-rose-500 to-orange-500 hover:brightness-110 px-5 py-3 text-sm sm:text-base font-black text-white shadow-lg shadow-rose-900/40 active:scale-95 transition cursor-pointer"
                      >
                        <Zap className="h-5 w-5 fill-amber-200" />
                        <span>Lanzar Cuenta Atrás (BUZZ)</span>
                      </button>

                      {room.settings.battleEnabled && room.teams.length >= 2 && (
                        <button
                          type="button"
                          onClick={() => setManualBattleOpen((v) => !v)}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-2xl border px-4 py-3 text-xs sm:text-sm font-black transition cursor-pointer ${
                            manualBattleOpen
                              ? 'border-orange-400 bg-orange-600 text-white shadow-lg shadow-orange-500/30'
                              : 'border-orange-500/40 bg-orange-500/15 hover:bg-orange-500/25 text-orange-200'
                          }`}
                        >
                          <Swords className="h-4 w-4" />
                          <span>{manualBattleOpen ? 'Cancelar Batalla' : 'Lanzar Batalla'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Manual Battle Picker */}
                  {manualBattleOpen && (
                    <div className="rounded-xl border border-orange-500/60 bg-orange-950/40 p-3 space-y-2">
                      <div className="text-xs font-extrabold text-orange-200">
                        ⚔️ Selecciona los dos equipos duelistas y luego pulsa cualquier tarjeta del tablero abajo:
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={battleTeamA}
                          onChange={(e) => setBattleTeamA(e.target.value)}
                          className="rounded-lg border border-orange-400/50 bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
                        >
                          {room.teams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.emoji} {t.name} (Retador)
                            </option>
                          ))}
                        </select>
                        <span className="font-black text-orange-400 text-xs">VS</span>
                        <select
                          value={battleTeamB}
                          onChange={(e) => setBattleTeamB(e.target.value)}
                          className="rounded-lg border border-orange-400/50 bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
                        >
                          {room.teams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.emoji} {t.name} (Defensor)
                            </option>
                          ))}
                        </select>
                        {battleTeamA === battleTeamB && (
                          <span className="text-xs font-bold text-rose-300">
                            Elige dos equipos distintos
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Quick manual turn assignment */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/80">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase text-slate-400 mr-1">
                      <Hand className="h-3.5 w-3.5" />
                      Dar turno manual:
                    </span>
                    {room.teams.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => actions.assignSelector(t.id)}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800/80 hover:border-slate-500 px-2.5 py-1 text-xs font-bold text-slate-200 transition cursor-pointer"
                      >
                        <span>{t.emoji}</span>
                        <span>{t.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Admin Interactive Board */}
                <GameBoard
                  room={room}
                  canSelect={true}
                  isAdmin={true}
                  battleArmed={manualBattleOpen && battleTeamA !== battleTeamB}
                  onSelectCard={handleBoardCardClick}
                  onResetCard={(catId, card) => actions.resetCard(catId, card.id)}
                />
              </div>
            )}

            {/* Recent Event Log */}
            {room.history.length > 0 && (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-400 mb-2.5">
                  <History className="h-4 w-4" />
                  Registro en Directo
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {room.history.slice(0, 15).map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-2 text-xs text-slate-300 border-b border-slate-800/60 pb-1 last:border-0"
                    >
                      <span>{ev.message}</span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-500">
                        {new Date(ev.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 2: TEAMS & MANUAL POINTS ================= */}
        {tab === 'teams' && (
          <div className="space-y-5">
            {/* Add New Team */}
            <form
              onSubmit={handleCreateTeam}
              className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 space-y-3"
            >
              <div className="text-xs font-black uppercase tracking-wider text-indigo-300">
                + Crear Nuevo Equipo
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newTeamName}
                  onChange={(e) => setNewTeamName(e.target.value)}
                  placeholder="Nombre del equipo..."
                  className="flex-1 min-w-[180px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm font-bold text-white focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!newTeamName.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 px-4 py-2 text-sm font-extrabold text-white cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Añadir Equipo
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1 flex-wrap">
                  {TEAM_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setNewTeamEmoji(em)}
                      className={`h-8 w-8 rounded-lg text-base flex items-center justify-center cursor-pointer border ${
                        newTeamEmoji === em ? 'border-white bg-indigo-600/40' : 'border-slate-800 bg-slate-950'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  {TEAM_COLORS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => setNewTeamColor(col)}
                      className={`h-6 w-6 rounded-full cursor-pointer border-2 ${
                        newTeamColor === col ? 'border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: col }}
                    />
                  ))}
                </div>
              </div>
            </form>

            {/* Shuffle / Unassigned Waiting Pool */}
            {(room.players.length > 0 || room.settings.randomTeamAssignment) && (
              <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                    🎲 Reparto Aleatorio y Equitativo de Equipos
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {room.players.filter((p) => !p.teamId).length > 0
                      ? `Hay ${room.players.filter((p) => !p.teamId).length} jugador(es) esperando asignación en el lobby.`
                      : `Mezcla y reparte equitativamente a los ${room.players.length} jugador(es) entre los ${room.teams.length} equipos disponibles.`}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={room.players.length === 0}
                  onClick={() => {
                    if (
                      confirm(
                        '¿Sortear y repartir a todos los jugadores de forma aleatoria y equitativa entre los equipos?'
                      )
                    ) {
                      actions.shuffleTeams();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 px-4 py-2 text-xs font-black text-slate-950 cursor-pointer"
                >
                  🎲 Sortear Equipos Ahora
                </button>
              </div>
            )}

            {/* Teams List */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {room.teams.map((team) => {
                const members = room.players.filter((p) => p.teamId === team.id);
                const customDelta = customDeltaByTeam[team.id] ?? '';
                const customReason = customReasonByTeam[team.id] ?? '';

                return (
                  <div
                    key={team.id}
                    className="rounded-3xl border bg-slate-900/90 p-4 space-y-4"
                    style={{ borderColor: `${team.color}66` }}
                  >
                    {/* Team Header */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 flex-1 min-w-0">
                        <input
                          type="text"
                          value={team.emoji}
                          onChange={(e) => actions.updateTeam(team.id, { emoji: e.target.value })}
                          className="h-10 w-10 text-center rounded-xl border border-slate-700 bg-slate-950 text-xl"
                        />
                        <input
                          type="text"
                          value={team.name}
                          onChange={(e) => actions.updateTeam(team.id, { name: e.target.value })}
                          className="flex-1 min-w-0 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-1.5 font-extrabold text-white focus:border-indigo-500 focus:outline-none"
                        />
                        <input
                          type="color"
                          value={team.color}
                          onChange={(e) => actions.updateTeam(team.id, { color: e.target.value })}
                          className="h-9 w-9 rounded-lg border border-slate-700 bg-slate-950 cursor-pointer"
                        />
                      </div>

                      {room.teams.length > 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(`¿Eliminar equipo "${team.name}"? Sus jugadores se moverán a otro equipo.`)) {
                              actions.deleteTeam(team.id);
                            }
                          }}
                          className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    {/* Manual Score Controls */}
                    <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-3 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase text-slate-400">
                          Puntuación Actual
                        </span>
                        <span className="font-mono text-2xl font-black text-amber-300">
                          {team.score} pts
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5">
                        {[-100, -50, 50, 100].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => actions.adjustScore(team.id, d, 'Corrección manual')}
                            className={`rounded-lg py-1.5 text-xs font-black transition cursor-pointer ${
                              d < 0
                                ? 'bg-rose-950/80 hover:bg-rose-800 border border-rose-500/30 text-rose-200'
                                : 'bg-emerald-950/80 hover:bg-emerald-800 border border-emerald-500/30 text-emerald-200'
                            }`}
                          >
                            {d > 0 ? `+${d}` : d}
                          </button>
                        ))}
                      </div>

                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          placeholder="Ej. +250 ó -75"
                          value={customDelta}
                          onChange={(e) =>
                            setCustomDeltaByTeam((p) => ({ ...p, [team.id]: e.target.value }))
                          }
                          className="w-28 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-white"
                        />
                        <input
                          type="text"
                          placeholder="Motivo opcional"
                          value={customReason}
                          onChange={(e) =>
                            setCustomReasonByTeam((p) => ({ ...p, [team.id]: e.target.value }))
                          }
                          className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const val = Number(customDelta);
                            if (!Number.isFinite(val) || val === 0) return;
                            actions.adjustScore(team.id, val, customReason.trim() || 'Ajuste manual');
                            setCustomDeltaByTeam((p) => ({ ...p, [team.id]: '' }));
                            setCustomReasonByTeam((p) => ({ ...p, [team.id]: '' }));
                          }}
                          className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-extrabold text-white cursor-pointer"
                        >
                          Aplicar
                        </button>
                      </div>
                    </div>

                    {/* Players in Team */}
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold uppercase text-slate-400">
                        Integrantes ({members.length})
                      </div>
                      {members.length === 0 ? (
                        <p className="text-xs text-slate-500 italic">Sin jugadores unidos todavía.</p>
                      ) : (
                        members.map((p) => (
                          <div
                            key={p.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  p.connected ? 'bg-emerald-400' : 'bg-slate-600'
                                }`}
                              />
                              <span className="font-bold text-sm text-white truncate">{p.name}</span>
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                ⚡ {p.buzzHistory.length}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <select
                                value={p.teamId}
                                onChange={(e) => actions.movePlayer(p.id, e.target.value)}
                                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200"
                                title="Mover a otro equipo"
                              >
                                {room.teams.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.emoji} {opt.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => actions.kickPlayer(p.id)}
                                className="rounded-lg bg-slate-800 hover:bg-rose-600 p-1.5 text-slate-400 hover:text-white cursor-pointer"
                                title="Expulsar jugador"
                              >
                                <UserMinus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= TAB 3: BOARD EDITOR ================= */}
        {tab === 'editor' && (
          <BoardEditorPanel
            room={room}
            adminToken={adminToken}
            onUpdateRoomName={actions.updateRoomName}
            onAddCategory={actions.addCategory}
            onUpdateCategory={actions.updateCategory}
            onDeleteCategory={actions.deleteCategory}
            onReorderCategories={actions.reorderCategories}
            onAddCard={actions.addCard}
            onUpdateCard={actions.updateCard}
            onDeleteCard={actions.deleteCard}
            onResetCard={actions.resetCard}
            onImportCategories={actions.importCategories}
          />
        )}

        {/* ================= TAB 4: SETTINGS & RULES ================= */}
        {tab === 'settings' && (
          <div className="max-w-2xl mx-auto space-y-5">
            <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-5 space-y-4">
              <h2 className="text-lg font-black text-white flex items-center gap-2">
                <Settings className="h-5 w-5 text-indigo-400" />
                Reglas Configurables de la Partida
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-extrabold uppercase text-slate-400 mb-1">
                    Cuenta atrás del BUZZ (seg)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={room.settings.countdownSeconds}
                    onChange={(e) =>
                      actions.updateSettings({
                        countdownSeconds: Math.max(0, Math.min(10, Number(e.target.value) || 0)),
                      })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono font-bold text-white"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">0 = pulsador instantáneo.</p>
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase text-slate-400 mb-1">
                    Temporizador por defecto (seg)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={300}
                    value={room.settings.defaultCardTimerSeconds}
                    onChange={(e) =>
                      actions.updateSettings({
                        defaultCardTimerSeconds: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono font-bold text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase text-slate-400 mb-1">
                    Reducción por rebote (Divisor)
                  </label>
                  <select
                    value={room.settings.reboundDivisor}
                    onChange={(e) =>
                      actions.updateSettings({ reboundDivisor: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white"
                  >
                    <option value={2}>A la mitad (÷ 2) — Regla estándar</option>
                    <option value={1.5}>Dos tercios (÷ 1.5)</option>
                    <option value={3}>Un tercio (÷ 3)</option>
                    <option value={1}>Sin reducción (÷ 1)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase text-slate-400 mb-1">
                    Quién elige tarjeta tras ganar BUZZ
                  </label>
                  <select
                    value={room.settings.whoCanSelectCard}
                    onChange={(e) =>
                      actions.updateSettings({
                        whoCanSelectCard: e.target.value as GameSettings['whoCanSelectCard'],
                      })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white"
                  >
                    <option value="whole_team">Cualquier miembro del equipo ganador</option>
                    <option value="buzz_winner">Solo el jugador que pulsó el BUZZ</option>
                  </select>
                </div>
              </div>

              {/* Toggles */}
              <div className="space-y-3 pt-2 border-t border-slate-800">
                {[
                  {
                    key: 'randomTeamAssignment' as const,
                    title: '🎲 Asignar equipos aleatoriamente al iniciar la partida',
                    desc: 'Los jugadores solo introducen su nombre y no saben su equipo hasta que inicies el juego, repartiéndolos de forma aleatoria y equitativa.',
                  },
                  {
                    key: 'battleEnabled' as const,
                    title: '⚔️ Activar Modo Batalla',
                    desc: 'Permite a los equipos retar a otro equipo por los puntos de una tarjeta (robar puntos al rival).',
                  },
                  {
                    key: 'allowNegativeScores' as const,
                    title: 'Permitir puntuaciones negativas',
                    desc: 'Si un equipo pierde una batalla con menos puntos que la tarjeta, puede bajar por debajo de 0.',
                  },
                  {
                    key: 'autoAssignCardToSelector' as const,
                    title: 'Asignar turno automático al equipo que elige la tarjeta',
                    desc: 'Si está desactivado, al abrir una tarjeta nadie tiene el turno hasta que lances un BUZZ de respuesta.',
                  },
                  {
                    key: 'allowPlayersJoinMidGame' as const,
                    title: 'Permitir entrada de jugadores con la partida empezada',
                    desc: 'Útil si alguien llega tarde o cambia de móvil.',
                  },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex items-start justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/60 p-3.5 cursor-pointer"
                  >
                    <div>
                      <div className="text-sm font-extrabold text-white">{item.title}</div>
                      <div className="text-xs text-slate-400">{item.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(room.settings[item.key])}
                      onChange={(e) => actions.updateSettings({ [item.key]: e.target.checked })}
                      className="mt-1 h-5 w-5 accent-indigo-500 cursor-pointer"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Game Lifecycle Controls */}
            <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-5 space-y-3">
              <h3 className="text-sm font-black uppercase tracking-wider text-slate-400">
                Control de Partida
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={actions.finishGame}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-500 hover:bg-amber-400 px-4 py-3 text-sm font-black text-slate-950 cursor-pointer"
                >
                  <Flag className="h-4 w-4" />
                  Finalizar y Mostrar Podio
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      confirm(
                        '¿Reiniciar toda la partida? Los marcadores volverán a 0 y todas las tarjetas volverán a ocultarse (se mantienen los equipos y jugadores).'
                      )
                    ) {
                      actions.resetGame();
                    }
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border border-rose-500/50 bg-rose-950/60 hover:bg-rose-900/80 px-4 py-3 text-sm font-black text-rose-200 cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" />
                  Reiniciar Partida a Cero
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom Nav for Admin */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-slate-950/95 backdrop-blur-lg px-2 py-1.5">
        <div className="grid grid-cols-4 gap-1">
          {[
            { id: 'live', label: 'Directo', icon: LayoutGrid },
            { id: 'teams', label: 'Equipos', icon: Users },
            { id: 'editor', label: 'Tablero', icon: Edit3 },
            { id: 'settings', label: 'Reglas', icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-bold transition cursor-pointer ${
                  active
                    ? 'bg-indigo-600/25 text-indigo-300 border border-indigo-500/40'
                    : 'text-slate-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Overlays */}
      <BuzzOverlay
        room={room}
        serverOffsetMs={serverOffsetMs}
        role="admin"
        onCancelBuzz={actions.cancelBuzz}
        onSkipReveal={actions.skipBuzzReveal}
      />
      <LeaderboardModal
        room={room}
        isAdmin={true}
        onClose={() => actions.toggleLeaderboard(false)}
      />
      <QRShareModal open={qrOpen} room={room} onClose={() => setQrOpen(false)} />
    </div>
  );
};
