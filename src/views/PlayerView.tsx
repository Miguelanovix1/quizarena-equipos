import React from 'react';
import confetti from 'canvas-confetti';
import {
  LayoutGrid,
  Users,
  Trophy,
  Volume2,
  VolumeX,
  LogOut,
  Swords,
  Zap,
  Clock,
  CheckCircle2,
  XCircle,
  Sparkles,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { BuzzHistoryItem, Card, RoomState } from '../types';
import { GameBoard } from '../components/GameBoard';
import { CardModal } from '../components/CardModal';
import { BuzzOverlay } from '../components/BuzzOverlay';
import { LeaderboardContent, LeaderboardModal } from '../components/LeaderboardModal';
import { sound } from '../utils/sound';

interface PlayerViewProps {
  room: RoomState;
  playerId: string;
  serverOffsetMs: number;
  connected: boolean;
  onBuzz: () => void;
  onSetBattleMode: (armed: boolean, targetTeamId: string | null) => void;
  onSelectCard: (categoryId: string, cardId: string) => void;
  onSubmitMetric: (values: number[]) => void;
  onSubmitMultipleChoice: (optionIndex: number) => void;
  onSubmitOrdering: (orderedIds: string[]) => void;
  onLeave: () => void;
}

const OUTCOME_BADGE: Record<BuzzHistoryItem['outcome'], { label: string; cls: string }> = {
  pending: { label: 'En curso', cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/40' },
  selected: { label: 'Eligió tarjeta', cls: 'bg-sky-500/20 text-sky-300 border-sky-400/40' },
  correct: { label: '✅ Acierto', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' },
  wrong: { label: '❌ Fallo', cls: 'bg-rose-500/20 text-rose-300 border-rose-400/40' },
  battle_won: { label: '⚔️ Victoria', cls: 'bg-amber-500/20 text-amber-300 border-amber-400/40' },
  battle_lost: { label: '⚔️ Derrota', cls: 'bg-rose-500/20 text-rose-300 border-rose-400/40' },
  cancelled: { label: 'Cerrada', cls: 'bg-slate-700/50 text-slate-400 border-slate-600' },
};

export const PlayerView: React.FC<PlayerViewProps> = ({
  room,
  playerId,
  serverOffsetMs,
  connected,
  onBuzz,
  onSetBattleMode,
  onSelectCard,
  onSubmitMetric,
  onSubmitMultipleChoice,
  onSubmitOrdering,
  onLeave,
}) => {
  const [tab, setTab] = React.useState<'game' | 'team' | 'ranking'>('game');
  const [muted, setMuted] = React.useState(sound.isMuted());
  const [actionError, setActionError] = React.useState<string | null>(null);
  const lastNotifIdRef = React.useRef<string | null>(null);

  const me = room.players.find((p) => p.id === playerId);
  const myTeam = room.teams.find((t) => t.id === me?.teamId);
  const teammates = room.players.filter((p) => p.teamId === myTeam?.id);

  // Trigger SFX and confetti on notifications
  React.useEffect(() => {
    const n = room.lastNotification;
    if (!n || n.id === lastNotifIdRef.current) return;
    lastNotifIdRef.current = n.id;

    if (n.kind === 'success') {
      sound.correct();
      if (myTeam && n.title.includes(myTeam.name)) {
        confetti({ particleCount: 70, spread: 70, origin: { y: 0.6 } });
      }
    } else if (n.kind === 'error' || n.kind === 'rebound') {
      sound.wrong();
    } else if (n.kind === 'battle') {
      sound.battle();
      if (myTeam && n.title.includes('GANA LA BATALLA') && n.title.includes(myTeam.name)) {
        confetti({ particleCount: 110, spread: 90, origin: { y: 0.55 } });
      }
    }
  }, [room.lastNotification, myTeam]);

  // Switch automatically to Game tab when card opens or selection starts
  React.useEffect(() => {
    if (room.phase === 'selecting_card' || room.phase === 'card_active') {
      setTab('game');
    }
  }, [room.phase]);

  const canISelect = React.useMemo(() => {
    if (room.phase !== 'selecting_card' || !room.selector || !me) return false;
    if (me.teamId !== room.selector.teamId) return false;
    if (
      room.settings.whoCanSelectCard === 'buzz_winner' &&
      room.selector.playerId &&
      room.selector.playerId !== me.id
    ) {
      return false;
    }
    return true;
  }, [room.phase, room.selector, room.settings.whoCanSelectCard, me]);

  const battleArmed = Boolean(room.selector?.battleModeArmed);
  const battleTargetTeamId = room.selector?.battleTargetTeamId ?? null;
  const rivalTeams = room.teams.filter((t) => t.id !== myTeam?.id);

  const myRank = React.useMemo(() => {
    if (!myTeam) return 0;
    const sorted = [...room.teams].sort((a, b) => b.score - a.score);
    return sorted.findIndex((t) => t.id === myTeam.id) + 1;
  }, [room.teams, myTeam]);

  const handleToggleMute = () => {
    const next = !muted;
    sound.setMuted(next);
    setMuted(next);
  };

  const handleCardPick = (categoryId: string, card: Card) => {
    if (!canISelect) return;
    if (battleArmed && !battleTargetTeamId) {
      setActionError('Primero elige a qué equipo rival quieres retar en la batalla.');
      setTimeout(() => setActionError(null), 3000);
      return;
    }
    setActionError(null);
    onSelectCard(categoryId, card.id);
  };

  return (
    <div className="min-h-dvh flex flex-col pb-20">
      {/* Top Compact Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-lg px-3.5 py-2.5">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xl shadow"
              style={{
                backgroundColor: `${myTeam?.color ?? '#6366f1'}28`,
                border: `2px solid ${myTeam?.color ?? '#6366f1'}`,
              }}
            >
              {myTeam?.emoji ?? (room.settings.randomTeamAssignment ? '🎲' : '🎮')}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-black text-sm sm:text-base text-white truncate">
                  {myTeam?.name ?? (room.settings.randomTeamAssignment ? 'Equipo sorpresa' : 'Equipo')}
                </span>
                {myTeam && (
                  <span className="rounded-md bg-amber-500/20 border border-amber-400/40 px-1.5 py-0.5 text-xs font-black text-amber-300 tabular-nums">
                    {myTeam.score} pts
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span className="truncate font-semibold text-slate-300">{me?.name}</span>
                <span>•</span>
                <span className="inline-flex items-center gap-1">
                  {connected ? (
                    <Wifi className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <WifiOff className="h-3 w-3 text-rose-400" />
                  )}
                  #{room.playerCode}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleMute}
              className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:text-white cursor-pointer"
              title={muted ? 'Activar sonido' : 'Silenciar'}
            >
              {muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onLeave}
              className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-400 hover:text-rose-300 cursor-pointer"
              title="Salir de la partida"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Live Notification Pill */}
      {room.lastNotification && (
        <div className="max-w-5xl w-full mx-auto px-3.5 pt-3">
          <div
            className={`rounded-2xl border px-3.5 py-2.5 text-xs sm:text-sm font-bold flex items-center justify-between gap-2 ${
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
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-3.5 py-4">
        {tab === 'game' && (
          <div className="space-y-4">
            {actionError && (
              <div className="rounded-xl border border-rose-500/50 bg-rose-500/15 px-3.5 py-2.5 text-sm font-bold text-rose-200">
                {actionError}
              </div>
            )}

            {/* LOBBY WAITING SCREEN */}
            {room.phase === 'lobby' && (
              <div className="rounded-3xl border border-indigo-400/30 bg-slate-900/90 p-6 text-center shadow-xl space-y-4">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-500/20 text-3xl animate-bounce">
                  {myTeam?.emoji ?? (room.settings.randomTeamAssignment ? '🎲' : '🎮')}
                </div>
                <div>
                  <h2 className="text-2xl font-black text-white">¡Estás dentro, {me?.name}!</h2>
                  <p className="mt-1 text-sm text-slate-400">
                    {room.settings.randomTeamAssignment && !myTeam
                      ? '🎲 Cuando todos estéis conectados, el administrador sorteará los equipos de forma aleatoria y equitativa.'
                      : (
                        <>
                          Esperando a que el administrador inicie{' '}
                          <span className="text-white font-bold">{room.name}</span>...
                        </>
                      )}
                  </p>
                </div>

                {room.players.some((p) => !p.teamId) && (
                  <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 text-left space-y-2">
                    <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                      🎲 Jugadores en sala de espera para el sorteo ({room.players.filter((p) => !p.teamId).length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {room.players
                        .filter((p) => !p.teamId)
                        .map((p) => (
                          <span
                            key={p.id}
                            className={`rounded-lg px-2.5 py-1 text-xs font-bold border ${
                              p.id === me?.id
                                ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                                : 'border-slate-700 bg-slate-950/80 text-slate-200'
                            }`}
                          >
                            {p.name}
                          </span>
                        ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
                  {room.teams.map((t) => {
                    const members = room.players.filter((p) => p.teamId === t.id);
                    return (
                      <div
                        key={t.id}
                        className="rounded-2xl border p-3 text-left"
                        style={{
                          borderColor: `${t.color}66`,
                          backgroundColor: `${t.color}14`,
                        }}
                      >
                        <div className="flex items-center gap-1.5 font-extrabold text-sm text-white">
                          <span>{t.emoji}</span>
                          <span className="truncate">{t.name}</span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {members.length === 0 ? (
                            <span className="text-[11px] text-slate-500">
                              {room.settings.randomTeamAssignment ? 'Esperando sorteo...' : 'Sin jugadores aún'}
                            </span>
                          ) : (
                            members.map((m) => (
                              <span
                                key={m.id}
                                className="rounded-md bg-slate-900/80 px-1.5 py-0.5 text-[11px] font-semibold text-slate-200"
                              >
                                {m.name}
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ACTIVE CARD VIEW */}
            {room.phase === 'card_active' && room.activeCard && (
              <CardModal
                room={room}
                serverOffsetMs={serverOffsetMs}
                role="player"
                myTeamId={myTeam?.id}
                onSubmitMetric={onSubmitMetric}
                onSubmitMultipleChoice={onSubmitMultipleChoice}
                onSubmitOrdering={onSubmitOrdering}
              />
            )}

            {/* BATTLE MODE SELECTOR PANEL (only when it's my turn to pick!) */}
            {canISelect && room.settings.battleEnabled && rivalTeams.length > 0 && (
              <div
                className={`rounded-2xl border-2 p-4 transition-all ${
                  battleArmed
                    ? 'border-orange-500 bg-gradient-to-br from-orange-950/80 via-red-950/60 to-slate-900 shadow-lg shadow-orange-500/20'
                    : 'border-slate-700/80 bg-slate-900/90'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                        battleArmed ? 'bg-orange-500 text-white' : 'bg-slate-800 text-orange-400'
                      }`}
                    >
                      <Swords className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-sm sm:text-base font-black text-white">
                        Modo Batalla ⚔️
                      </div>
                      <div className="text-xs text-slate-300">
                        Reta a un rival: quien gane roba los puntos de la tarjeta al perdedor.
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onSetBattleMode(
                        !battleArmed,
                        !battleArmed ? battleTargetTeamId ?? rivalTeams[0]?.id ?? null : null
                      )
                    }
                    className={`rounded-xl px-4 py-2 text-xs sm:text-sm font-black transition cursor-pointer ${
                      battleArmed
                        ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600'
                        : 'bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-400 hover:to-red-500 text-white shadow'
                    }`}
                  >
                    {battleArmed ? 'Cancelar Batalla' : '⚔️ ¡DECLARAR BATALLA!'}
                  </button>
                </div>

                {battleArmed && (
                  <div className="mt-3.5 pt-3 border-t border-orange-500/30">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-orange-300 mb-2">
                      1. Elige a qué equipo rival quieres retar — 2. Pulsa una tarjeta del tablero:
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {rivalTeams.map((rt) => {
                        const selected = battleTargetTeamId === rt.id;
                        return (
                          <button
                            key={rt.id}
                            type="button"
                            onClick={() => onSetBattleMode(true, rt.id)}
                            className={`inline-flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-xs sm:text-sm font-extrabold transition cursor-pointer ${
                              selected
                                ? 'text-white scale-105 shadow-lg'
                                : 'border-slate-700 bg-slate-900/90 text-slate-300 hover:border-slate-500'
                            }`}
                            style={
                              selected
                                ? { borderColor: '#fff', backgroundColor: rt.color }
                                : undefined
                            }
                          >
                            <span>{rt.emoji}</span>
                            <span>{rt.name}</span>
                            <span className="rounded bg-black/30 px-1.5 py-0.5 text-[11px] font-mono">
                              {rt.score} pts
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* BOARD GRID (shown in board_idle, selecting_card, finished, and even below lobby as preview!) */}
            {room.phase !== 'lobby' && room.phase !== 'card_active' && (
              <GameBoard
                room={room}
                canSelect={canISelect}
                battleArmed={canISelect && battleArmed}
                onSelectCard={handleCardPick}
              />
            )}
          </div>
        )}

        {/* MY TEAM & BUZZ HISTORY TAB */}
        {tab === 'team' && !myTeam && (
          <div className="rounded-3xl border border-amber-400/40 bg-slate-900/90 p-8 text-center space-y-3">
            <div className="text-4xl">🎲</div>
            <h2 className="text-xl font-black text-white">Equipo todavía por sortear</h2>
            <p className="text-sm text-slate-400">
              En cuanto el administrador inicie la partida, se sortearán los equipos de forma aleatoria y equitativa y podrás ver aquí a tus compañeros.
            </p>
          </div>
        )}

        {tab === 'team' && myTeam && (
          <div className="space-y-4">
            {/* Team Summary Hero */}
            <div
              className="rounded-3xl border p-5 shadow-xl"
              style={{
                borderColor: `${myTeam.color}77`,
                background: `linear-gradient(135deg, ${myTeam.color}28, #0f172a 75%)`,
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div
                    className="flex h-14 w-14 items-center justify-center rounded-2xl text-3xl shadow-lg"
                    style={{ backgroundColor: `${myTeam.color}33`, border: `2px solid ${myTeam.color}` }}
                  >
                    {myTeam.emoji}
                  </div>
                  <div>
                    <h2 className="text-2xl font-black text-white">{myTeam.name}</h2>
                    <div className="text-xs sm:text-sm text-slate-300">
                      Puesto <span className="font-black text-amber-300">#{myRank}</span> en la clasificación • {teammates.length} integrantes
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="rounded-2xl bg-slate-950/70 border border-slate-800 px-4 py-2 text-center">
                    <div className="text-2xl font-black text-amber-300 tabular-nums">{myTeam.score}</div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Puntos</div>
                  </div>
                  <div className="rounded-2xl bg-slate-950/70 border border-slate-800 px-4 py-2 text-center">
                    <div className="text-2xl font-black text-emerald-300 tabular-nums">{myTeam.cardsWon}</div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Tarjetas</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Teammates & Individual Buzz History */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase tracking-wider text-slate-300 flex items-center gap-2">
                  <Zap className="h-4 w-4 text-amber-400" />
                  Integrantes e Historial de BUZZ del Equipo
                </h3>
              </div>

              {teammates.map((member) => {
                const isMe = member.id === me?.id;
                const totalBuzzes = member.buzzHistory.length;
                const correctCount = member.buzzHistory.filter(
                  (b) => b.outcome === 'correct' || b.outcome === 'battle_won'
                ).length;

                return (
                  <div
                    key={member.id}
                    className={`rounded-2xl border p-4 ${
                      isMe
                        ? 'border-indigo-400/50 bg-indigo-950/30'
                        : 'border-slate-800 bg-slate-900/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            member.connected ? 'bg-emerald-400' : 'bg-slate-600'
                          }`}
                        />
                        <span className="font-extrabold text-base text-white">
                          {member.name}
                        </span>
                        {isMe && (
                          <span className="rounded-full bg-indigo-500/30 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-200">
                            Tú
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-xs font-bold">
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/30 px-2.5 py-0.5 text-amber-300">
                          <Zap className="h-3 w-3" />
                          {totalBuzzes} buzz{totalBuzzes !== 1 ? 'es' : ''}
                        </span>
                        {correctCount > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-0.5 text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            {correctCount}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Buzz history list for this teammate */}
                    {member.buzzHistory.length === 0 ? (
                      <p className="text-xs text-slate-500 italic">
                        Todavía no ha pulsado el BUZZ en esta partida.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {member.buzzHistory.map((item) => {
                          const badge = OUTCOME_BADGE[item.outcome] ?? OUTCOME_BADGE.pending;
                          return (
                            <div
                              key={item.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-950/70 px-3 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-slate-100">
                                  {item.cardTitle
                                    ? `${item.categoryName ? `${item.categoryName}: ` : ''}${item.cardTitle}`
                                    : item.purpose === 'select_card'
                                      ? 'Buzz de selección de tablero'
                                      : 'Buzz en ronda'}
                                </div>
                                <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                                  <span className="inline-flex items-center gap-1 font-mono">
                                    <Clock className="h-3 w-3" />
                                    {item.reactionMs}ms
                                  </span>
                                  {item.pointsAtBuzz !== undefined && (
                                    <span className="font-semibold text-amber-300/90">
                                      {item.pointsAtBuzz} pts
                                    </span>
                                  )}
                                  {item.purpose === 'rebound' && (
                                    <span className="text-amber-400 font-semibold">🔄 Rebote</span>
                                  )}
                                  {item.purpose === 'battle' && (
                                    <span className="text-orange-400 font-semibold">⚔️ Batalla</span>
                                  )}
                                </div>
                              </div>
                              <span
                                className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* GLOBAL RANKING TAB */}
        {tab === 'ranking' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-amber-400" />
              <h2 className="text-lg font-black text-white">Clasificación General</h2>
            </div>
            <LeaderboardContent room={room} highlightTeamId={myTeam?.id} />
          </div>
        )}
      </main>

      {/* Bottom Mobile Navigation Bar */}
      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-slate-950/95 backdrop-blur-lg px-2 py-1.5">
        <div className="max-w-lg mx-auto grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => setTab('game')}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
              tab === 'game'
                ? 'bg-indigo-600/25 text-indigo-300 border border-indigo-500/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <LayoutGrid className="h-5 w-5" />
            <span>Juego</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('team')}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
              tab === 'team'
                ? 'bg-indigo-600/25 text-indigo-300 border border-indigo-500/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Users className="h-5 w-5" />
            <span>Mi Equipo</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('ranking')}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
              tab === 'ranking'
                ? 'bg-indigo-600/25 text-indigo-300 border border-indigo-500/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Trophy className="h-5 w-5" />
            <span>Ranking</span>
          </button>
        </div>
      </nav>

      {/* Global Overlays */}
      <BuzzOverlay
        room={room}
        serverOffsetMs={serverOffsetMs}
        role="player"
        myTeamId={myTeam?.id}
        onBuzz={onBuzz}
      />
      <LeaderboardModal room={room} highlightTeamId={myTeam?.id} />
    </div>
  );
};
