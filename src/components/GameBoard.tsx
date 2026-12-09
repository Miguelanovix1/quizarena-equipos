import React from 'react';
import { Lock, Swords, CheckCircle2, XCircle, Sparkles, RotateCcw } from 'lucide-react';
import { Card, Category, RoomState, Team } from '../types';

interface GameBoardProps {
  room: RoomState;
  canSelect: boolean;
  isAdmin?: boolean;
  battleArmed?: boolean;
  onSelectCard: (categoryId: string, card: Card) => void;
  onResetCard?: (categoryId: string, card: Card) => void;
}

const CARD_TYPE_LABELS: Record<Card['type'], string> = {
  question: 'Pregunta',
  riddle: 'Acertijo',
  challenge: 'Miniprueba',
  speed: 'Rapidez',
  creative: 'Creativo',
  metric: 'Métrica',
  multiple_choice: 'Opciones',
  ordering: 'Ordenar',
};

export const GameBoard: React.FC<GameBoardProps> = ({
  room,
  canSelect,
  isAdmin = false,
  battleArmed = false,
  onSelectCard,
  onResetCard,
}) => {
  const teamById = React.useMemo(() => {
    const map = new Map<string, Team>();
    for (const t of room.teams) map.set(t.id, t);
    return map;
  }, [room.teams]);

  const maxRows = React.useMemo(
    () => Math.max(0, ...room.categories.map((c) => c.cards.length)),
    [room.categories]
  );

  const locked = !canSelect && !isAdmin;

  return (
    <div className="w-full">
      {/* Status Banner above board */}
      {!isAdmin && (
        <div
          className={`mb-3 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-all ${
            canSelect
              ? battleArmed
                ? 'border-orange-500/70 bg-gradient-to-r from-orange-600/25 via-red-600/25 to-orange-600/25 text-orange-200 animate-battle-pulse'
                : 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200 shadow-lg shadow-emerald-500/10'
              : 'border-slate-700/70 bg-slate-900/70 text-slate-400'
          }`}
        >
          <div className="flex items-center gap-2">
            {canSelect ? (
              battleArmed ? (
                <>
                  <Swords className="h-4 w-4 shrink-0 text-orange-400" />
                  <span>¡MODO BATALLA ACTIVO! Pulsa una tarjeta para iniciar el duelo</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>¡TABLERO DESBLOQUEADO! Elige una tarjeta disponible</span>
                </>
              )
            ) : (
              <>
                <Lock className="h-4 w-4 shrink-0 text-slate-500" />
                <span>
                  {room.phase === 'selecting_card' && room.selector
                    ? `Eligiendo tarjeta: ${teamById.get(room.selector.teamId)?.emoji ?? ''} ${teamById.get(room.selector.teamId)?.name ?? 'otro equipo'}...`
                    : 'Tablero bloqueado — Esperando al administrador'}
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Responsive Board Container */}
      <div className="overflow-x-auto pb-2 -mx-1 px-1">
        <div
          className="grid gap-2.5 sm:gap-3"
          style={{
            gridTemplateColumns: `repeat(${Math.max(1, room.categories.length)}, minmax(126px, 1fr))`,
          }}
        >
          {room.categories.map((cat: Category) => (
            <div key={cat.id} className="flex flex-col gap-2 sm:gap-2.5">
              {/* Category Header */}
              <div
                className="relative overflow-hidden rounded-xl border border-white/15 px-2.5 py-3 text-center shadow-lg"
                style={{
                  background: `linear-gradient(145deg, ${cat.color}dd, ${cat.color}66)`,
                }}
              >
                <div className="text-xl sm:text-2xl leading-none mb-1">{cat.icon}</div>
                <div className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-white drop-shadow line-clamp-2 min-h-[2rem] flex items-center justify-center">
                  {cat.name}
                </div>
              </div>

              {/* Cards Column */}
              {Array.from({ length: maxRows }).map((_, rowIdx) => {
                const card = cat.cards[rowIdx];
                if (!card) {
                  return (
                    <div
                      key={`empty-${cat.id}-${rowIdx}`}
                      className="h-20 sm:h-24 rounded-xl border border-dashed border-slate-800/60 bg-slate-900/20"
                    />
                  );
                }

                const isHidden = card.status === 'hidden';
                const isActive = card.status === 'active';
                const isCompleted = card.status === 'completed';
                const isFailed = card.status === 'failed';
                const winnerTeam = card.wonByTeamId ? teamById.get(card.wonByTeamId) : null;
                const clickable = isHidden && (canSelect || isAdmin);

                return (
                  <div key={card.id} className="relative group">
                    <button
                      type="button"
                      disabled={!clickable}
                      onClick={() => clickable && onSelectCard(cat.id, card)}
                      className={`w-full h-20 sm:h-24 rounded-xl border p-2 flex flex-col items-center justify-center transition-all duration-200 relative overflow-hidden ${
                        isHidden
                          ? clickable
                            ? battleArmed
                              ? 'border-orange-400/80 bg-gradient-to-br from-orange-950/90 via-red-950/80 to-slate-900 text-orange-100 hover:scale-[1.03] hover:border-orange-300 active:scale-95 cursor-pointer shadow-lg shadow-orange-500/20'
                              : 'border-indigo-400/50 bg-gradient-to-br from-slate-800/95 via-slate-900 to-indigo-950/90 text-white hover:scale-[1.03] hover:border-indigo-300 hover:shadow-lg hover:shadow-indigo-500/25 active:scale-95 cursor-pointer'
                            : 'border-slate-800 bg-slate-900/75 text-slate-400 cursor-not-allowed'
                          : isActive
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200 ring-2 ring-amber-400/60 animate-pulse cursor-default'
                            : isCompleted
                              ? 'border-white/15 text-white cursor-default opacity-85'
                              : 'border-slate-800/80 bg-slate-950/80 text-slate-600 cursor-default'
                      }`}
                      style={
                        isCompleted && winnerTeam
                          ? {
                              background: `linear-gradient(135deg, ${winnerTeam.color}44, #0f172a 85%)`,
                              borderColor: `${winnerTeam.color}88`,
                            }
                          : undefined
                      }
                    >
                      {isHidden && (
                        <>
                          <div className="flex items-center gap-1">
                            {battleArmed && clickable && (
                              <Swords className="h-4 w-4 text-orange-400" />
                            )}
                            <span
                              className={`text-2xl sm:text-3xl font-black tracking-tight ${
                                clickable
                                  ? battleArmed
                                    ? 'text-orange-300'
                                    : 'text-amber-300 drop-shadow-[0_2px_8px_rgba(251,191,36,0.35)]'
                                  : 'text-slate-500'
                              }`}
                            >
                              {card.points}
                            </span>
                          </div>
                          <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            {CARD_TYPE_LABELS[card.type]}
                          </span>
                          {locked && (
                            <Lock className="absolute top-1.5 right-1.5 h-3 w-3 text-slate-600" />
                          )}
                          {isAdmin && card.title && (
                            <span className="mt-0.5 max-w-full truncate text-[10px] text-indigo-300/80 px-1">
                              {card.title}
                            </span>
                          )}
                        </>
                      )}

                      {isActive && (
                        <div className="text-center">
                          <div className="text-xs font-black uppercase text-amber-300">EN JUEGO</div>
                          <div className="text-lg font-black text-white">{card.points}</div>
                        </div>
                      )}

                      {isCompleted && (
                        <div className="text-center px-1">
                          <div className="flex items-center justify-center gap-1 text-base leading-none">
                            <span>{winnerTeam?.emoji ?? '🏆'}</span>
                            {card.wasBattle && <Swords className="h-3.5 w-3.5 text-orange-400" />}
                          </div>
                          <div className="mt-1 text-[11px] font-bold text-white/90 truncate max-w-[105px]">
                            {winnerTeam?.name ?? 'Completada'}
                          </div>
                          <div className="flex items-center justify-center gap-1 text-[10px] font-bold text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            +{card.awardedPoints ?? card.points}
                          </div>
                        </div>
                      )}

                      {isFailed && (
                        <div className="text-center text-slate-500">
                          <XCircle className="h-5 w-5 mx-auto mb-0.5 opacity-60" />
                          <div className="text-[11px] font-bold line-through">{card.points}</div>
                        </div>
                      )}
                    </button>

                    {/* Admin restore button on completed/failed cards */}
                    {isAdmin && (isCompleted || isFailed) && onResetCard && (
                      <button
                        type="button"
                        title="Volver a ocultar tarjeta"
                        onClick={() => onResetCard(cat.id, card)}
                        className="absolute top-1 right-1 rounded-md bg-slate-900/90 p-1 text-slate-400 hover:text-white border border-slate-700 opacity-85 hover:opacity-100 transition"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
