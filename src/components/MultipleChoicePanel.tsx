import React from 'react';
import { CheckCircle2, XCircle, Lock, Sparkles } from 'lucide-react';
import { MultipleChoiceConfig, Team } from '../types';

interface MultipleChoicePanelProps {
  config: MultipleChoiceConfig;
  eliminatedIndices: number[];
  selectedIndex: number | null;
  lastResult: 'correct' | 'wrong' | null;
  lastTeam?: Team;
  answeringTeam?: Team;
  canAnswer: boolean;
  isAdmin: boolean;
  showSolution: boolean;
  onSelectOption?: (idx: number) => void;
}

const LETTERS = ['A', 'B', 'C', 'D'];
const LETTER_COLORS = [
  'bg-sky-500/25 text-sky-300 border-sky-400/50',
  'bg-purple-500/25 text-purple-300 border-purple-400/50',
  'bg-amber-500/25 text-amber-300 border-amber-400/50',
  'bg-pink-500/25 text-pink-300 border-pink-400/50',
];

export const MultipleChoicePanel: React.FC<MultipleChoicePanelProps> = ({
  config,
  eliminatedIndices,
  selectedIndex,
  lastResult,
  lastTeam,
  answeringTeam,
  canAnswer,
  isAdmin,
  showSolution,
  onSelectOption,
}) => {
  const remainingCount = 4 - eliminatedIndices.length;
  const isSolved = lastResult === 'correct';
  const adminCanTap = isAdmin && Boolean(answeringTeam) && !isSolved;
  const interactive = (canAnswer || adminCanTap) && !isSolved;

  return (
    <div className="space-y-3">
      {/* Status Banner */}
      {lastResult === 'correct' && lastTeam && (
        <div className="rounded-2xl border-2 border-emerald-400/70 bg-emerald-500/20 px-4 py-3 text-center text-sm sm:text-base font-black text-emerald-100 flex items-center justify-center gap-2">
          <Sparkles className="h-5 w-5 text-emerald-300 shrink-0" />
          <span>
            ¡CORRECTO! {lastTeam.emoji} {lastTeam.name} acertó la opción{' '}
            {selectedIndex !== null ? LETTERS[selectedIndex] : ''}
          </span>
        </div>
      )}

      {lastResult === 'wrong' && lastTeam && (
        <div className="rounded-2xl border-2 border-rose-500/70 bg-rose-500/20 px-4 py-3 text-center space-y-1">
          <div className="text-sm sm:text-base font-black text-rose-100 flex items-center justify-center gap-2">
            <XCircle className="h-5 w-5 text-rose-300 shrink-0" />
            <span>
              ¡FALLO! {lastTeam.emoji} {lastTeam.name} eligió la opción{' '}
              {selectedIndex !== null ? LETTERS[selectedIndex] : ''}
            </span>
          </div>
          <div className="text-xs font-semibold text-rose-200/90">
            {remainingCount >= 2
              ? `Opción tachada · Quedan ${remainingCount} opciones (${Math.round(100 / remainingCount)}% prob.) — El administrador puede lanzar rebote.`
              : '🔒 Solo queda 1 opción disponible — Ya no se pueden hacer más rebotes.'}
          </div>
        </div>
      )}

      {/* 4 Options Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {config.options.map((text, idx) => {
          const isEliminated = eliminatedIndices.includes(idx);
          const isRealCorrect = config.correctIndex === idx;
          const showAsCorrect = isRealCorrect && (showSolution || isSolved);
          const showAdminHint = isAdmin && isRealCorrect && !showAsCorrect;
          const clickable = interactive && !isEliminated;

          return (
            <button
              key={idx}
              type="button"
              disabled={!clickable}
              onClick={() => clickable && onSelectOption?.(idx)}
              className={`relative flex items-center gap-3 rounded-2xl border-2 p-3.5 text-left transition-all ${
                showAsCorrect
                  ? 'border-emerald-400 bg-emerald-500/20 text-white shadow-lg shadow-emerald-500/20'
                  : isEliminated
                    ? 'border-rose-500/40 bg-rose-950/35 text-slate-500 opacity-70 cursor-not-allowed'
                    : clickable
                      ? 'border-slate-700 bg-slate-900/90 hover:border-indigo-400 hover:bg-indigo-950/50 active:scale-[0.98] text-white cursor-pointer shadow'
                      : 'border-slate-800 bg-slate-900/70 text-slate-300 cursor-default'
              }`}
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-base font-black ${
                  showAsCorrect
                    ? 'border-emerald-300 bg-emerald-500 text-slate-950'
                    : isEliminated
                      ? 'border-rose-500/50 bg-rose-950 text-rose-400 line-through'
                      : LETTER_COLORS[idx]
                }`}
              >
                {LETTERS[idx]}
              </span>

              <div className="flex-1 min-w-0">
                <div
                  className={`text-sm sm:text-base font-bold leading-snug ${
                    isEliminated ? 'line-through text-rose-300/60' : ''
                  }`}
                >
                  {text}
                </div>
                {showAdminHint && (
                  <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-0.5 text-[10px] font-black uppercase text-emerald-300">
                    🔒 Correcta (Solo Admin)
                  </span>
                )}
              </div>

              {showAsCorrect && (
                <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-400" />
              )}
              {isEliminated && (
                <XCircle className="h-5 w-5 shrink-0 text-rose-400" />
              )}
            </button>
          );
        })}
      </div>

      {/* Helper footer for players */}
      {!isAdmin && !isSolved && (
        <div className="flex items-center justify-between gap-2 text-xs text-slate-400 px-1">
          {canAnswer ? (
            <span className="font-bold text-indigo-300">
              👆 Toca una opción disponible para responder por tu equipo
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5" />
              {answeringTeam
                ? `Responde ${answeringTeam.emoji} ${answeringTeam.name}`
                : 'Esperando turno o rebote del administrador'}
            </span>
          )}
          <span className="font-mono font-bold text-slate-300">
            {remainingCount}/4 opciones
          </span>
        </div>
      )}
    </div>
  );
};
