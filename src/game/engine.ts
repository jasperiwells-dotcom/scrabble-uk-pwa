import {
  BINGO_BONUS,
  BOARD_BONUSES,
  BOARD_SIZE,
  CENTER_POS,
  LETTER_DISTRIBUTION,
  MAX_SCORELESS_TURNS,
  MIN_BAG_TO_EXCHANGE,
  RACK_SIZE,
} from './constants';
import type { ScrabbleDictionary } from './dictionary';
import type {
  BoardCell,
  BonusType,
  Difficulty,
  DraftPlacement,
  EndGameSummary,
  GameState,
  MoveValidation,
  ScoredWord,
  Tile,
  TurnOwner,
} from './types';

let tileCounter = 0;

export function createBag(): Tile[] {
  const bag: Tile[] = [];
  for (const [letter, { count, value }] of Object.entries(LETTER_DISTRIBUTION)) {
    for (let i = 0; i < count; i++) {
      tileCounter++;
      bag.push({
        id: `t_${letter || 'BLANK'}_${tileCounter}_${i}`,
        letter,
        value,
        isBlank: letter === '',
      });
    }
  }
  return shuffleArray(bag);
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createEmptyBoard(): BoardCell[][] {
  return Array.from({ length: BOARD_SIZE }, (_, row) =>
    Array.from({ length: BOARD_SIZE }, (_, col) => ({
      row,
      col,
      bonus: BOARD_BONUSES[row][col],
      tile: null,
    }))
  );
}

export function drawTiles(bag: Tile[], count: number): { drawn: Tile[]; remaining: Tile[] } {
  const take = Math.max(0, Math.min(count, bag.length));
  return {
    drawn: bag.slice(0, take),
    remaining: bag.slice(take),
  };
}

export function createInitialGameState(
  difficulty: Difficulty,
  playerGoesFirst = true
): GameState {
  let bag = createBag();
  const pDraw = drawTiles(bag, RACK_SIZE);
  bag = pDraw.remaining;
  const aDraw = drawTiles(bag, RACK_SIZE);
  bag = aDraw.remaining;

  return {
    status: 'playing',
    difficulty,
    board: createEmptyBoard(),
    bag,
    playerRack: pDraw.drawn,
    aiRack: aDraw.drawn,
    playerScore: 0,
    aiScore: 0,
    currentTurn: playerGoesFirst ? 'player' : 'ai',
    turnNumber: 1,
    consecutiveScorelessTurns: 0,
    history: [],
    lastMoveCells: [],
    endSummary: null,
    playerGoesFirst,
  };
}

export function isBoardEmpty(board: BoardCell[][]): boolean {
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c].tile !== null) return false;
    }
  }
  return true;
}

export function getDisplayLetter(tile: Tile, assignedLetter?: string): string {
  if (tile.isBlank) {
    return (assignedLetter || tile.assignedLetter || '').toUpperCase();
  }
  return tile.letter.toUpperCase();
}

function getLetterMultiplier(bonus: BonusType): number {
  if (bonus === 'DL') return 2;
  if (bonus === 'TL') return 3;
  return 1;
}

function getWordMultiplier(bonus: BonusType): number {
  if (bonus === 'DW' || bonus === 'CENTER') return 2;
  if (bonus === 'TW') return 3;
  return 1;
}

/**
 * Validates and scores a set of newly placed draft tiles against standard Scrabble rules.
 */
export function validateAndScoreMove(
  board: BoardCell[][],
  rack: Tile[],
  drafts: DraftPlacement[],
  dictionary: ScrabbleDictionary
): MoveValidation {
  if (drafts.length === 0) {
    return {
      valid: false,
      error: 'Place at least one tile on the board.',
      words: [],
      totalPoints: 0,
      isBingo: false,
    };
  }

  // Resolve draft tiles and check bounds / overlap
  const rackMap = new Map(rack.map((t) => [t.id, t]));
  const placedMap = new Map<string, { row: number; col: number; tile: Tile; assignedLetter?: string }>();

  for (const d of drafts) {
    if (d.row < 0 || d.row >= BOARD_SIZE || d.col < 0 || d.col >= BOARD_SIZE) {
      return { valid: false, error: 'Tile is outside the board.', words: [], totalPoints: 0, isBingo: false };
    }
    const key = `${d.row},${d.col}`;
    if (placedMap.has(key)) {
      return { valid: false, error: 'Multiple tiles placed on the same square.', words: [], totalPoints: 0, isBingo: false };
    }
    if (board[d.row][d.col].tile !== null) {
      return { valid: false, error: 'A square is already occupied.', words: [], totalPoints: 0, isBingo: false };
    }
    const tile = rackMap.get(d.tileId);
    if (!tile) {
      return { valid: false, error: 'Invalid tile in move.', words: [], totalPoints: 0, isBingo: false };
    }
    if (tile.isBlank && !d.assignedLetter) {
      return { valid: false, error: 'Choose a letter for your blank tile.', words: [], totalPoints: 0, isBingo: false };
    }
    placedMap.set(key, {
      row: d.row,
      col: d.col,
      tile,
      assignedLetter: d.assignedLetter,
    });
  }

  const boardEmpty = isBoardEmpty(board);
  const rows = drafts.map((d) => d.row);
  const cols = drafts.map((d) => d.col);
  const sameRow = rows.every((r) => r === rows[0]);
  const sameCol = cols.every((c) => c === cols[0]);

  if (!sameRow && !sameCol) {
    return {
      valid: false,
      error: 'Tiles must be placed in a single row or column.',
      words: [],
      totalPoints: 0,
      isBingo: false,
    };
  }

  if (boardEmpty) {
    if (!placedMap.has(`${CENTER_POS},${CENTER_POS}`)) {
      return {
        valid: false,
        error: 'The first word must cover the centre star.',
        words: [],
        totalPoints: 0,
        isBingo: false,
      };
    }
    if (drafts.length < 2) {
      return {
        valid: false,
        error: 'The first word must be at least 2 letters long.',
        words: [],
        totalPoints: 0,
        isBingo: false,
      };
    }
  }

  const getCellTile = (r: number, c: number) => {
    const p = placedMap.get(`${r},${c}`);
    if (p) return { tile: p.tile, isNew: true, assignedLetter: p.assignedLetter };
    const existing = board[r][c].tile;
    if (existing) return { tile: existing, isNew: false, assignedLetter: existing.assignedLetter };
    return null;
  };

  // Determine main orientation
  let direction: 'H' | 'V' = 'H';
  if (drafts.length > 1) {
    direction = sameRow ? 'H' : 'V';
  } else {
    // Single tile: prefer the direction that forms a word
    const hasH =
      (cols[0] > 0 && board[rows[0]][cols[0] - 1].tile !== null) ||
      (cols[0] < BOARD_SIZE - 1 && board[rows[0]][cols[0] + 1].tile !== null);
    const hasV =
      (rows[0] > 0 && board[rows[0] - 1][cols[0]].tile !== null) ||
      (rows[0] < BOARD_SIZE - 1 && board[rows[0] + 1][cols[0]].tile !== null);
    direction = hasH || !hasV ? 'H' : 'V';
  }

  // Check contiguity along main axis
  if (drafts.length > 1) {
    if (direction === 'H') {
      const r = rows[0];
      const minC = Math.min(...cols);
      const maxC = Math.max(...cols);
      for (let c = minC; c <= maxC; c++) {
        if (!getCellTile(r, c)) {
          return {
            valid: false,
            error: 'Tiles must be connected with no gaps.',
            words: [],
            totalPoints: 0,
            isBingo: false,
          };
        }
      }
    } else {
      const c = cols[0];
      const minR = Math.min(...rows);
      const maxR = Math.max(...rows);
      for (let r = minR; r <= maxR; r++) {
        if (!getCellTile(r, c)) {
          return {
            valid: false,
            error: 'Tiles must be connected with no gaps.',
            words: [],
            totalPoints: 0,
            isBingo: false,
          };
        }
      }
    }
  }

  // Check adjacency to existing board tiles (unless first move)
  if (!boardEmpty) {
    let touchesExisting = false;
    for (const d of drafts) {
      const neighbors = [
        [d.row - 1, d.col],
        [d.row + 1, d.col],
        [d.row, d.col - 1],
        [d.row, d.col + 1],
      ];
      for (const [nr, nc] of neighbors) {
        if (nr >= 0 && nr < BOARD_SIZE && nc >= 0 && nc < BOARD_SIZE && board[nr][nc].tile !== null) {
          touchesExisting = true;
          break;
        }
      }
      if (touchesExisting) break;
    }
    if (!touchesExisting) {
      return {
        valid: false,
        error: 'New tiles must connect to an existing word.',
        words: [],
        totalPoints: 0,
        isBingo: false,
      };
    }
  }

  const collectWord = (startR: number, startC: number, dir: 'H' | 'V'): ScoredWord | null => {
    const dr = dir === 'V' ? 1 : 0;
    const dc = dir === 'H' ? 1 : 0;
    let r = startR;
    let c = startC;
    while (r - dr >= 0 && c - dc >= 0 && getCellTile(r - dr, c - dc)) {
      r -= dr;
      c -= dc;
    }

    let word = '';
    let basePoints = 0;
    let wordMult = 1;
    const cells: Array<{ row: number; col: number }> = [];

    while (r < BOARD_SIZE && c < BOARD_SIZE) {
      const entry = getCellTile(r, c);
      if (!entry) break;
      const letter = getDisplayLetter(entry.tile, entry.assignedLetter);
      word += letter;
      cells.push({ row: r, col: c });

      const bonus = entry.isNew ? board[r][c].bonus : null;
      const letterVal = entry.tile.isBlank ? 0 : entry.tile.value;
      basePoints += letterVal * getLetterMultiplier(bonus);
      wordMult *= getWordMultiplier(bonus);

      r += dr;
      c += dc;
    }

    if (word.length < 2) return null;
    return {
      word,
      points: basePoints * wordMult,
      cells,
      direction: dir,
    };
  };

  const words: ScoredWord[] = [];
  const mainWord = collectWord(drafts[0].row, drafts[0].col, direction);
  if (mainWord) {
    words.push(mainWord);
  }

  const crossDir: 'H' | 'V' = direction === 'H' ? 'V' : 'H';
  for (const d of drafts) {
    const cross = collectWord(d.row, d.col, crossDir);
    if (cross) {
      words.push(cross);
    }
  }

  if (words.length === 0) {
    return {
      valid: false,
      error: 'Must form a word of at least 2 letters.',
      words: [],
      totalPoints: 0,
      isBingo: false,
    };
  }

  const invalidWords = words.filter((w) => !dictionary.isValidWord(w.word)).map((w) => w.word);
  if (invalidWords.length > 0) {
    return {
      valid: false,
      error:
        invalidWords.length === 1
          ? `“${invalidWords[0]}” is not in the UK dictionary.`
          : `Not in UK dictionary: ${invalidWords.join(', ')}.`,
      words,
      totalPoints: 0,
      isBingo: false,
    };
  }

  const isBingo = drafts.length === RACK_SIZE;
  const totalPoints = words.reduce((sum, w) => sum + w.points, 0) + (isBingo ? BINGO_BONUS : 0);

  return {
    valid: true,
    words,
    totalPoints,
    isBingo,
    mainWord: words[0].word,
    direction,
  };
}

export function sumTileValues(tiles: Tile[]): number {
  return tiles.reduce((sum, t) => sum + (t.isBlank ? 0 : t.value), 0);
}

export function computeEndGameSummary(
  reason: 'bag_empty_out' | 'consecutive_passes',
  outActor: TurnOwner | null,
  playerRack: Tile[],
  aiRack: Tile[],
  playerScore: number,
  aiScore: number
): EndGameSummary {
  let playerAdjustment = 0;
  let aiAdjustment = 0;

  if (reason === 'bag_empty_out' && outActor) {
    if (outActor === 'player') {
      const oppValue = sumTileValues(aiRack);
      playerAdjustment = oppValue;
      aiAdjustment = -oppValue;
    } else {
      const oppValue = sumTileValues(playerRack);
      aiAdjustment = oppValue;
      playerAdjustment = -oppValue;
    }
  } else {
    playerAdjustment = -sumTileValues(playerRack);
    aiAdjustment = -sumTileValues(aiRack);
  }

  const finalPlayer = playerScore + playerAdjustment;
  const finalAi = aiScore + aiAdjustment;

  let winner: TurnOwner | 'draw' = 'draw';
  if (finalPlayer > finalAi) winner = 'player';
  else if (finalAi > finalPlayer) winner = 'ai';

  return {
    reason,
    winner,
    playerAdjustment,
    aiAdjustment,
    playerRemainingTiles: [...playerRack],
    aiRemainingTiles: [...aiRack],
  };
}

export function applyPlayMove(
  state: GameState,
  drafts: DraftPlacement[],
  validation: MoveValidation
): GameState {
  const actor = state.currentTurn;
  const rack = actor === 'player' ? state.playerRack : state.aiRack;
  const usedIds = new Set(drafts.map((d) => d.tileId));
  const newBoard = state.board.map((row) => row.map((cell) => ({ ...cell })));
  const movedCells: Array<{ row: number; col: number }> = [];

  for (const d of drafts) {
    const tile = rack.find((t) => t.id === d.tileId);
    if (!tile) continue;
    newBoard[d.row][d.col].tile = tile.isBlank
      ? { ...tile, assignedLetter: d.assignedLetter }
      : { ...tile };
    movedCells.push({ row: d.row, col: d.col });
  }

  const remainingRack = rack.filter((t) => !usedIds.has(t.id));
  const needed = RACK_SIZE - remainingRack.length;
  const { drawn, remaining: nextBag } = drawTiles(state.bag, needed);
  const nextRack = [...remainingRack, ...drawn];

  const nextPlayerRack = actor === 'player' ? nextRack : state.playerRack;
  const nextAiRack = actor === 'ai' ? nextRack : state.aiRack;
  const nextPlayerScore = state.playerScore + (actor === 'player' ? validation.totalPoints : 0);
  const nextAiScore = state.aiScore + (actor === 'ai' ? validation.totalPoints : 0);

  const historyEntry = {
    id: `h_${Date.now()}_${state.turnNumber}`,
    turnNumber: state.turnNumber,
    actor,
    action: 'play' as const,
    words: validation.words.map((w) => w.word),
    mainWord: validation.mainWord,
    points: validation.totalPoints,
    isBingo: validation.isBingo,
    timestamp: Date.now(),
    cells: movedCells,
  };

  // Standard endgame: rack emptied and bag empty
  if (nextRack.length === 0 && nextBag.length === 0) {
    const summary = computeEndGameSummary(
      'bag_empty_out',
      actor,
      nextPlayerRack,
      nextAiRack,
      nextPlayerScore,
      nextAiScore
    );
    return {
      ...state,
      status: 'finished',
      board: newBoard,
      bag: nextBag,
      playerRack: nextPlayerRack,
      aiRack: nextAiRack,
      playerScore: nextPlayerScore + summary.playerAdjustment,
      aiScore: nextAiScore + summary.aiAdjustment,
      currentTurn: actor === 'player' ? 'ai' : 'player',
      turnNumber: state.turnNumber + 1,
      consecutiveScorelessTurns: 0,
      history: [historyEntry, ...state.history],
      lastMoveCells: movedCells,
      endSummary: summary,
    };
  }

  return {
    ...state,
    board: newBoard,
    bag: nextBag,
    playerRack: nextPlayerRack,
    aiRack: nextAiRack,
    playerScore: nextPlayerScore,
    aiScore: nextAiScore,
    currentTurn: actor === 'player' ? 'ai' : 'player',
    turnNumber: state.turnNumber + 1,
    consecutiveScorelessTurns: 0,
    history: [historyEntry, ...state.history],
    lastMoveCells: movedCells,
  };
}

export function applyPassMove(state: GameState): GameState {
  const actor = state.currentTurn;
  const nextConsecutive = state.consecutiveScorelessTurns + 1;
  const historyEntry = {
    id: `h_${Date.now()}_${state.turnNumber}`,
    turnNumber: state.turnNumber,
    actor,
    action: 'pass' as const,
    words: [],
    points: 0,
    timestamp: Date.now(),
  };

  if (nextConsecutive >= MAX_SCORELESS_TURNS) {
    const summary = computeEndGameSummary(
      'consecutive_passes',
      null,
      state.playerRack,
      state.aiRack,
      state.playerScore,
      state.aiScore
    );
    return {
      ...state,
      status: 'finished',
      playerScore: state.playerScore + summary.playerAdjustment,
      aiScore: state.aiScore + summary.aiAdjustment,
      currentTurn: actor === 'player' ? 'ai' : 'player',
      turnNumber: state.turnNumber + 1,
      consecutiveScorelessTurns: nextConsecutive,
      history: [historyEntry, ...state.history],
      endSummary: summary,
    };
  }

  return {
    ...state,
    currentTurn: actor === 'player' ? 'ai' : 'player',
    turnNumber: state.turnNumber + 1,
    consecutiveScorelessTurns: nextConsecutive,
    history: [historyEntry, ...state.history],
  };
}

export function canExchangeTiles(bagLength: number): boolean {
  return bagLength >= MIN_BAG_TO_EXCHANGE;
}

export function applyExchangeMove(state: GameState, tileIds: string[]): GameState {
  if (!canExchangeTiles(state.bag.length) || tileIds.length === 0) {
    return state;
  }

  const actor = state.currentTurn;
  const rack = actor === 'player' ? state.playerRack : state.aiRack;
  const idSet = new Set(tileIds);
  const toReturn = rack.filter((t) => idSet.has(t.id)).map((t) => ({ ...t, assignedLetter: undefined }));
  const keep = rack.filter((t) => !idSet.has(t.id));

  // Draw new tiles from current bag FIRST, then return exchanged tiles and shuffle bag
  const { drawn, remaining } = drawTiles(state.bag, toReturn.length);
  const nextBag = shuffleArray([...remaining, ...toReturn]);
  const nextRack = [...keep, ...drawn];
  const nextConsecutive = state.consecutiveScorelessTurns + 1;

  const historyEntry = {
    id: `h_${Date.now()}_${state.turnNumber}`,
    turnNumber: state.turnNumber,
    actor,
    action: 'exchange' as const,
    words: [],
    points: 0,
    exchangedCount: toReturn.length,
    timestamp: Date.now(),
  };

  if (nextConsecutive >= MAX_SCORELESS_TURNS) {
    const nextPlayerRack = actor === 'player' ? nextRack : state.playerRack;
    const nextAiRack = actor === 'ai' ? nextRack : state.aiRack;
    const summary = computeEndGameSummary(
      'consecutive_passes',
      null,
      nextPlayerRack,
      nextAiRack,
      state.playerScore,
      state.aiScore
    );
    return {
      ...state,
      status: 'finished',
      bag: nextBag,
      playerRack: nextPlayerRack,
      aiRack: nextAiRack,
      playerScore: state.playerScore + summary.playerAdjustment,
      aiScore: state.aiScore + summary.aiAdjustment,
      currentTurn: actor === 'player' ? 'ai' : 'player',
      turnNumber: state.turnNumber + 1,
      consecutiveScorelessTurns: nextConsecutive,
      history: [historyEntry, ...state.history],
      endSummary: summary,
    };
  }

  return {
    ...state,
    bag: nextBag,
    playerRack: actor === 'player' ? nextRack : state.playerRack,
    aiRack: actor === 'ai' ? nextRack : state.aiRack,
    currentTurn: actor === 'player' ? 'ai' : 'player',
    turnNumber: state.turnNumber + 1,
    consecutiveScorelessTurns: nextConsecutive,
    history: [historyEntry, ...state.history],
  };
}

/**
 * Returns remaining unplayed letter counts (excluding tiles on board and the player's own rack).
 */
export function getRemainingBagCounts(board: BoardCell[][], knownRack: Tile[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const [letter, { count }] of Object.entries(LETTER_DISTRIBUTION)) {
    counts[letter] = count;
  }
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const tile = board[r][c].tile;
      if (tile) {
        const key = tile.isBlank ? '' : tile.letter;
        counts[key] = Math.max(0, (counts[key] || 0) - 1);
      }
    }
  }
  for (const tile of knownRack) {
    const key = tile.isBlank ? '' : tile.letter;
    counts[key] = Math.max(0, (counts[key] || 0) - 1);
  }
  return counts;
}
