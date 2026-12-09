import React from 'react';
import {
  CheckCircle2,
  XCircle,
  RotateCcw,
  Swords,
  Lightbulb,
  Eye,
  EyeOff,
  Timer,
  Play,
  Pause,
  Zap,
  Undo2,
  Shield,
  Trophy,
  Handshake,
  Lock,
} from 'lucide-react';
import { Card, Category, RoomState, Team } from '../types';
import { MetricChart } from './MetricChart';
import { MultipleChoicePanel } from './MultipleChoicePanel';
import { OrderingPanel } from './OrderingPanel';

interface CardModalProps {
  room: RoomState;
  serverOffsetMs: number;
  role: 'admin' | 'player' | 'display';
  myTeamId?: string;
  onStartBuzz?: (purpose: 'answer_card' | 'rebound' | 'battle') => void;
  onJudgeCorrect?: (teamId?: string) => void;
  onJudgeWrongRebound?: (autoLaunchCountdown: boolean) => void;
  onResolveBattle?: (winnerTeamId: string | null) => void;
  onCloseCard?: (restoreToHidden: boolean) => void;
  onSetAnsweringTeam?: (teamId: string | null) => void;
  onToggleHint?: () => void;
  onToggleAnswer?: () => void;
  onTimerControl?: (action: 'start' | 'pause' | 'reset', seconds?: number) => void;
  onSubmitMetric?: (values: number[]) => void;
  onClearMetricSubmission?: (teamId: string) => void;
  onSubmitMultipleChoice?: (optionIndex: number) => void;
  onSubmitOrdering?: (orderedIds: string[]) => void;
  onClearOrderingSubmission?: (teamId: string) => void;
}

const CARD_TYPE_META: Record<Card['type'], { label: string; badge: string }> = {
  question: { label: '❓ Pregunta', badge: 'bg-sky-500/20 text-sky-300 border-sky-400/40' },
  riddle: { label: '🧩 Acertijo', badge: 'bg-purple-500/20 text-purple-300 border-purple-400/40' },
  challenge: { label: '🎯 Miniprueba', badge: 'bg-pink-500/20 text-pink-300 border-pink-400/40' },
  speed: { label: '⚡ Rapidez', badge: 'bg-amber-500/20 text-amber-300 border-amber-400/40' },
  creative: { label: '🎭 Creatividad', badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' },
  metric: { label: '📈 Métrica', badge: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40' },
  multiple_choice: { label: '🔘 Opciones', badge: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/40' },
  ordering: { label: '↕️ Ordenar', badge: 'bg-violet-500/20 text-violet-300 border-violet-400/40' },
};

export const CardModal: React.FC<CardModalProps> = ({
  room,
  serverOffsetMs,
  role,
  myTeamId,
  onStartBuzz,
  onJudgeCorrect,
  onJudgeWrongRebound,
  onResolveBattle,
  onCloseCard,
  onSetAnsweringTeam,
  onToggleHint,
  onToggleAnswer,
  onTimerControl,
  onSubmitMetric,
  onClearMetricSubmission,
  onSubmitMultipleChoice,
  onSubmitOrdering,
  onClearOrderingSubmission,
}) => {
  const ac = room.activeCard;
  const [timerLeft, setTimerLeft] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (!ac) {
      setTimerLeft(null);
      return;
    }
    if (ac.timerEndsAt) {
      const update = () => {
        const nowServer = Date.now() + serverOffsetMs;
        const rem = Math.max(0, Math.ceil((ac.timerEndsAt! - nowServer) / 1000));
        setTimerLeft(rem);
      };
      update();
      const id = setInterval(update, 200);
      return () => clearInterval(id);
    } else {
      setTimerLeft(ac.timerPausedRemaining ?? ac.timerDuration ?? null);
    }
  }, [ac?.timerEndsAt, ac?.timerPausedRemaining, ac?.timerDuration, serverOffsetMs]);

  if (!ac || room.phase !== 'card_active') return null;

  const category: Category | undefined = room.categories.find((c) => c.id === ac.categoryId);
  const card: Card | undefined = category?.cards.find((c) => c.id === ac.cardId);
  if (!category || !card) return null;

  const teamById = (id: string | null | undefined): Team | undefined =>
    id ? room.teams.find((t) => t.id === id) : undefined;

  const answeringTeam = teamById(ac.answeringTeamId);
  const battle = ac.battle;
  const challenger = battle ? teamById(battle.challengerTeamId) : undefined;
  const defender = battle ? teamById(battle.defenderTeamId) : undefined;

  const nextReboundPoints = Math.max(
    1,
    room.settings.reboundRounding === 'floor'
      ? Math.floor(ac.currentPoints / (room.settings.reboundDivisor || 2))
      : Math.round(ac.currentPoints / (room.settings.reboundDivisor || 2))
  );

  const remainingTeamsCount = battle
    ? [battle.challengerTeamId, battle.defenderTeamId].filter(
        (id) => !ac.lockedOutTeamIds.includes(id) && id !== ac.answeringTeamId
      ).length
    : room.teams.filter(
        (t) => !ac.lockedOutTeamIds.includes(t.id) && t.id !== ac.answeringTeamId
      ).length;

  const typeMeta = CARD_TYPE_META[card.type] ?? CARD_TYPE_META.question;
  const isTimerRunning = Boolean(ac.timerEndsAt);
  const isTimerExpired = timerLeft === 0 && ac.timerDuration !== null;

  return (
    <div className="animate-pop-in w-full max-w-4xl mx-auto">
      <div
        className={`relative overflow-hidden rounded-3xl border-2 bg-slate-900/95 shadow-2xl ${
          battle
            ? 'border-orange-500/80 animate-battle-pulse'
            : 'border-indigo-400/40 shadow-indigo-950/60'
        }`}
      >
        {/* Battle Header Banner */}
        {battle && challenger && defender && (
          <div className="bg-gradient-to-r from-red-600/35 via-orange-500/30 to-red-600/35 border-b border-orange-500/40 px-4 py-3">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-4 text-center">
              <div
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-black text-white shadow"
                style={{ backgroundColor: challenger.color }}
              >
                <span>{challenger.emoji}</span>
                <span>{challenger.name}</span>
                <span className="text-[10px] uppercase opacity-80">(Retador)</span>
              </div>
              <div className="flex items-center gap-1 text-orange-300 font-black text-base">
                <Swords className="h-5 w-5" />
                <span>BATALLA</span>
              </div>
              <div
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-black text-white shadow"
                style={{ backgroundColor: defender.color }}
              >
                <span>{defender.emoji}</span>
                <span>{defender.name}</span>
                <span className="text-[10px] uppercase opacity-80">(Defensor)</span>
              </div>
            </div>
            <p className="mt-1.5 text-center text-xs font-semibold text-orange-200/90">
              Quien gane suma <span className="font-black text-emerald-300">+{ac.currentPoints} pts</span> y se los quita (<span className="font-black text-rose-300">-{ac.currentPoints} pts</span>) al equipo rival.
            </p>
          </div>
        )}

        {/* Top Meta Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 sm:px-6 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs sm:text-sm font-extrabold text-white"
              style={{ backgroundColor: `${category.color}cc` }}
            >
              <span>{category.icon}</span>
              <span>{category.name}</span>
            </span>
            <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-bold ${typeMeta.badge}`}>
              {typeMeta.label}
            </span>
            {ac.reboundCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 text-xs font-black text-amber-300">
                <RotateCcw className="h-3.5 w-3.5" />
                REBOTE #{ac.reboundCount}
              </span>
            )}
          </div>

          {/* Points Display */}
          <div className="flex items-center gap-2.5">
            {ac.reboundCount > 0 && (
              <span className="text-lg font-bold text-slate-500 line-through">
                {ac.basePoints}
              </span>
            )}
            <div className="rounded-2xl border border-amber-400/40 bg-amber-500/15 px-4 py-1.5 text-center">
              <span className="text-2xl sm:text-3xl font-black text-amber-300">
                {ac.currentPoints}
              </span>
              <span className="ml-1 text-xs font-bold uppercase text-amber-200/80">pts</span>
            </div>
          </div>
        </div>

        {/* Main Card Content */}
        <div className="px-4 sm:px-7 py-6">
          {card.title && (
            <div className="text-xs sm:text-sm font-bold uppercase tracking-widest text-indigo-300/80 mb-2">
              {card.title}
            </div>
          )}

          <p className="text-xl sm:text-2xl md:text-3xl font-bold leading-snug text-white">
            {card.prompt}
          </p>

          {card.imageUrl && (
            <div className="mt-4 overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 max-h-72 flex justify-center">
              <img
                src={card.imageUrl}
                alt={card.title}
                className="max-h-72 object-contain"
              />
            </div>
          )}

          {/* Interactive Metric Chart (for 'metric' cards) */}
          {card.type === 'metric' && card.metricConfig && (
            <div className="mt-4">
              <MetricChart
                config={card.metricConfig}
                teams={room.teams}
                submissions={ac.metricSubmissions || {}}
                myTeamId={myTeamId}
                isAdmin={role === 'admin'}
                showSolution={role === 'admin' || ac.answerRevealed}
                canDraw={
                  role === 'player' &&
                  Boolean(myTeamId) &&
                  !ac.answerRevealed &&
                  (battle
                    ? myTeamId === battle.challengerTeamId || myTeamId === battle.defenderTeamId
                    : ac.answeringTeamId
                      ? myTeamId === ac.answeringTeamId
                      : !ac.lockedOutTeamIds.includes(myTeamId!))
                }
                onSubmit={onSubmitMetric}
                onClearSubmission={onClearMetricSubmission}
              />
            </div>
          )}

          {/* Multiple Choice Options Panel (A, B, C, D) */}
          {card.type === 'multiple_choice' && card.multipleChoiceConfig && (
            <div className="mt-4">
              <MultipleChoicePanel
                config={card.multipleChoiceConfig}
                eliminatedIndices={ac.mcEliminatedIndices || []}
                selectedIndex={ac.mcSelectedIndex ?? null}
                lastResult={ac.mcLastResult ?? null}
                lastTeam={teamById(ac.mcLastTeamId)}
                answeringTeam={answeringTeam}
                canAnswer={
                  role === 'player' &&
                  Boolean(myTeamId) &&
                  Boolean(ac.answeringTeamId) &&
                  myTeamId === ac.answeringTeamId &&
                  !ac.lockedOutTeamIds.includes(myTeamId!) &&
                  ac.mcLastResult !== 'correct'
                }
                isAdmin={role === 'admin'}
                showSolution={ac.answerRevealed}
                onSelectOption={onSubmitMultipleChoice}
              />
            </div>
          )}

          {/* Ordering Panel (all teams participate simultaneously!) */}
          {card.type === 'ordering' && card.orderingConfig && (
            <div className="mt-4">
              <OrderingPanel
                config={card.orderingConfig}
                teams={room.teams}
                submissions={ac.orderingSubmissions || {}}
                myTeamId={myTeamId}
                isAdmin={role === 'admin'}
                showSolution={ac.answerRevealed}
                canSubmit={
                  role === 'player' &&
                  Boolean(myTeamId) &&
                  !ac.answerRevealed &&
                  (battle
                    ? myTeamId === battle.challengerTeamId || myTeamId === battle.defenderTeamId
                    : true)
                }
                onSubmitOrder={onSubmitOrdering}
                onClearSubmission={onClearOrderingSubmission}
              />
            </div>
          )}

          {/* Hint Box (visible to admin always with indicator, or to everyone when revealed) */}
          {card.hint && (ac.hintRevealed || role === 'admin') && (
            <div
              className={`mt-4 rounded-2xl border p-3.5 text-sm ${
                ac.hintRevealed
                  ? 'border-amber-400/50 bg-amber-500/10 text-amber-100'
                  : 'border-dashed border-slate-700 bg-slate-800/40 text-slate-300'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-300 mb-1">
                <Lightbulb className="h-3.5 w-3.5" />
                <span>Pista {ac.hintRevealed ? '(Visible a todos)' : '(Solo visible para Admin)'}</span>
              </div>
              <p>{card.hint}</p>
            </div>
          )}

          {/* Answer Box (ALWAYS visible to Admin privately, or to everyone if revealed!) */}
          {(role === 'admin' || ac.answerRevealed) && card.answer && (
            <div
              className={`mt-4 rounded-2xl border p-4 ${
                ac.answerRevealed
                  ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-100'
                  : 'border-indigo-400/40 bg-indigo-950/60 text-indigo-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
                  {ac.answerRevealed
                    ? '✅ Respuesta Oficial (Mostrada a todos)'
                    : '🔒 Respuesta / Guía Secreta (Solo Admin)'}
                </span>
              </div>
              <p className="text-sm sm:text-base font-medium leading-relaxed">{card.answer}</p>
            </div>
          )}

          {/* Timer + Current Floor Strip */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5">
            {/* Answering Team */}
            <div className="flex items-center gap-2.5">
              {answeringTeam ? (
                <>
                  <div
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-xl"
                    style={{ backgroundColor: `${answeringTeam.color}33`, border: `2px solid ${answeringTeam.color}` }}
                  >
                    {answeringTeam.emoji}
                  </div>
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Tiene el turno
                    </div>
                    <div className="text-sm sm:text-base font-black text-white">
                      {answeringTeam.name}
                      {ac.answeringPlayerName && (
                        <span className="ml-1.5 text-xs font-semibold text-indigo-300">
                          (⚡ {ac.answeringPlayerName})
                        </span>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="text-sm font-semibold text-slate-400">
                  {battle
                    ? '⚔️ Duelo abierto — Lanza el buzz o decide al ganador'
                    : 'Sin equipo asignado aún — Lanza el BUZZ o elige un equipo'}
                </div>
              )}
            </div>

            {/* Challenge Timer */}
            {timerLeft !== null && (
              <div className="flex items-center gap-2">
                <div
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-lg font-black ${
                    isTimerExpired
                      ? 'border-red-500 bg-red-500/20 text-red-300 animate-pulse'
                      : isTimerRunning && timerLeft <= 10
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-slate-700 bg-slate-900 text-slate-100'
                  }`}
                >
                  <Timer className="h-4 w-4" />
                  <span>{timerLeft}s</span>
                </div>
                {role === 'admin' && onTimerControl && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onTimerControl(isTimerRunning ? 'pause' : 'start')}
                      className="rounded-lg bg-slate-800 hover:bg-slate-700 p-2 text-slate-200 transition"
                      title={isTimerRunning ? 'Pausar temporizador' : 'Iniciar temporizador'}
                    >
                      {isTimerRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onTimerControl('reset')}
                      className="rounded-lg bg-slate-800 hover:bg-slate-700 p-2 text-slate-200 transition"
                      title="Reiniciar temporizador"
                    >
                      <RotateCcw className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Locked-out teams on rebound */}
          {ac.lockedOutTeamIds.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
              <Lock className="h-3.5 w-3.5 text-rose-400" />
              <span>Ya fallaron esta tarjeta:</span>
              {ac.lockedOutTeamIds.map((id) => {
                const t = teamById(id);
                if (!t) return null;
                return (
                  <span
                    key={id}
                    className="rounded-full bg-slate-800 border border-slate-700 px-2 py-0.5 text-slate-300 line-through"
                  >
                    {t.emoji} {t.name}
                  </span>
                );
              })}
            </div>
          )}
        </div>

        {/* ADMIN CONTROL DECK */}
        {role === 'admin' && (
          <div className="border-t border-slate-800 bg-slate-950/90 px-4 sm:px-6 py-4 space-y-3">
            {/* Battle Judging Buttons */}
            {battle && challenger && defender ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onResolveBattle?.(challenger.id)}
                    className="flex items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm sm:text-base font-black text-white shadow-lg transition hover:brightness-110 active:scale-95 cursor-pointer"
                    style={{ backgroundColor: challenger.color }}
                  >
                    <Trophy className="h-5 w-5" />
                    <span>
                      GANA {challenger.emoji} {challenger.name} (+{ac.currentPoints} / -{ac.currentPoints})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolveBattle?.(defender.id)}
                    className="flex items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm sm:text-base font-black text-white shadow-lg transition hover:brightness-110 active:scale-95 cursor-pointer"
                    style={{ backgroundColor: defender.color }}
                  >
                    <Shield className="h-5 w-5" />
                    <span>
                      GANA {defender.emoji} {defender.name} (+{ac.currentPoints} / -{ac.currentPoints})
                    </span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onStartBuzz?.('battle')}
                    className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-white transition cursor-pointer"
                  >
                    <Zap className="h-4 w-4" />
                    Lanzar BUZZ (Solo duelistas)
                  </button>
                  {answeringTeam && (
                    <button
                      type="button"
                      onClick={() =>
                        onSetAnsweringTeam?.(
                          answeringTeam.id === challenger.id ? defender.id : challenger.id
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600/80 hover:bg-amber-500 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-white transition cursor-pointer"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Pasar turno a {answeringTeam.id === challenger.id ? defender.name : challenger.name}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onResolveBattle?.(null)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-slate-200 transition cursor-pointer"
                  >
                    <Handshake className="h-4 w-4" />
                    Empate (0 pts)
                  </button>
                </div>
              </div>
            ) : (
              /* Normal Card Judging Buttons */
              <div className="space-y-3">
                {/* Quick assign team selector if none assigned or to switch */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold uppercase text-slate-400 mr-1">
                    Equipo respondiendo:
                  </span>
                  {room.teams.map((t) => {
                    const isLockedOut = ac.lockedOutTeamIds.includes(t.id);
                    const isSelected = ac.answeringTeamId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onSetAnsweringTeam?.(isSelected ? null : t.id)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold transition cursor-pointer border ${
                          isSelected
                            ? 'text-white scale-105 shadow'
                            : isLockedOut
                              ? 'border-slate-800 bg-slate-900 text-slate-500 line-through'
                              : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:border-slate-500'
                        }`}
                        style={
                          isSelected
                            ? { backgroundColor: t.color, borderColor: '#fff' }
                            : undefined
                        }
                      >
                        <span>{t.emoji}</span>
                        <span>{t.name}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Primary Judge Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={!answeringTeam}
                    onClick={() => onJudgeCorrect?.()}
                    className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed px-4 py-3.5 text-sm sm:text-base font-black text-white shadow-lg shadow-emerald-900/30 transition active:scale-95 cursor-pointer"
                  >
                    <CheckCircle2 className="h-5 w-5" />
                    <span>
                      {answeringTeam
                        ? `¡ACIERTO! (+${ac.currentPoints} a ${answeringTeam.name})`
                        : 'Elige equipo para dar Acierto'}
                    </span>
                  </button>

                  {(() => {
                    const mcRemaining =
                      card.type === 'multiple_choice'
                        ? 4 - (ac.mcEliminatedIndices?.length ?? 0)
                        : 4;
                    const mcReboundBlocked = card.type === 'multiple_choice' && mcRemaining < 2;
                    return (
                      <button
                        type="button"
                        disabled={mcReboundBlocked}
                        onClick={() => onJudgeWrongRebound?.(true)}
                        className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 disabled:opacity-40 disabled:cursor-not-allowed px-4 py-3.5 text-sm sm:text-base font-black text-white shadow-lg shadow-orange-900/30 transition active:scale-95 cursor-pointer"
                      >
                        <RotateCcw className="h-5 w-5" />
                        <span>
                          {mcReboundBlocked
                            ? 'SIN REBOTE (Solo queda 1 opción)'
                            : remainingTeamsCount > 0
                              ? card.type === 'multiple_choice' && ac.mcLastResult === 'wrong'
                                ? `LANZAR REBOTE (→ ${nextReboundPoints} pts · ${mcRemaining} opc.)`
                                : `FALLO + REBOTE (→ ${nextReboundPoints} pts)`
                              : 'FALLO (Sin más rebotes)'}
                        </span>
                      </button>
                    );
                  })()}
                </div>

                {/* Launch Answer Buzz Button */}
                <button
                  type="button"
                  onClick={() => onStartBuzz?.(ac.reboundCount > 0 ? 'rebound' : 'answer_card')}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2.5 text-sm font-extrabold text-white transition cursor-pointer"
                >
                  <Zap className="h-4 w-4" />
                  <span>Lanzar Cuenta Atrás de BUZZ para Responder</span>
                </button>
              </div>
            )}

            {/* Utility Controls Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center gap-2">
                {card.hint && (
                  <button
                    type="button"
                    onClick={onToggleHint}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      ac.hintRevealed
                        ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                        : 'border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Lightbulb className="h-3.5 w-3.5" />
                    {ac.hintRevealed ? 'Ocultar Pista' : 'Mostrar Pista'}
                  </button>
                )}
                {(card.answer ||
                  card.type === 'metric' ||
                  card.type === 'multiple_choice' ||
                  card.type === 'ordering') && (
                  <button
                    type="button"
                    onClick={onToggleAnswer}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      ac.answerRevealed
                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                        : 'border-cyan-400/50 bg-cyan-950/60 text-cyan-200 hover:bg-cyan-900/70'
                    }`}
                  >
                    {ac.answerRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    {ac.answerRevealed
                      ? card.type === 'metric'
                        ? 'Ocultar Comparativa'
                        : card.type === 'ordering'
                          ? 'Ocultar Orden Real'
                          : 'Ocultar Respuesta'
                      : card.type === 'metric'
                        ? 'Revelar Gráfica Real y Comparativa'
                        : card.type === 'ordering'
                          ? 'Revelar Orden Real y Resultados'
                          : card.type === 'multiple_choice'
                            ? 'Revelar Opción Correcta'
                            : 'Revelar Respuesta a Todos'}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onCloseCard?.(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 transition cursor-pointer"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Devolver al tablero
                </button>
                <button
                  type="button"
                  onClick={() => onCloseCard?.(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/60 hover:bg-rose-900/70 px-3 py-1.5 text-xs font-bold text-rose-200 transition cursor-pointer"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Cerrar sin puntos
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
