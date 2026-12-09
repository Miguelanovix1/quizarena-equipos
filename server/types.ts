export type CardType =
  | 'question'
  | 'riddle'
  | 'challenge'
  | 'speed'
  | 'creative'
  | 'metric'
  | 'multiple_choice'
  | 'ordering';

export type CardStatus = 'hidden' | 'active' | 'completed' | 'failed';

export interface MultipleChoiceConfig {
  options: [string, string, string, string];
  correctIndex: number; // 0..3 (-1 when sanitized for players before reveal)
}

export interface OrderingItem {
  id: string;
  name: string;
  value: number | null; // null when sanitized for players before reveal
}

export interface OrderingConfig {
  direction: 'asc' | 'desc';
  unit?: string;
  items: OrderingItem[];
}

export interface OrderingSubmission {
  teamId: string;
  playerId: string;
  playerName: string;
  submittedAt: number;
  orderedIds: string[];
  exactMatches?: number;
  accuracy?: number;
  isPerfect?: boolean;
}

export interface MetricPoint {
  label: string;
  value: number | null;
}

export interface MetricConfig {
  points: MetricPoint[];
  revealCount: number; // Number of initial points shown to players (e.g., 5 out of 10)
  unit?: string;
  yMin?: number | null;
  yMax?: number | null;
  passThreshold?: number; // Default 70 (%)
}

export interface MetricSubmission {
  teamId: string;
  playerId: string;
  playerName: string;
  submittedAt: number;
  values: number[]; // Values for indices revealCount .. points.length - 1
  accuracy?: number; // Hidden from players until answerRevealed
  passed?: boolean;
}

export interface Card {
  id: string;
  categoryId: string;
  points: number;
  title: string;
  prompt: string;
  hint?: string;
  answer: string;
  type: CardType;
  timeLimitSeconds?: number;
  imageUrl?: string;
  metricConfig?: MetricConfig;
  multipleChoiceConfig?: MultipleChoiceConfig;
  orderingConfig?: OrderingConfig;
  status: CardStatus;
  wonByTeamId?: string | null;
  wasBattle?: boolean;
  awardedPoints?: number;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  cards: Card[];
}

export interface Team {
  id: string;
  name: string;
  color: string;
  emoji: string;
  score: number;
  cardsWon: number;
  battlesWon: number;
  battlesLost: number;
}

export type BuzzPurpose = 'select_card' | 'answer_card' | 'rebound' | 'battle';

export type BuzzOutcome =
  | 'pending'
  | 'selected'
  | 'correct'
  | 'wrong'
  | 'battle_won'
  | 'battle_lost'
  | 'cancelled';

export interface BuzzHistoryItem {
  id: string;
  timestamp: number;
  purpose: BuzzPurpose;
  cardId?: string;
  cardTitle?: string;
  categoryName?: string;
  pointsAtBuzz?: number;
  reactionMs: number;
  outcome: BuzzOutcome;
}

export interface Player {
  id: string;
  socketId: string | null;
  name: string;
  teamId: string;
  connected: boolean;
  joinedAt: number;
  buzzHistory: BuzzHistoryItem[];
}

export type GamePhase =
  | 'lobby'
  | 'board_idle'
  | 'buzz_countdown'
  | 'buzz_open'
  | 'selecting_card'
  | 'card_active'
  | 'finished';

export interface BuzzWinner {
  playerId: string;
  playerName: string;
  teamId: string;
  reactionMs: number;
  buzzHistoryId: string;
}

export interface BuzzState {
  purpose: BuzzPurpose;
  countdownSeconds: number;
  countdownEndsAt: number;
  openedAt: number | null;
  allowedTeamIds: string[];
  winner: BuzzWinner | null;
}

export interface BattleInfo {
  challengerTeamId: string;
  defenderTeamId: string;
}

export interface ActiveCardState {
  categoryId: string;
  cardId: string;
  basePoints: number;
  currentPoints: number;
  reboundCount: number;
  lockedOutTeamIds: string[];
  answeringTeamId: string | null;
  answeringPlayerId: string | null;
  answeringPlayerName: string | null;
  activeBuzzHistoryId: string | null;
  hintRevealed: boolean;
  answerRevealed: boolean;
  timerEndsAt: number | null;
  timerDuration: number | null;
  timerPausedRemaining: number | null;
  battle: BattleInfo | null;
  metricSubmissions?: Record<string, MetricSubmission>;
  mcEliminatedIndices?: number[];
  mcSelectedIndex?: number | null;
  mcLastResult?: 'correct' | 'wrong' | null;
  mcLastTeamId?: string | null;
  orderingShuffledIds?: string[];
  orderingSubmissions?: Record<string, OrderingSubmission>;
}

export interface SelectorState {
  teamId: string;
  playerId: string | null;
  playerName: string | null;
  buzzHistoryId: string | null;
  battleModeArmed: boolean;
  battleTargetTeamId: string | null;
}

export interface GameSettings {
  countdownSeconds: number;
  allowNegativeScores: boolean;
  reboundDivisor: number;
  reboundRounding: 'round' | 'floor';
  battleEnabled: boolean;
  whoCanSelectCard: 'whole_team' | 'buzz_winner';
  autoAssignCardToSelector: boolean;
  defaultCardTimerSeconds: number;
  allowPlayersJoinMidGame: boolean;
  randomTeamAssignment?: boolean;
}

export interface HistoryEvent {
  id: string;
  timestamp: number;
  type: 'score' | 'buzz' | 'card' | 'battle' | 'system';
  message: string;
  teamId?: string;
  delta?: number;
}

export interface RoomNotification {
  id: string;
  kind: 'info' | 'success' | 'error' | 'battle' | 'rebound' | 'buzz';
  title: string;
  subtitle?: string;
  timestamp: number;
}

export interface RoomState {
  id: string;
  name: string;
  playerCode: string;
  adminCode: string;
  createdAt: number;
  phase: GamePhase;
  categories: Category[];
  teams: Team[];
  players: Player[];
  adminCount: number;
  settings: GameSettings;
  buzz: BuzzState | null;
  selector: SelectorState | null;
  activeCard: ActiveCardState | null;
  showLeaderboardOverlay: boolean;
  history: HistoryEvent[];
  lastNotification: RoomNotification | null;
  serverTime: number;
}

export interface PublicRoomSummary {
  id: string;
  name: string;
  playerCode: string;
  phase: GamePhase;
  teams: Array<{
    id: string;
    name: string;
    color: string;
    emoji: string;
    playerCount: number;
  }>;
  allowPlayersJoinMidGame: boolean;
  randomTeamAssignment?: boolean;
}
