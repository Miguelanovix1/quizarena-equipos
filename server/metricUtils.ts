import { MetricConfig } from './types.js';

export interface MetricBounds {
  yMin: number;
  yMax: number;
}

export function normalizeMetricConfig(raw?: MetricConfig): MetricConfig | undefined {
  if (!raw || !Array.isArray(raw.points) || raw.points.length < 3) return undefined;
  const points = raw.points.map((pt, idx) => ({
    label: String(pt?.label ?? `${idx + 1}`).slice(0, 20),
    value: pt?.value === null || pt?.value === undefined ? 0 : Number(pt.value) || 0,
  }));
  const maxReveal = Math.max(1, points.length - 1);
  const revealCount = Math.max(1, Math.min(maxReveal, Math.floor(Number(raw.revealCount) || Math.ceil(points.length / 2))));
  const passThreshold = Math.max(10, Math.min(100, Math.round(Number(raw.passThreshold) || 70)));

  return {
    points,
    revealCount,
    unit: raw.unit ? String(raw.unit).slice(0, 12) : '',
    yMin: raw.yMin !== undefined && raw.yMin !== null && Number.isFinite(Number(raw.yMin)) ? Number(raw.yMin) : null,
    yMax: raw.yMax !== undefined && raw.yMax !== null && Number.isFinite(Number(raw.yMax)) ? Number(raw.yMax) : null,
    passThreshold,
  };
}

export function computeMetricBounds(config: MetricConfig): MetricBounds {
  const numericVals = config.points
    .map((p) => p.value)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  const rawMin = numericVals.length > 0 ? Math.min(...numericVals) : 0;
  const rawMax = numericVals.length > 0 ? Math.max(...numericVals) : 100;
  const span = rawMax - rawMin || Math.max(10, Math.abs(rawMax) * 0.5, 10);

  let autoMin = rawMin >= 0 ? Math.max(0, rawMin - span * 0.12) : rawMin - span * 0.15;
  let autoMax = rawMax + span * 0.22;

  if (autoMin === autoMax) {
    autoMax = autoMin + 100;
  }

  // Round nicely for clean axis ticks
  const niceStep = Math.pow(10, Math.floor(Math.log10(Math.max(1, autoMax - autoMin)))) / 2;
  if (niceStep > 0 && Number.isFinite(niceStep)) {
    autoMin = rawMin >= 0 && autoMin < niceStep ? 0 : Math.floor(autoMin / niceStep) * niceStep;
    autoMax = Math.ceil(autoMax / niceStep) * niceStep;
  }

  const yMin = config.yMin !== null && config.yMin !== undefined ? config.yMin : autoMin;
  const yMax = config.yMax !== null && config.yMax !== undefined ? config.yMax : autoMax;

  if (yMax <= yMin) {
    return { yMin, yMax: yMin + 100 };
  }
  return { yMin, yMax };
}

export function sanitizeMetricConfigForPlayer(
  config: MetricConfig | undefined,
  revealFull: boolean
): MetricConfig | undefined {
  if (!config) return undefined;
  const bounds = computeMetricBounds(config);
  if (revealFull) {
    return {
      ...config,
      yMin: bounds.yMin,
      yMax: bounds.yMax,
    };
  }
  // Strip all values after revealCount so players cannot inspect hidden real values via DevTools
  return {
    ...config,
    yMin: bounds.yMin,
    yMax: bounds.yMax,
    points: config.points.map((pt, idx) => ({
      label: pt.label,
      value: idx < config.revealCount ? pt.value : null,
    })),
  };
}

export interface MetricScoreResult {
  accuracy: number;
  positionScore: number;
  trendScore: number;
  passed: boolean;
}

export function computeMetricAccuracy(
  config: MetricConfig,
  userHiddenValues: number[]
): MetricScoreResult {
  const hiddenCount = config.points.length - config.revealCount;
  if (hiddenCount <= 0) {
    return { accuracy: 100, positionScore: 100, trendScore: 100, passed: true };
  }

  const { yMin, yMax } = computeMetricBounds(config);
  const range = Math.max(1e-6, yMax - yMin);

  const anchorReal = Number(config.points[config.revealCount - 1]?.value ?? 0);
  let posErrorSum = 0;
  let trendErrorSum = 0;

  let prevReal = anchorReal;
  let prevUser = anchorReal;

  for (let i = 0; i < hiddenCount; i++) {
    const realVal = Number(config.points[config.revealCount + i]?.value ?? 0);
    const rawUser = Number(userHiddenValues[i]);
    const userVal = Number.isFinite(rawUser) ? Math.max(yMin, Math.min(yMax, rawUser)) : prevUser;

    const posErr = Math.abs(userVal - realVal) / range;
    posErrorSum += posErr;

    const realDelta = (realVal - prevReal) / range;
    const userDelta = (userVal - prevUser) / range;
    const slopeErr = Math.abs(userDelta - realDelta);
    trendErrorSum += slopeErr;

    prevReal = realVal;
    prevUser = userVal;
  }

  const maeNorm = posErrorSum / hiddenCount;
  const meanSlopeErr = trendErrorSum / hiddenCount;

  // Calibrated scoring:
  // ~0% error => 100%
  // ~10% average Y error with matching trend => ~83%
  // ~15% average Y error => ~70%
  // flat/wrong trend => ~40-55%
  // completely opposite => ~0-25%
  const posScore = Math.max(0, 1 - maeNorm / 0.5);
  const trendScore = Math.max(0, 1 - meanSlopeErr / 0.55);

  const combined = Math.round(100 * (0.75 * posScore + 0.25 * trendScore));
  const accuracy = Math.max(0, Math.min(100, combined));
  const threshold = config.passThreshold ?? 70;

  return {
    accuracy,
    positionScore: Math.round(posScore * 100),
    trendScore: Math.round(trendScore * 100),
    passed: accuracy >= threshold,
  };
}
