import React from 'react';
import { Zap, ShieldAlert, Swords, RotateCcw, FastForward, X } from 'lucide-react';
import { RoomState } from '../types';
import { sound, vibrate } from '../utils/sound';

interface BuzzOverlayProps {
  room: RoomState;
  serverOffsetMs: number;
  role: 'admin' | 'player' | 'display';
  myTeamId?: string;
  onBuzz?: () => void;
  onCancelBuzz?: () => void;
  onSkipReveal?: () => void;
}

export const BuzzOverlay: React.FC<BuzzOverlayProps> = ({
  room,
  serverOffsetMs,
  role,
  myTeamId,
  onBuzz,
  onCancelBuzz,
  onSkipReveal,
}) => {
  const buzz = room.buzz;
  const [secondsLeft, setSecondsLeft] = React.useState<number>(0);
  const [pressedLocal, setPressedLocal] = React.useState(false);
  const lastSecondRef = React.useRef<number | null>(null);
  const openedSoundPlayedRef = React.useRef<boolean>(false);
  const winnerSoundPlayedRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    setPressedLocal(false);
    lastSecondRef.current = null;
    openedSoundPlayedRef.current = false;
  }, [buzz?.countdownEndsAt]);

  React.useEffect(() => {
    if (!buzz || room.phase !== 'buzz_countdown') return;

    const tick = () => {
      const nowServer = Date.now() + serverOffsetMs;
      const remMs = Math.max(0, buzz.countdownEndsAt - nowServer);
      const sec = Math.ceil(remMs / 1000);
      setSecondsLeft(sec);
      if (sec > 0 && lastSecondRef.current !== sec) {
        lastSecondRef.current = sec;
        sound.countdownTick();
      }
    };

    tick();
    const id = setInterval(tick, 80);
    return () => clearInterval(id);
  }, [buzz, room.phase, serverOffsetMs]);

  React.useEffect(() => {
    if (room.phase === 'buzz_open' && !buzz?.winner && !openedSoundPlayedRef.current) {
      openedSoundPlayedRef.current = true;
      sound.buzzOpen();
      if (role === 'player') vibrate(60);
    }
  }, [room.phase, buzz?.winner, role]);

  React.useEffect(() => {
    if (buzz?.winner && winnerSoundPlayedRef.current !== buzz.winner.buzzHistoryId) {
      winnerSoundPlayedRef.current = buzz.winner.buzzHistoryId;
      sound.buzzHit();
      if (role === 'player') vibrate([70, 40, 120]);
    }
  }, [buzz?.winner, role]);

  if (!buzz || (room.phase !== 'buzz_countdown' && room.phase !== 'buzz_open')) {
    return null;
  }

  const isPlayerEligible =
    role === 'player' && Boolean(myTeamId && buzz.allowedTeamIds.includes(myTeamId));

  const winnerTeam = buzz.winner
    ? room.teams.find((t) => t.id === buzz.winner!.teamId)
    : null;

  const purposeTitle = {
    select_card: 'BUZZ PARA ELEGIR TARJETA',
    answer_card: 'BUZZ PARA RESPONDER',
    rebound: '🔄 REBOTE — ¡PUNTOS A LA MITAD!',
    battle: '⚔️ BUZZ DE BATALLA',
  }[buzz.purpose];

  const handlePress = () => {
    if (!isPlayerEligible || room.phase !== 'buzz_open' || buzz.winner || pressedLocal) return;
    setPressedLocal(true);
    vibrate(90);
    onBuzz?.();
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/92 backdrop-blur-md p-4 select-none">
      {/* Top purpose pill */}
      <div
        className={`mb-5 inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs sm:text-sm font-black uppercase tracking-wider ${
          buzz.purpose === 'battle'
            ? 'border-orange-400/60 bg-orange-500/20 text-orange-200'
            : buzz.purpose === 'rebound'
              ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
              : 'border-indigo-400/60 bg-indigo-500/20 text-indigo-200'
        }`}
      >
        {buzz.purpose === 'battle' ? (
          <Swords className="h-4 w-4" />
        ) : buzz.purpose === 'rebound' ? (
          <RotateCcw className="h-4 w-4" />
        ) : (
          <Zap className="h-4 w-4" />
        )}
        <span>{purposeTitle}</span>
      </div>

      {/* Show current card points & prompt if rebounding/answering */}
      {room.activeCard && (() => {
        const activeCat = room.categories.find((c) => c.id === room.activeCard!.categoryId);
        const activeCardObj = activeCat?.cards.find((cd) => cd.id === room.activeCard!.cardId);
        return (
          <div className="mb-4 text-center max-w-xl w-full space-y-2">
            <div>
              <span className="rounded-lg bg-slate-800/90 border border-slate-700 px-3 py-1 text-sm font-bold text-amber-300">
                En juego: {room.activeCard.currentPoints} pts
                {room.activeCard.reboundCount > 0 && (
                  <span className="ml-2 text-slate-400 line-through">{room.activeCard.basePoints}</span>
                )}
              </span>
            </div>
            {activeCardObj?.prompt && (
              <div className="rounded-2xl border border-slate-700/80 bg-slate-900/90 px-4 py-2.5 text-sm sm:text-base font-semibold text-slate-100 line-clamp-3">
                {activeCardObj.prompt}
              </div>
            )}
          </div>
        );
      })()}

      {/* MAIN CENTER STAGE */}
      {buzz.winner ? (
        <div className="animate-pop-in flex flex-col items-center text-center max-w-md w-full rounded-3xl border-2 border-amber-400/70 bg-gradient-to-b from-slate-900 to-slate-950 p-7 shadow-2xl shadow-amber-500/20">
          <div
            className="mb-3 flex h-20 w-20 items-center justify-center rounded-full text-4xl shadow-lg"
            style={{ backgroundColor: `${winnerTeam?.color ?? '#6366f1'}33`, border: `3px solid ${winnerTeam?.color ?? '#6366f1'}` }}
          >
            {winnerTeam?.emoji ?? '⚡'}
          </div>
          <div className="text-xs font-black uppercase tracking-widest text-amber-400">
            ¡PULSÓ PRIMERO!
          </div>
          <div className="mt-1 text-3xl sm:text-4xl font-black text-white">
            {buzz.winner.playerName}
          </div>
          <div
            className="mt-2 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-sm font-extrabold text-white"
            style={{ backgroundColor: winnerTeam?.color ?? '#6366f1' }}
          >
            <span>{winnerTeam?.emoji}</span>
            <span>{winnerTeam?.name}</span>
          </div>
          <div className="mt-3 text-sm font-mono text-slate-300">
            Tiempo de reacción: <span className="font-bold text-emerald-400">{buzz.winner.reactionMs} ms</span>
          </div>

          {role === 'admin' && onSkipReveal && (
            <button
              type="button"
              onClick={onSkipReveal}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 px-4 py-2 text-sm font-bold text-white transition"
            >
              <FastForward className="h-4 w-4" />
              Continuar ya
            </button>
          )}
        </div>
      ) : room.phase === 'buzz_countdown' ? (
        <div className="flex flex-col items-center text-center">
          <div
            key={secondsLeft}
            className="animate-pop-in flex h-44 w-44 sm:h-52 sm:w-52 items-center justify-center rounded-full border-4 border-indigo-400/60 bg-gradient-to-br from-indigo-600/30 to-slate-900 shadow-2xl shadow-indigo-500/30"
          >
            <span className="text-8xl sm:text-9xl font-black text-white drop-shadow-[0_0_25px_rgba(129,140,248,0.8)]">
              {Math.max(1, secondsLeft)}
            </span>
          </div>
          <p className="mt-6 text-lg sm:text-xl font-bold text-slate-300">
            {role === 'player'
              ? isPlayerEligible
                ? '¡Prepara el dedo! Pulsa en cuanto aparezca el botón...'
                : 'Tu equipo no participa en esta ronda de pulsador.'
              : 'Preparando pulsadores en los dispositivos...'}
          </p>
        </div>
      ) : (
        /* BUZZ OPEN! */
        <div className="flex flex-col items-center text-center w-full max-w-md">
          {role === 'player' ? (
            isPlayerEligible ? (
              <button
                type="button"
                onPointerDown={handlePress}
                onClick={handlePress}
                disabled={pressedLocal}
                className="animate-buzz-ring relative flex h-60 w-60 sm:h-68 sm:w-68 flex-col items-center justify-center rounded-full border-8 border-red-300/80 bg-gradient-to-b from-red-500 via-red-600 to-rose-800 text-white shadow-[0_12px_50px_rgba(239,68,68,0.65)] active:scale-90 transition-transform cursor-pointer touch-manipulation"
              >
                <Zap className="h-16 w-16 mb-1 fill-amber-300 text-amber-200 drop-shadow" />
                <span className="text-4xl sm:text-5xl font-black tracking-wider drop-shadow">
                  ¡BUZZ!
                </span>
                <span className="mt-1 text-xs font-bold uppercase tracking-widest text-red-100/90">
                  PULSA AHORA
                </span>
              </button>
            ) : (
              <div className="rounded-3xl border border-slate-700 bg-slate-900/90 p-7 text-center">
                <ShieldAlert className="h-14 w-14 mx-auto text-slate-500 mb-3" />
                <div className="text-xl font-extrabold text-slate-200">Pulsador bloqueado</div>
                <p className="mt-2 text-sm text-slate-400">
                  {buzz.purpose === 'rebound'
                    ? 'Tu equipo ya falló esta tarjeta y no puede pulsar en el rebote.'
                    : 'Solo los equipos en batalla pueden pulsar ahora.'}
                </p>
              </div>
            )
          ) : (
            <div className="flex flex-col items-center">
              <div className="animate-buzz-ring flex h-44 w-44 items-center justify-center rounded-full border-4 border-red-400 bg-red-600/25">
                <span className="text-4xl font-black text-red-300 tracking-wider">¡YA!</span>
              </div>
              <p className="mt-5 text-lg font-bold text-white">
                Pulsadores ABIERTOS — Esperando al más rápido...
              </p>
            </div>
          )}
        </div>
      )}

      {/* Eligible Teams Pills */}
      {!buzz.winner && (
        <div className="mt-7 flex flex-wrap items-center justify-center gap-2 max-w-lg">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 mr-1">
            Habilitados:
          </span>
          {buzz.allowedTeamIds.map((tid) => {
            const t = room.teams.find((tm) => tm.id === tid);
            if (!t) return null;
            return (
              <span
                key={tid}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold text-white/95 border border-white/15"
                style={{ backgroundColor: `${t.color}44` }}
              >
                <span>{t.emoji}</span>
                <span>{t.name}</span>
              </span>
            );
          })}
        </div>
      )}

      {/* Admin cancel control */}
      {role === 'admin' && !buzz.winner && onCancelBuzz && (
        <button
          type="button"
          onClick={onCancelBuzz}
          className="mt-7 inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 hover:bg-slate-800 px-5 py-2.5 text-sm font-bold text-slate-200 transition"
        >
          <X className="h-4 w-4" />
          Cancelar cuenta atrás
        </button>
      )}
    </div>
  );
};
