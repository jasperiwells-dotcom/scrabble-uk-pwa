export type BonusType = 'TW' | 'DW' | 'TL' | 'DL' | 'CENTER' | null;

export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert';

export type TurnOwner = 'player' | 'ai';

export type GameStatus = 'setup' | 'playing' | 'finished';

export interface Tile {
  id: string;
  letter: string; // 'A'-'Z' or '' for blank before assignment
  value: number;
  isBlank: boolean;
  assignedLetter?: string; // 'A'-'Z' when blank is placed on the board
}

export interface PlacedTile {
  row: number;
  col: number;
  tile: Tile;
  isNew: boolean; // True while staged in current turn
}

export interface BoardCell {
  row: number;
  col: number;
  bonus: BonusType;
  tile: Tile | null;
}

export interface DraftPlacement {
  row: number;
  col: number;
  tileId: string;
  assignedLetter?: string;
}

export interface ScoredWord {
  word: string;
  points: number;
  cells: Array<{ row: number; col: number }>;
  direction: 'H' | 'V';
}

export interface MoveValidation {
  valid: boolean;
  error?: string;
  words: ScoredWord[];
  totalPoints: number;
  isBingo: boolean;
  mainWord?: string;
  direction?: 'H' | 'V';
}

export interface CandidateMove {
  placements: Array<{
    row: number;
    col: number;
    tile: Tile;
    assignedLetter?: string;
  }>;
  words: ScoredWord[];
  totalPoints: number;
  isBingo: boolean;
  mainWord: string;
  direction: 'H' | 'V';
  heuristicScore?: number;
}

export interface HistoryEntry {
  id: string;
  turnNumber: number;
  actor: TurnOwner;
  action: 'play' | 'pass' | 'exchange';
  words: string[];
  mainWord?: string;
  points: number;
  isBingo?: boolean;
  exchangedCount?: number;
  timestamp: number;
  cells?: Array<{ row: number; col: number }>;
}

export interface EndGameSummary {
  reason: 'bag_empty_out' | 'consecutive_passes';
  winner: TurnOwner | 'draw';
  playerAdjustment: number;
  aiAdjustment: number;
  playerRemainingTiles: Tile[];
  aiRemainingTiles: Tile[];
}

export interface GameState {
  status: GameStatus;
  difficulty: Difficulty;
  board: BoardCell[][];
  bag: Tile[];
  playerRack: Tile[];
  aiRack: Tile[];
  playerScore: number;
  aiScore: number;
  currentTurn: TurnOwner;
  turnNumber: number;
  consecutiveScorelessTurns: number;
  history: HistoryEntry[];
  lastMoveCells: Array<{ row: number; col: number }>;
  endSummary: EndGameSummary | null;
  playerGoesFirst: boolean;
}
