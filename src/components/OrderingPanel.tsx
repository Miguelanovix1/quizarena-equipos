import React from 'react';
import {
  ArrowUp,
  ArrowDown,
  CheckCircle2,
  GripVertical,
  Trophy,
  RotateCcw,
  Users,
  Sparkles,
  Lock,
} from 'lucide-react';
import { OrderingConfig, OrderingItem, OrderingSubmission, Team } from '../types';

interface OrderingPanelProps {
  config: OrderingConfig;
  teams: Team[];
  submissions: Record<string, OrderingSubmission>;
  canSubmit: boolean;
  myTeamId?: string;
  isAdmin: boolean;
  showSolution: boolean;
  onSubmitOrder?: (orderedIds: string[]) => void;
  onClearSubmission?: (teamId: string) => void;
}

function formatItemVal(val: number | null, unit?: string): string {
  if (val === null || val === undefined) return '';
  const formatted = Number.isInteger(val)
    ? val.toLocaleString('es-ES')
    : val.toLocaleString('es-ES', { maximumFractionDigits: 2 });
  const u = unit?.trim() || '';
  if (!u) return formatted;
  if (u === '$' || u === '€' || u === '%') return `${formatted}${u}`;
  return `${formatted} ${u}`;
}

export const OrderingPanel: React.FC<OrderingPanelProps> = ({
  config,
  teams,
  submissions,
  canSubmit,
  myTeamId,
  isAdmin,
  showSolution,
  onSubmitOrder,
  onClearSubmission,
}) => {
  const [draftIds, setDraftIds] = React.useState<string[]>(() =>
    config.items.map((it) => it.id)
  );
  const [dragIdx, setDragIdx] = React.useState<number | null>(null);

  const itemById = React.useMemo(() => {
    const map = new Map<string, OrderingItem>();
    for (const it of config.items) map.set(it.id, it);
    return map;
  }, [config.items]);

  const myTeam = myTeamId ? teams.find((t) => t.id === myTeamId) : undefined;
  const mySubmission = myTeamId ? submissions[myTeamId] : undefined;

  // Reset draft only when the set of item IDs changes (new card opened)
  const itemSetKey = React.useMemo(
    () => [...config.items.map((i) => i.id)].sort().join('|'),
    [config.items]
  );

  React.useEffect(() => {
    setDraftIds(config.items.map((it) => it.id));
  }, [itemSetKey]);

  const moveItem = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= draftIds.length || fromIdx === toIdx) return;
    setDraftIds((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const correctSortedItems = React.useMemo(() => {
    const copy = [...config.items];
    copy.sort((a, b) => {
      const va = Number(a.value ?? 0);
      const vb = Number(b.value ?? 0);
      return config.direction === 'desc' ? vb - va : va - vb;
    });
    return copy;
  }, [config.items, config.direction]);

  const interactive = canSubmit && !mySubmission && !showSolution && !isAdmin;
  const submittedList = Object.values(submissions);

  const rankedSubmissions = React.useMemo(
    () =>
      [...submittedList].sort((a, b) => {
        if ((b.accuracy ?? 0) !== (a.accuracy ?? 0)) return (b.accuracy ?? 0) - (a.accuracy ?? 0);
        if ((b.exactMatches ?? 0) !== (a.exactMatches ?? 0)) {
          return (b.exactMatches ?? 0) - (a.exactMatches ?? 0);
        }
        return a.submittedAt - b.submittedAt;
      }),
    [submittedList]
  );

  return (
    <div className="space-y-4">
      {/* Direction Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-violet-400/40 bg-violet-500/15 px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-violet-100">
          {config.direction === 'asc' ? (
            <>
              <ArrowUp className="h-4 w-4 text-emerald-300 shrink-0" />
              <span>Ordena de MENOR a MAYOR (1º el más bajo → último el más alto)</span>
            </>
          ) : (
            <>
              <ArrowDown className="h-4 w-4 text-amber-300 shrink-0" />
              <span>Ordena de MAYOR a MENOR (1º el más alto → último el más bajo)</span>
            </>
          )}
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/80 border border-slate-700 px-2.5 py-0.5 text-[11px] font-bold text-slate-300">
          <Users className="h-3 w-3 text-indigo-400" />
          {submittedList.length}/{teams.length} equipos enviados
        </span>
      </div>

      {/* PLAYER INTERACTIVE REORDERABLE LIST */}
      {interactive && (
        <div className="space-y-2">
          {draftIds.map((id, idx) => {
            const item = itemById.get(id);
            if (!item) return null;
            return (
              <div
                key={id}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx !== null && dragIdx !== idx) {
                    moveItem(dragIdx, idx);
                  }
                  setDragIdx(null);
                }}
                onDragEnd={() => setDragIdx(null)}
                className={`flex items-center justify-between gap-2.5 rounded-2xl border-2 px-3.5 py-3 transition ${
                  dragIdx === idx
                    ? 'border-indigo-400 bg-indigo-950/60 scale-[1.01]'
                    : 'border-slate-700 bg-slate-900/90 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <GripVertical className="hidden sm:block h-4 w-4 text-slate-500 shrink-0 cursor-grab" />
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600/30 border border-indigo-400/40 text-xs font-black text-indigo-200">
                    {idx + 1}º
                  </span>
                  <span className="font-extrabold text-sm sm:text-base text-white truncate">
                    {item.name}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveItem(idx, idx - 1)}
                    className="rounded-xl border border-slate-700 bg-slate-800 hover:bg-indigo-600 disabled:opacity-30 p-2 text-white transition cursor-pointer"
                    title="Subir posición"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === draftIds.length - 1}
                    onClick={() => moveItem(idx, idx + 1)}
                    className="rounded-xl border border-slate-700 bg-slate-800 hover:bg-indigo-600 disabled:opacity-30 p-2 text-white transition cursor-pointer"
                    title="Bajar posición"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={() => onSubmitOrder?.(draftIds)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 px-6 py-3 text-sm sm:text-base font-black text-slate-950 shadow-lg active:scale-95 transition cursor-pointer"
            >
              <CheckCircle2 className="h-5 w-5" />
              Confirmar Orden de {myTeam?.emoji} {myTeam?.name}
            </button>
          </div>
        </div>
      )}

      {/* PLAYER SUBMITTED WAITING VIEW (before reveal) */}
      {!isAdmin && mySubmission && !showSolution && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2.5">
          <div className="text-sm font-black text-emerald-200 flex items-center gap-2">
            <Sparkles className="h-4 w-4" />
            <span>
              ¡Orden de {myTeam?.emoji} {myTeam?.name} enviado por {mySubmission.playerName}!
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {mySubmission.orderedIds.map((id, i) => (
              <span
                key={id}
                className="rounded-lg border border-emerald-400/30 bg-slate-950/70 px-2.5 py-1 text-xs font-bold text-slate-200"
              >
                <strong className="text-emerald-300">{i + 1}º</strong> {itemById.get(id)?.name}
              </span>
            ))}
          </div>
          <p className="text-xs text-emerald-200/80">
            Esperando a que los demás equipos terminen y el administrador revele la solución...
          </p>
        </div>
      )}

      {/* READ-ONLY LOCKED NOTICE (e.g. Display TV or non-battle team before reveal) */}
      {!isAdmin && !interactive && !mySubmission && !showSolution && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {config.items.map((it) => (
              <div
                key={it.id}
                className="rounded-xl border border-slate-800 bg-slate-900/80 px-3.5 py-2.5 text-sm font-bold text-slate-200 text-center"
              >
                {it.name}
              </div>
            ))}
          </div>
          <div className="flex items-center justify-center gap-1.5 text-xs text-slate-400 pt-1">
            <Lock className="h-3.5 w-3.5" />
            <span>Equipos ordenando las tarjetas en sus dispositivos...</span>
          </div>
        </div>
      )}

      {/* OFFICIAL CORRECT ORDER (visible to Admin always, and to ALL once revealed) */}
      {(isAdmin || showSolution) && (
        <div
          className={`rounded-2xl border p-4 space-y-2.5 ${
            showSolution
              ? 'border-emerald-400/60 bg-emerald-950/35'
              : 'border-dashed border-indigo-400/40 bg-indigo-950/30'
          }`}
        >
          <div className="text-xs font-black uppercase tracking-wider text-emerald-300">
            {showSolution
              ? '✅ Orden Oficial Correcto (Visible a todos)'
              : '🔒 Orden Oficial Correcto (Solo Admin hasta revelar)'}
          </div>
          <div className="space-y-1.5">
            {correctSortedItems.map((it, idx) => (
              <div
                key={it.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/70 px-3.5 py-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-xs font-black text-emerald-300">
                    {idx + 1}º
                  </span>
                  <span className="font-bold text-sm text-white truncate">{it.name}</span>
                </div>
                <span className="shrink-0 font-mono text-sm font-black text-amber-300">
                  {formatItemVal(it.value, config.unit)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TEAMS RANKING / COMPARISON (visible to Admin live, and to ALL once revealed) */}
      {(isAdmin || showSolution) && rankedSubmissions.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Trophy className="h-4 w-4 text-amber-400" />
            <span>
              {showSolution
                ? 'Resultados de los Equipos'
                : '🔒 Resultados en directo (Solo Admin hasta revelar)'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {rankedSubmissions.map((sub, rankIdx) => {
              const t = teams.find((tm) => tm.id === sub.teamId);
              const acc = sub.accuracy ?? 0;
              const exact = sub.exactMatches ?? 0;
              const medals = ['🥇', '🥈', '🥉'];
              return (
                <div
                  key={sub.teamId}
                  className={`rounded-2xl border p-3.5 space-y-2 ${
                    sub.isPerfect
                      ? 'border-emerald-400/70 bg-emerald-950/40'
                      : rankIdx === 0
                        ? 'border-amber-400/60 bg-amber-950/25'
                        : 'border-slate-800 bg-slate-900/90'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-lg shrink-0">
                        {rankIdx < 3 ? medals[rankIdx] : `#${rankIdx + 1}`}
                      </span>
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-base"
                        style={{
                          backgroundColor: `${t?.color ?? '#6366f1'}33`,
                          border: `1.5px solid ${t?.color ?? '#6366f1'}`,
                        }}
                      >
                        {t?.emoji ?? '⭐'}
                      </span>
                      <div className="min-w-0">
                        <div className="font-extrabold text-sm text-white truncate">
                          {t?.name ?? 'Equipo'}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {sub.playerName} · {exact}/{config.items.length} exactos
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div
                          className={`text-xl font-black tabular-nums ${
                            sub.isPerfect ? 'text-emerald-300' : 'text-amber-300'
                          }`}
                        >
                          {acc}%
                        </div>
                        {sub.isPerfect && (
                          <div className="text-[10px] font-black uppercase text-emerald-400">
                            ¡PERFECTO!
                          </div>
                        )}
                      </div>

                      {isAdmin && onClearSubmission && (
                        <button
                          type="button"
                          onClick={() => onClearSubmission(sub.teamId)}
                          title="Borrar envío para que repitan"
                          className="rounded-lg bg-slate-800 hover:bg-slate-700 p-1.5 text-slate-300 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Submitted sequence mini-pills */}
                  <div className="flex flex-wrap gap-1">
                    {sub.orderedIds.map((id, pos) => {
                      const chosenItem = itemById.get(id);
                      const rightItem = correctSortedItems[pos];
                      const isMatch =
                        id === rightItem?.id ||
                        (chosenItem?.value !== null &&
                          rightItem?.value !== null &&
                          chosenItem?.value === rightItem?.value);
                      return (
                        <span
                          key={id}
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                            isMatch
                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                              : 'border-slate-700 bg-slate-950/70 text-slate-400'
                          }`}
                        >
                          {pos + 1}º {chosenItem?.name}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
