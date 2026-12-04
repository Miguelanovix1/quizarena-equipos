export type CardType = 'question' | 'riddle' | 'challenge' | 'speed' | 'creative';

export type CardStatus = 'hidden' | 'active' | 'completed' | 'failed';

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
}
