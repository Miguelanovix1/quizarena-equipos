import crypto from 'node:crypto';
import { MultipleChoiceConfig, OrderingConfig, OrderingItem } from './types.js';

export function normalizeMultipleChoiceConfig(
  raw?: MultipleChoiceConfig
): MultipleChoiceConfig | undefined {
  if (!raw || !Array.isArray(raw.options)) return undefined;
  const opts: [string, string, string, string] = [
    String(raw.options[0] ?? '').trim().slice(0, 140) || 'Opción A',
    String(raw.options[1] ?? '').trim().slice(0, 140) || 'Opción B',
    String(raw.options[2] ?? '').trim().slice(0, 140) || 'Opción C',
    String(raw.options[3] ?? '').trim().slice(0, 140) || 'Opción D',
  ];
  const ci = Math.max(0, Math.min(3, Math.floor(Number(raw.correctIndex) || 0)));
  return {
    options: opts,
    correctIndex: ci,
  };
}

export function sanitizeMultipleChoiceForPlayer(
  config: MultipleChoiceConfig | undefined,
  revealAnswer: boolean
): MultipleChoiceConfig | undefined {
  if (!config) return undefined;
  return {
    options: [...config.options] as [string, string, string, string],
    correctIndex: revealAnswer ? config.correctIndex : -1,
  };
}

export function normalizeOrderingConfig(
  raw?: OrderingConfig
): OrderingConfig | undefined {
  if (!raw || !Array.isArray(raw.items) || raw.items.length < 2) return undefined;
  const seen = new Set<string>();
  const items: OrderingItem[] = raw.items.slice(0, 16).map((item, idx) => {
    let id = String(item?.id || '').trim();
    if (!id || seen.has(id)) {
      id = `ord-${idx}-${crypto.randomBytes(3).toString('hex')}`;
    }
    seen.add(id);
    return {
      id,
      name: String(item?.name ?? `Elemento ${idx + 1}`).trim().slice(0, 80) || `Elemento ${idx + 1}`,
      value: item?.value === null || item?.value === undefined ? 0 : Number(item.value) || 0,
    };
  });

  return {
    direction: raw.direction === 'desc' ? 'desc' : 'asc',
    unit: raw.unit ? String(raw.unit).trim().slice(0, 18) : '',
    items,
  };
}

export function getCorrectOrderingItems(config: OrderingConfig): OrderingItem[] {
  const copy = [...config.items];
  copy.sort((a, b) => {
    const va = Number(a.value ?? 0);
    const vb = Number(b.value ?? 0);
    return config.direction === 'desc' ? vb - va : va - vb;
  });
  return copy;
}

export function shuffleOrderingIds(config: OrderingConfig): string[] {
  const correctIds = getCorrectOrderingItems(config).map((i) => i.id);
  const arr = [...correctIds];
  if (arr.length <= 1) return arr;

  // Fisher-Yates shuffle, retry up to 5 times so initial display doesn't accidentally equal the exact solution
  for (let attempt = 0; attempt < 5; attempt++) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    const sameAsCorrect = arr.every((id, idx) => id === correctIds[idx]);
    if (!sameAsCorrect) break;
  }
  return arr;
}

export function sanitizeOrderingForPlayer(
  config: OrderingConfig | undefined,
  revealFull: boolean,
  shuffledIds?: string[]
): OrderingConfig | undefined {
  if (!config) return undefined;
  if (revealFull) {
    return {
      ...config,
      items: getCorrectOrderingItems(config),
    };
  }
  const byId = new Map(config.items.map((it) => [it.id, it]));
  const orderedSource =
    shuffledIds && shuffledIds.length === config.items.length
      ? shuffledIds.map((id) => byId.get(id)).filter((x): x is OrderingItem => Boolean(x))
      : config.items;

  return {
    direction: config.direction,
    unit: config.unit,
    items: orderedSource.map((it) => ({
      id: it.id,
      name: it.name,
      value: null,
    })),
  };
}

export interface OrderingScoreResult {
  exactMatches: number;
  accuracy: number;
  isPerfect: boolean;
}

export function computeOrderingScore(
  config: OrderingConfig,
  submittedIds: string[]
): OrderingScoreResult {
  const correctItems = getCorrectOrderingItems(config);
  const n = correctItems.length;
  if (n === 0) return { exactMatches: 0, accuracy: 0, isPerfect: false };

  const valueById = new Map<string, number>();
  for (const it of correctItems) {
    valueById.set(it.id, Number(it.value ?? 0));
  }

  // Count exact position matches (allowing ties in value to count as exact!)
  let exactMatches = 0;
  for (let i = 0; i < n; i++) {
    const subVal = valueById.get(submittedIds[i]);
    const corVal = Number(correctItems[i].value ?? 0);
    if (submittedIds[i] === correctItems[i].id || subVal === corVal) {
      exactMatches += 1;
    }
  }

  // Pairwise relative order concordance (Kendall-style, handles ties fairly)
  let totalPairs = 0;
  let concordantPairs = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const vi = valueById.get(submittedIds[i]) ?? 0;
      const vj = valueById.get(submittedIds[j]) ?? 0;
      totalPairs += 1;
      if (vi === vj) {
        concordantPairs += 1;
      } else if (config.direction === 'asc' ? vi < vj : vi > vj) {
        concordantPairs += 1;
      }
    }
  }

  const pairScore = totalPairs > 0 ? concordantPairs / totalPairs : 1;
  const exactScore = exactMatches / n;
  const isPerfect = exactMatches === n;
  const accuracy = isPerfect
    ? 100
    : Math.max(0, Math.min(99, Math.round(100 * (0.6 * pairScore + 0.4 * exactScore))));

  return { exactMatches, accuracy, isPerfect };
}
