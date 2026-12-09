import React from 'react';
import confetti from 'canvas-confetti';
import { Volume2, VolumeX, LogOut, Tv, Users, Swords } from 'lucide-react';
import { RoomState } from '../types';
import { GameBoard } from '../components/GameBoard';
import { CardModal } from '../components/CardModal';
import { BuzzOverlay } from '../components/BuzzOverlay';
import { LeaderboardModal } from '../components/LeaderboardModal';
import { sound } from '../utils/sound';

interface DisplayViewProps {
  room: RoomState;
  serverOffsetMs: number;
  onLeave: () => void;
}

export const DisplayView: React.FC<DisplayViewProps> = ({ room, serverOffsetMs, onLeave }) => {
  const [muted, setMuted] = React.useState(sound.isMuted());
  const lastNotifIdRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    const n = room.lastNotification;
    if (!n || n.id === lastNotifIdRef.current) return;
    lastNotifIdRef.current = n.id;

    if (n.kind === 'success') {
      sound.correct();
      confetti({ particleCount: 90, spread: 80, origin: { y: 0.6 } });
    } else if (n.kind === 'error' || n.kind === 'rebound') {
      sound.wrong();
    } else if (n.kind === 'battle') {
      sound.battle();
      if (n.title.includes('GANA LA BATALLA')) {
        confetti({ particleCount: 130, spread: 100, origin: { y: 0.55 } });
      }
    }
  }, [room.lastNotification]);

  const sortedTeams = React.useMemo(
    () => [...room.teams].sort((a, b) => b.score - a.score),
    [room.teams]
  );

  const toggleMute = () => {
    const next = !muted;
    sound.setMuted(next);
    setMuted(next);
  };

  return (
    <div className="min-h-dvh flex flex-col p-4 sm:p-6 max-w-7xl mx-auto">
      {/* Top TV Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 mb-5 rounded-2xl border border-slate-800 bg-slate-900/90 px-5 py-3 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
            <Tv className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-white">{room.name}</h1>
            <div className="text-xs text-slate-400 flex items-center gap-2">
              <span>Únete con el código:</span>
              <span className="font-mono font-black text-base text-indigo-300 tracking-widest">
                {room.playerCode}
              </span>
            </div>
          </div>
        </div>

        {/* Live Team Score Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {sortedTeams.map((t, i) => (
            <div
              key={t.id}
              className="flex items-center gap-2 rounded-xl border px-3 py-1.5"
              style={{
                borderColor: `${t.color}88`,
                backgroundColor: `${t.color}20`,
              }}
            >
              <span className="text-base">{t.emoji}</span>
              <span className="text-xs sm:text-sm font-extrabold text-white">{t.name}</span>
              <span className="font-mono text-sm sm:text-base font-black text-amber-300">
                {t.score}
              </span>
              {i === 0 && t.score > 0 && <span className="text-xs">👑</span>}
            </div>
          ))}

          <button
            type="button"
            onClick={toggleMute}
            className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-300 hover:text-white cursor-pointer"
          >
            {muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-400 hover:text-rose-300 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main TV Stage */}
      <main className="flex-1 flex flex-col justify-center">
        {room.phase === 'lobby' ? (
          <div className="rounded-3xl border border-indigo-400/30 bg-slate-900/90 p-8 text-center shadow-2xl space-y-6">
            <div>
              <div className="text-sm font-black uppercase tracking-widest text-indigo-300">
                SALA DE ESPERA — ÚNETE DESDE TU MÓVIL
              </div>
              <div className="mt-2 font-mono text-6xl sm:text-7xl font-black tracking-widest text-white drop-shadow-[0_0_30px_rgba(99,102,241,0.5)]">
                {room.playerCode}
              </div>
            </div>

            {room.players.some((p) => !p.teamId) && (
              <div className="rounded-2xl border border-amber-400/50 bg-amber-500/10 p-4 text-left space-y-2">
                <div className="text-sm font-black uppercase tracking-wider text-amber-300">
                  🎲 Sorteo aleatorio al iniciar — Jugadores conectados ({room.players.filter((p) => !p.teamId).length})
                </div>
                <div className="flex flex-wrap gap-2">
                  {room.players
                    .filter((p) => !p.teamId)
                    .map((p) => (
                      <span
                        key={p.id}
                        className="rounded-xl bg-slate-950/90 border border-amber-400/30 px-3 py-1.5 text-base font-bold text-white"
                      >
                        {p.name}
                      </span>
                    ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4">
              {room.teams.map((t) => {
                const members = room.players.filter((p) => p.teamId === t.id);
                return (
                  <div
                    key={t.id}
                    className="rounded-2xl border-2 p-4 text-left"
                    style={{ borderColor: `${t.color}88`, backgroundColor: `${t.color}18` }}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-lg font-black text-white">
                        {t.emoji} {t.name}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-300">
                        <Users className="h-3.5 w-3.5" /> {members.length}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {members.map((m) => (
                        <span
                          key={m.id}
                          className="rounded-lg bg-slate-950/80 border border-white/10 px-2.5 py-1 text-sm font-bold text-white"
                        >
                          {m.name}
                        </span>
                      ))}
                      {members.length === 0 && (
                        <span className="text-sm text-slate-500 italic">Esperando jugadores...</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : room.phase === 'card_active' && room.activeCard ? (
          <CardModal room={room} serverOffsetMs={serverOffsetMs} role="display" />
        ) : (
          <div className="space-y-4">
            {room.phase === 'selecting_card' && room.selector?.battleModeArmed && (
              <div className="flex items-center justify-center gap-2 rounded-2xl border-2 border-orange-500 bg-orange-600/20 py-3 px-5 text-lg font-black text-orange-200 animate-battle-pulse">
                <Swords className="h-6 w-6 text-orange-400" />
                <span>¡BATALLA DECLARADA! Seleccionando tarjeta en juego...</span>
              </div>
            )}
            <GameBoard
              room={room}
              canSelect={false}
              onSelectCard={() => {}}
            />
          </div>
        )}
      </main>

      <BuzzOverlay room={room} serverOffsetMs={serverOffsetMs} role="display" />
      <LeaderboardModal room={room} />
    </div>
  );
};
