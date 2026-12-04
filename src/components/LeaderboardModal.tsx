import React from 'react';
import { Trophy, Swords, CheckCircle2, Users, X } from 'lucide-react';
import { RoomState } from '../types';

interface LeaderboardContentProps {
  room: RoomState;
  highlightTeamId?: string;
}

export const LeaderboardContent: React.FC<LeaderboardContentProps> = ({
  room,
  highlightTeamId,
}) => {
  const sortedTeams = React.useMemo(
    () =>
      [...room.teams].sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return b.cardsWon - a.cardsWon;
      }),
    [room.teams]
  );

  const maxScore = Math.max(100, ...sortedTeams.map((t) => Math.max(0, t.score)));

  const medals = ['🥇', '🥈', '🥉'];

  return (
    <div className="space-y-3">
      {sortedTeams.map((team, idx) => {
        const players = room.players.filter((p) => p.teamId === team.id);
        const onlineCount = players.filter((p) => p.connected).length;
        const pct = Math.max(4, Math.min(100, Math.round((Math.max(0, team.score) / maxScore) * 100)));
        const isMine = team.id === highlightTeamId;

        return (
          <div
            key={team.id}
            className={`relative overflow-hidden rounded-2xl border p-4 transition-all ${
              idx === 0
                ? 'border-amber-400/60 bg-gradient-to-r from-amber-500/15 via-slate-900 to-slate-900 shadow-lg shadow-amber-500/10'
                : isMine
                  ? 'border-indigo-400/60 bg-indigo-950/40'
                  : 'border-slate-800 bg-slate-900/80'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 text-center text-2xl font-black shrink-0">
                  {idx < 3 ? medals[idx] : <span className="text-base text-slate-500">#{idx + 1}</span>}
                </div>
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-2xl shadow"
                  style={{
                    backgroundColor: `${team.color}28`,
                    border: `2px solid ${team.color}`,
                  }}
                >
                  {team.emoji}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-base sm:text-lg text-white truncate">
                      {team.name}
                    </span>
                    {isMine && (
                      <span className="rounded-full bg-indigo-500/30 border border-indigo-400/50 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-200">
                        Tu equipo
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3 w-3" />
                      {onlineCount}/{players.length}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                      {team.cardsWon} tarjetas
                    </span>
                    {(team.battlesWon > 0 || team.battlesLost > 0) && (
                      <span className="inline-flex items-center gap-1 text-orange-300">
                        <Swords className="h-3 w-3" />
                        {team.battlesWon}G / {team.battlesLost}P
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div
                  className={`text-2xl sm:text-3xl font-black tabular-nums ${
                    team.score < 0 ? 'text-rose-400' : idx === 0 ? 'text-amber-300' : 'text-white'
                  }`}
                >
                  {team.score}
                </div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  puntos
                </div>
              </div>
            </div>

            {/* Score Bar */}
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{
                  width: `${pct}%`,
                  backgroundColor: team.color,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface LeaderboardModalProps {
  room: RoomState;
  highlightTeamId?: string;
  isAdmin?: boolean;
  onClose?: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  room,
  highlightTeamId,
  isAdmin = false,
  onClose,
}) => {
  if (!room.showLeaderboardOverlay) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/90 backdrop-blur-md p-4 overflow-y-auto">
      <div className="animate-pop-in w-full max-w-2xl rounded-3xl border border-amber-400/40 bg-slate-900/95 p-5 sm:p-7 shadow-2xl my-auto">
        <div className="flex items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-300">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-white">
                {room.phase === 'finished' ? '🏆 PODIO FINAL' : 'CLASIFICACIÓN GENERAL'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-400">{room.name}</p>
            </div>
          </div>
          {isAdmin && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 px-3.5 py-2 text-xs sm:text-sm font-bold text-white transition cursor-pointer"
            >
              <X className="h-4 w-4" />
              Ocultar a todos
            </button>
          )}
        </div>

        <LeaderboardContent room={room} highlightTeamId={highlightTeamId} />
      </div>
    </div>
  );
};
