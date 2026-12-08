import React from 'react';
import { Trash2, CheckCircle2, Sparkles, TrendingUp, RotateCcw, Lock } from 'lucide-react';
import { MetricConfig, MetricSubmission, Team } from '../types';

export function formatMetricValue(val: number, unit = ''): string {
  const abs = Math.abs(val);
  let numStr: string;
  if (abs >= 1_000_000_000) {
    numStr = `${+(val / 1_000_000_000).toFixed(1)}B`;
  } else if (abs >= 1_000_000) {
    numStr = `${+(val / 1_000_000).toFixed(1)}M`;
  } else if (abs >= 10_000) {
    numStr = `${+(val / 1_000).toFixed(1)}k`;
  } else if (Number.isInteger(val)) {
    numStr = String(val);
  } else {
    numStr = String(+val.toFixed(1));
  }
  const u = unit.trim();
  if (!u) return numStr;
  if (u === '$' || u === '€' || u === '£') return `${numStr}${u}`;
  return `${numStr} ${u}`;
}

function computeClientBounds(config: MetricConfig): { yMin: number; yMax: number } {
  if (
    typeof config.yMin === 'number' &&
    typeof config.yMax === 'number' &&
    config.yMax > config.yMin
  ) {
    return { yMin: config.yMin, yMax: config.yMax };
  }
  const vals = config.points
    .map((p) => p.value)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const rawMin = vals.length > 0 ? Math.min(...vals) : 0;
  const rawMax = vals.length > 0 ? Math.max(...vals) : 100;
  const span = rawMax - rawMin || Math.max(10, Math.abs(rawMax) * 0.5, 10);
  let autoMin = rawMin >= 0 ? Math.max(0, rawMin - span * 0.12) : rawMin - span * 0.15;
  let autoMax = rawMax + span * 0.22;
  const niceStep = Math.pow(10, Math.floor(Math.log10(Math.max(1, autoMax - autoMin)))) / 2;
  if (niceStep > 0 && Number.isFinite(niceStep)) {
    autoMin = rawMin >= 0 && autoMin < niceStep ? 0 : Math.floor(autoMin / niceStep) * niceStep;
    autoMax = Math.ceil(autoMax / niceStep) * niceStep;
  }
  const yMin = config.yMin !== null && config.yMin !== undefined ? config.yMin : autoMin;
  const yMax = config.yMax !== null && config.yMax !== undefined ? config.yMax : autoMax;
  return yMax > yMin ? { yMin, yMax } : { yMin, yMax: yMin + 100 };
}

interface MetricChartProps {
  config: MetricConfig;
  teams?: Team[];
  submissions?: Record<string, MetricSubmission>;
  canDraw?: boolean;
  myTeamId?: string;
  showSolution?: boolean;
  isAdmin?: boolean;
  previewOnly?: boolean;
  onSubmit?: (values: number[]) => void;
  onClearSubmission?: (teamId: string) => void;
}

const SVG_W = 640;
const SVG_H = 300;
const PAD_L = 56;
const PAD_R = 24;
const PAD_T = 24;
const PAD_B = 42;
const PLOT_W = SVG_W - PAD_L - PAD_R;
const PLOT_H = SVG_H - PAD_T - PAD_B;

export const MetricChart: React.FC<MetricChartProps> = ({
  config,
  teams = [],
  submissions = {},
  canDraw = false,
  myTeamId,
  showSolution = false,
  isAdmin = false,
  previewOnly = false,
  onSubmit,
  onClearSubmission,
}) => {
  const totalPoints = config.points.length;
  const revealCount = Math.max(1, Math.min(totalPoints - 1, config.revealCount));
  const hiddenCount = Math.max(0, totalPoints - revealCount);
  const { yMin, yMax } = React.useMemo(() => computeClientBounds(config), [config]);
  const unit = config.unit || '';
  const threshold = config.passThreshold ?? 70;

  const myTeam = myTeamId ? teams.find((t) => t.id === myTeamId) : undefined;
  const mySubmission = myTeamId ? submissions[myTeamId] : undefined;

  // Draft values for indices [revealCount .. totalPoints - 1]
  const [draft, setDraft] = React.useState<(number | null)[]>(() =>
    Array.from({ length: hiddenCount }, () => null)
  );
  const [activeHover, setActiveHover] = React.useState<{ idx: number; val: number } | null>(null);
  const isPointerDownRef = React.useRef(false);
  const lastDrawnHiddenIdxRef = React.useRef<number | null>(null);
  const svgRef = React.useRef<SVGSVGElement | null>(null);

  // Reset draft whenever card config changes or submission is cleared
  const configKey = `${totalPoints}-${revealCount}-${config.points.map((p) => p.label).join('|')}`;
  React.useEffect(() => {
    setDraft(Array.from({ length: hiddenCount }, () => null));
    setActiveHover(null);
  }, [configKey, hiddenCount]);

  // If my team's submission was cleared by admin, clear draft too
  const prevSubmittedRef = React.useRef<boolean>(Boolean(mySubmission));
  React.useEffect(() => {
    if (prevSubmittedRef.current && !mySubmission) {
      setDraft(Array.from({ length: hiddenCount }, () => null));
    }
    prevSubmittedRef.current = Boolean(mySubmission);
  }, [mySubmission, hiddenCount]);

  if (totalPoints < 2) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4 text-center text-xs text-slate-400">
        Configura al menos 3 puntos para mostrar la gráfica.
      </div>
    );
  }

  const xAt = (idx: number): number => {
    if (totalPoints <= 1) return PAD_L;
    return PAD_L + (idx / (totalPoints - 1)) * PLOT_W;
  };

  const yAt = (val: number): number => {
    const clamped = Math.max(yMin, Math.min(yMax, val));
    const ratio = (clamped - yMin) / Math.max(1e-6, yMax - yMin);
    return PAD_T + (1 - ratio) * PLOT_H;
  };

  const valFromClientPoint = (clientX: number, clientY: number): { hiddenIdx: number; val: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const svgX = ((clientX - rect.left) / rect.width) * SVG_W;
    const svgY = ((clientY - rect.top) / rect.height) * SVG_H;

    // Nearest X index
    const rawIdx = Math.round(((svgX - PAD_L) / PLOT_W) * (totalPoints - 1));
    const clampedFullIdx = Math.max(revealCount, Math.min(totalPoints - 1, rawIdx));
    const hiddenIdx = clampedFullIdx - revealCount;

    // Y value
    const ratio = 1 - (svgY - PAD_T) / PLOT_H;
    const clampedRatio = Math.max(0, Math.min(1, ratio));
    const rawVal = yMin + clampedRatio * (yMax - yMin);
    // Round cleanly depending on scale
    const span = yMax - yMin;
    const decimals = span >= 50 ? 0 : span >= 5 ? 1 : 2;
    const rounded = Number(rawVal.toFixed(decimals));

    return { hiddenIdx, val: rounded };
  };

  const applyDrawPoint = (clientX: number, clientY: number) => {
    const hit = valFromClientPoint(clientX, clientY);
    if (!hit) return;
    setActiveHover({ idx: revealCount + hit.hiddenIdx, val: hit.val });

    setDraft((prev) => {
      const next = [...prev];
      const lastIdx = lastDrawnHiddenIdxRef.current;
      next[hit.hiddenIdx] = hit.val;

      // Smooth linear interpolation if finger swept fast across multiple columns
      if (lastIdx !== null && Math.abs(hit.hiddenIdx - lastIdx) > 1) {
        const startIdx = Math.min(lastIdx, hit.hiddenIdx);
        const endIdx = Math.max(lastIdx, hit.hiddenIdx);
        const startVal = next[startIdx];
        const endVal = next[endIdx];
        if (startVal !== null && endVal !== null) {
          for (let k = startIdx + 1; k < endIdx; k++) {
            const t = (k - startIdx) / (endIdx - startIdx);
            const interp = startVal + (endVal - startVal) * t;
            const span = yMax - yMin;
            const decimals = span >= 50 ? 0 : span >= 5 ? 1 : 2;
            next[k] = Number(interp.toFixed(decimals));
          }
        }
      }
      lastDrawnHiddenIdxRef.current = hit.hiddenIdx;
      return next;
    });
  };

  const interactiveDrawingAllowed = canDraw && !mySubmission && !showSolution && !previewOnly;

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactiveDrawingAllowed) return;
    // Only capture if pointer is in or near the drawable right zone
    const svg = svgRef.current;
    if (svg) {
      const rect = svg.getBoundingClientRect();
      const svgX = ((e.clientX - rect.left) / rect.width) * SVG_W;
      const splitX = xAt(revealCount - 1);
      if (svgX < splitX - 18) return;
    }
    e.preventDefault();
    (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
    isPointerDownRef.current = true;
    lastDrawnHiddenIdxRef.current = null;
    applyDrawPoint(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactiveDrawingAllowed || !isPointerDownRef.current) return;
    e.preventDefault();
    applyDrawPoint(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;
    lastDrawnHiddenIdxRef.current = null;
    try {
      (e.currentTarget as SVGSVGElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const drawnCount = draft.filter((v) => v !== null).length;
  const isDraftComplete = hiddenCount > 0 && drawnCount === hiddenCount;

  const handleClearDraft = () => {
    setDraft(Array.from({ length: hiddenCount }, () => null));
    setActiveHover(null);
  };

  const handleConfirm = () => {
    if (!isDraftComplete || !onSubmit) return;
    onSubmit(draft as number[]);
  };

  // Build SVG paths
  const anchorPoint = config.points[revealCount - 1];
  const anchorVal = Number(anchorPoint?.value ?? yMin);
  const splitX = xAt(revealCount - 1);

  // Known (visible) curve path
  const knownCoords = config.points
    .slice(0, revealCount)
    .map((pt, idx) => ({ x: xAt(idx), y: yAt(Number(pt.value ?? yMin)), val: Number(pt.value ?? yMin), idx }));
  const knownLineD = knownCoords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const knownAreaD =
    knownCoords.length > 0
      ? `${knownLineD} L ${knownCoords[knownCoords.length - 1].x.toFixed(1)} ${(PAD_T + PLOT_H).toFixed(1)} L ${knownCoords[0].x.toFixed(1)} ${(PAD_T + PLOT_H).toFixed(1)} Z`
      : '';

  // Real hidden curve (when showSolution or previewOnly)
  const hasRealHiddenValues = config.points
    .slice(revealCount)
    .every((p) => typeof p.value === 'number' && Number.isFinite(p.value));

  const realHiddenCoords =
    (showSolution || previewOnly) && hasRealHiddenValues
      ? [
          { x: splitX, y: yAt(anchorVal), val: anchorVal, idx: revealCount - 1 },
          ...config.points.slice(revealCount).map((pt, i) => ({
            x: xAt(revealCount + i),
            y: yAt(Number(pt.value)),
            val: Number(pt.value),
            idx: revealCount + i,
          })),
        ]
      : [];

  const realHiddenLineD = realHiddenCoords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  // Draft curve (currently being drawn by this player before submitting)
  const draftCoords: Array<{ x: number; y: number; val: number; idx: number }> = [];
  if (interactiveDrawingAllowed && drawnCount > 0) {
    draftCoords.push({ x: splitX, y: yAt(anchorVal), val: anchorVal, idx: revealCount - 1 });
    for (let i = 0; i < hiddenCount; i++) {
      const v = draft[i];
      if (v !== null) {
        draftCoords.push({ x: xAt(revealCount + i), y: yAt(v), val: v, idx: revealCount + i });
      }
    }
  }
  const draftLineD = draftCoords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  // Submitted lines to render on chart:
  // - Admin or showSolution: show ALL submitted teams' lines
  // - Player before showSolution: show ONLY their own team's submitted line (so rivals don't copy in battle/rebound!)
  const visibleSubmissions: MetricSubmission[] = Object.values(submissions).filter((sub) => {
    if (showSolution || isAdmin) return true;
    if (myTeamId && sub.teamId === myTeamId) return true;
    return false;
  });

  // Difference polygon when comparing 1 submitted line against real solution
  let diffAreaD = '';
  if (showSolution && realHiddenCoords.length > 1 && visibleSubmissions.length === 1) {
    const sub = visibleSubmissions[0];
    const subCoords = [
      { x: splitX, y: yAt(anchorVal) },
      ...sub.values.map((v, i) => ({ x: xAt(revealCount + i), y: yAt(v) })),
    ];
    if (subCoords.length === realHiddenCoords.length) {
      const forward = realHiddenCoords
        .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
        .join(' ');
      const backward = [...subCoords]
        .reverse()
        .map((c) => `L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
        .join(' ');
      diffAreaD = `${forward} ${backward} Z`;
    }
  }

  // Y grid ticks (5 ticks)
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const val = yMin + t * (yMax - yMin);
    return { val, y: yAt(val) };
  });

  // Thin out X labels if many points
  const xLabelStep = totalPoints > 12 ? 2 : 1;

  return (
    <div className="space-y-3">
      {/* Header Legend */}
      {!previewOnly && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-bold text-cyan-300">
              <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
              Datos reales conocidos
            </span>
            {showSolution && (
              <span className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                Gráfica Real Oficial
              </span>
            )}
            {visibleSubmissions.map((sub) => {
              const t = teams.find((tm) => tm.id === sub.teamId);
              return (
                <span
                  key={sub.teamId}
                  className="inline-flex items-center gap-1.5 font-bold text-white"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: t?.color ?? '#f59e0b' }}
                  />
                  {t?.emoji} {t?.name ?? 'Equipo'}
                </span>
              );
            })}
            {interactiveDrawingAllowed && (
              <span className="inline-flex items-center gap-1.5 font-bold text-amber-300">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400 animate-pulse" />
                Tu dibujo
              </span>
            )}
          </div>

          <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 font-bold text-slate-300">
            Objetivo: ≥ {threshold}% exactitud
          </span>
        </div>
      )}

      {/* Main SVG Interactive Chart */}
      <div
        className={`relative overflow-hidden rounded-2xl border bg-slate-950/90 p-2 sm:p-3 ${
          interactiveDrawingAllowed
            ? 'border-amber-400/50 shadow-lg shadow-amber-500/10'
            : showSolution
              ? 'border-emerald-400/50 shadow-lg shadow-emerald-500/10'
              : 'border-slate-800'
        }`}
      >
        {/* Live finger tooltip */}
        {activeHover && interactiveDrawingAllowed && (
          <div className="pointer-events-none absolute top-3 right-3 z-10 rounded-xl border border-amber-400/60 bg-slate-900/95 px-3 py-1 text-xs font-black text-amber-300 shadow-lg">
            {config.points[activeHover.idx]?.label}: {formatMetricValue(activeHover.val, unit)}
          </div>
        )}

        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className={`w-full h-auto select-none ${
            interactiveDrawingAllowed ? 'cursor-crosshair' : 'cursor-default'
          }`}
          style={{ touchAction: interactiveDrawingAllowed ? 'none' : 'auto' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <defs>
            <linearGradient id="qaKnownFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="qaDrawZone" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.10" />
              <stop offset="100%" stopColor="#a855f7" stopOpacity="0.08" />
            </linearGradient>
          </defs>

          {/* Drawable right-hand zone highlight */}
          <rect
            x={splitX}
            y={PAD_T}
            width={Math.max(0, PAD_L + PLOT_W - splitX)}
            height={PLOT_H}
            fill={interactiveDrawingAllowed ? 'url(#qaDrawZone)' : 'rgba(30, 41, 59, 0.25)'}
          />

          {/* Horizontal Y gridlines & labels */}
          {yTicks.map((tk, i) => (
            <g key={i}>
              <line
                x1={PAD_L}
                x2={PAD_L + PLOT_W}
                y1={tk.y}
                y2={tk.y}
                stroke="rgba(148,163,184,0.16)"
                strokeDasharray="4 4"
              />
              <text
                x={PAD_L - 8}
                y={tk.y + 4}
                textAnchor="end"
                fontSize="11"
                fontWeight="600"
                fill="#94a3b8"
              >
                {formatMetricValue(tk.val, unit)}
              </text>
            </g>
          ))}

          {/* Vertical subtle column guides for hidden points */}
          {config.points.slice(revealCount).map((_, i) => {
            const x = xAt(revealCount + i);
            return (
              <line
                key={`col-${i}`}
                x1={x}
                x2={x}
                y1={PAD_T}
                y2={PAD_T + PLOT_H}
                stroke="rgba(251,191,36,0.12)"
                strokeWidth="1"
              />
            );
          })}

          {/* Split line */}
          <line
            x1={splitX}
            x2={splitX}
            y1={PAD_T - 4}
            y2={PAD_T + PLOT_H}
            stroke="#fbbf24"
            strokeWidth="2"
            strokeDasharray="5 4"
          />
          {interactiveDrawingAllowed && (
            <text
              x={Math.min(SVG_W - 140, splitX + 8)}
              y={PAD_T + 14}
              fontSize="11"
              fontWeight="800"
              fill="#fcd34d"
            >
              ✏️ Dibuja aquí →
            </text>
          )}

          {/* X-axis labels */}
          {config.points.map((pt, idx) => {
            if (idx % xLabelStep !== 0 && idx !== totalPoints - 1 && idx !== revealCount - 1) {
              return null;
            }
            const x = xAt(idx);
            const isHidden = idx >= revealCount;
            return (
              <text
                key={`xl-${idx}`}
                x={x}
                y={SVG_H - 12}
                textAnchor="middle"
                fontSize="11"
                fontWeight={isHidden ? '700' : '600'}
                fill={isHidden ? '#fde68a' : '#cbd5e1'}
              >
                {pt.label}
              </text>
            );
          })}

          {/* Known area & line */}
          {knownAreaD && <path d={knownAreaD} fill="url(#qaKnownFill)" />}
          {knownLineD && (
            <path
              d={knownLineD}
              fill="none"
              stroke="#22d3ee"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {knownCoords.map((c) => (
            <circle
              key={`kpt-${c.idx}`}
              cx={c.x}
              cy={c.y}
              r={c.idx === revealCount - 1 ? 5.5 : 3.8}
              fill={c.idx === revealCount - 1 ? '#fbbf24' : '#22d3ee'}
              stroke="#0f172a"
              strokeWidth="2"
            />
          ))}

          {/* Translucent difference shading between Real and User line */}
          {diffAreaD && (
            <path d={diffAreaD} fill="rgba(16, 185, 129, 0.16)" />
          )}

          {/* Real Hidden Solution Curve */}
          {realHiddenLineD && (
            <>
              <path
                d={realHiddenLineD}
                fill="none"
                stroke="#10b981"
                strokeWidth="3.6"
                strokeDasharray={previewOnly ? '7 5' : undefined}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {realHiddenCoords.slice(1).map((c) => (
                <circle
                  key={`rpt-${c.idx}`}
                  cx={c.x}
                  cy={c.y}
                  r="4.5"
                  fill="#10b981"
                  stroke="#022c22"
                  strokeWidth="2"
                />
              ))}
            </>
          )}

          {/* Submitted Teams' Curves */}
          {visibleSubmissions.map((sub) => {
            const t = teams.find((tm) => tm.id === sub.teamId);
            const color = t?.color ?? '#f59e0b';
            const pts = [
              { x: splitX, y: yAt(anchorVal) },
              ...sub.values.map((v, i) => ({ x: xAt(revealCount + i), y: yAt(v) })),
            ];
            const d = pts
              .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
              .join(' ');
            return (
              <g key={`sub-${sub.teamId}`}>
                <path
                  d={d}
                  fill="none"
                  stroke={color}
                  strokeWidth="3.4"
                  strokeDasharray={showSolution ? '8 5' : undefined}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {pts.slice(1).map((c, i) => (
                  <circle
                    key={`sp-${sub.teamId}-${i}`}
                    cx={c.x}
                    cy={c.y}
                    r="4.8"
                    fill={color}
                    stroke="#0f172a"
                    strokeWidth="2"
                  />
                ))}
              </g>
            );
          })}

          {/* Active Draft Curve (being drawn live by player) */}
          {draftLineD && (
            <>
              <path
                d={draftLineD}
                fill="none"
                stroke={myTeam?.color ?? '#fbbf24'}
                strokeWidth="3.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {draftCoords.slice(1).map((c) => (
                <circle
                  key={`dpt-${c.idx}`}
                  cx={c.x}
                  cy={c.y}
                  r="5.5"
                  fill={myTeam?.color ?? '#fbbf24'}
                  stroke="#ffffff"
                  strokeWidth="2"
                />
              ))}
            </>
          )}
        </svg>
      </div>

      {/* Interactive Player Controls (Draw / Erase / Confirm) */}
      {!previewOnly && interactiveDrawingAllowed && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-3">
          <div className="text-xs sm:text-sm font-bold text-amber-100">
            {isDraftComplete ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-300">
                <Sparkles className="h-4 w-4" />
                ¡Gráfica completa! Pulsa Confirmar o ajusta tocando cualquier año.
              </span>
            ) : (
              <span>
                👆 Desliza el dedo en la zona amarilla para dibujar ({drawnCount}/{hiddenCount} puntos)
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleClearDraft}
              disabled={drawnCount === 0}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 px-3.5 py-2 text-xs font-bold text-slate-200 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Borrar
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!isDraftComplete}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-40 disabled:cursor-not-allowed px-5 py-2 text-xs sm:text-sm font-black text-slate-950 shadow-lg cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              Confirmar Gráfica
            </button>
          </div>
        </div>
      )}

      {/* Waiting banner for Player after submitting (before Admin reveals solution) */}
      {!previewOnly && mySubmission && !showSolution && !isAdmin && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-center text-sm font-bold text-emerald-200">
          ✅ Gráfica de {myTeam?.emoji} {myTeam?.name} confirmada por {mySubmission.playerName}. Esperando a que el administrador revele la solución...
        </div>
      )}

      {/* Read-only notice for Players who cannot draw right now */}
      {!previewOnly && !canDraw && !mySubmission && !showSolution && !isAdmin && (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2 text-xs font-semibold text-slate-400">
          <Lock className="h-3.5 w-3.5" />
          <span>Solo el equipo con el turno puede dibujar en este momento.</span>
        </div>
      )}

      {/* Accuracy Score Cards (ALWAYS visible to Admin once submitted, and visible to ALL once solution revealed!) */}
      {!previewOnly && (isAdmin || showSolution) && visibleSubmissions.length > 0 && (
        <div className="space-y-2">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
            {showSolution
              ? 'Comparativa de Exactitud (Visible a todos)'
              : '🔒 Exactitud calculada (Solo visible para Admin hasta revelar)'}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {visibleSubmissions
              .slice()
              .sort((a, b) => (b.accuracy ?? 0) - (a.accuracy ?? 0))
              .map((sub) => {
                const t = teams.find((tm) => tm.id === sub.teamId);
                const acc = sub.accuracy ?? 0;
                const passed = sub.passed ?? acc >= threshold;
                return (
                  <div
                    key={`res-${sub.teamId}`}
                    className={`rounded-2xl border p-3.5 ${
                      passed
                        ? 'border-emerald-400/60 bg-emerald-950/40'
                        : 'border-rose-500/40 bg-rose-950/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-base"
                          style={{
                            backgroundColor: `${t?.color ?? '#6366f1'}33`,
                            border: `1.5px solid ${t?.color ?? '#6366f1'}`,
                          }}
                        >
                          {t?.emoji ?? '📊'}
                        </span>
                        <div className="min-w-0">
                          <div className="font-extrabold text-sm text-white truncate">
                            {t?.name ?? 'Equipo'}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            Dibujó: {sub.playerName}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <div
                            className={`text-2xl font-black tabular-nums leading-none ${
                              passed ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            {acc}%
                          </div>
                          <div
                            className={`mt-0.5 text-[10px] font-black uppercase ${
                              passed ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {passed ? `✅ ≥ ${threshold}%` : `❌ < ${threshold}%`}
                          </div>
                        </div>

                        {isAdmin && onClearSubmission && (
                          <button
                            type="button"
                            onClick={() => onClearSubmission(sub.teamId)}
                            title="Borrar envío para que vuelvan a dibujar"
                            className="rounded-lg bg-slate-800 hover:bg-slate-700 p-1.5 text-slate-300 cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Accuracy bar with threshold marker */}
                    <div className="relative mt-2.5 h-2.5 w-full rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-700"
                        style={{
                          width: `${acc}%`,
                          backgroundColor: passed ? '#10b981' : '#f43f5e',
                        }}
                      />
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-amber-300"
                        style={{ left: `${threshold}%` }}
                        title={`Umbral: ${threshold}%`}
                      />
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
