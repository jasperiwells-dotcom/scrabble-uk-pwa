import { BINGO_BONUS, BOARD_SIZE, CENTER_POS } from './constants';
import type { ScrabbleDictionary } from './dictionary';
import { getDisplayLetter, isBoardEmpty } from './engine';
import type { BoardCell, CandidateMove, Difficulty, ScoredWord, Tile } from './types';

const FULL_MASK = (1 << 26) - 1;
const VOWELS = new Set(['A', 'E', 'I', 'O', 'U']);

interface AIDecision {
  type: 'play' | 'exchange' | 'pass';
  move?: CandidateMove;
  exchangeTileIds?: string[];
}

function letterBit(ch: string): number {
  return 1 << (ch.charCodeAt(0) - 65);
}

function getLetterMult(bonus: BoardCell['bonus']): number {
  if (bonus === 'DL') return 2;
  if (bonus === 'TL') return 3;
  return 1;
}

function getWordMult(bonus: BoardCell['bonus']): number {
  if (bonus === 'DW' || bonus === 'CENTER') return 2;
  if (bonus === 'TW') return 3;
  return 1;
}

/**
 * Generates legal Scrabble moves using only the provided board, rack, and dictionary.
 * Runs synchronously within a safe time budget so Android mobile stays responsive.
 */
export function generateLegalMoves(
  board: BoardCell[][],
  rack: Tile[],
  dictionary: ScrabbleDictionary,
  options: { maxMoves?: number; timeBudgetMs?: number } = {}
): CandidateMove[] {
  const maxMoves = options.maxMoves ?? 600;
  const timeBudgetMs = options.timeBudgetMs ?? 180;
  const deadline = performance.now() + timeBudgetMs;

  const empty = isBoardEmpty(board);
  const candidates: CandidateMove[] = [];
  const seenKeys = new Set<string>();

  // Group rack tiles by letter ('A'-'Z' and '' for blanks)
  const available: Tile[] = [...rack];
  const usedFlags = new Uint8Array(available.length);

  // Helper to score & record a candidate move
  const recordMove = (
    placements: Array<{ row: number; col: number; tile: Tile; assignedLetter?: string }>,
    dir: 'H' | 'V'
  ) => {
    if (placements.length === 0) return;

    // Deduplicate identical placement signatures (e.g., duplicate letters on rack)
    const sig =
      dir +
      '|' +
      placements
        .map((p) => `${p.row},${p.col},${p.tile.isBlank ? p.assignedLetter?.toLowerCase() : p.tile.letter}`)
        .join(';');
    if (seenKeys.has(sig)) return;

    // Build placement lookup for fast scoring
    const placedMap = new Map<number, { tile: Tile; assignedLetter?: string }>();
    for (const p of placements) {
      placedMap.set(p.row * BOARD_SIZE + p.col, { tile: p.tile, assignedLetter: p.assignedLetter });
    }

    const dr = dir === 'V' ? 1 : 0;
    const dc = dir === 'H' ? 1 : 0;

    // Main word bounds
    let startR = placements[0].row;
    let startC = placements[0].col;
    while (startR - dr >= 0 && startC - dc >= 0) {
      const idx = (startR - dr) * BOARD_SIZE + (startC - dc);
      if (board[startR - dr][startC - dc].tile || placedMap.has(idx)) {
        startR -= dr;
        startC -= dc;
      } else {
        break;
      }
    }

    let r = startR;
    let c = startC;
    let mainWordStr = '';
    let mainBase = 0;
    let mainMult = 1;
    const mainCells: Array<{ row: number; col: number }> = [];

    while (r < BOARD_SIZE && c < BOARD_SIZE) {
      const p = placedMap.get(r * BOARD_SIZE + c);
      const existing = board[r][c].tile;
      if (!p && !existing) break;

      const tile = p ? p.tile : existing!;
      const letter = getDisplayLetter(tile, p ? p.assignedLetter : existing?.assignedLetter);
      const bonus = p ? board[r][c].bonus : null;
      mainWordStr += letter;
      mainCells.push({ row: r, col: c });
      mainBase += (tile.isBlank ? 0 : tile.value) * getLetterMult(bonus);
      mainMult *= getWordMult(bonus);

      r += dr;
      c += dc;
    }

    if (mainWordStr.length < 2 || !dictionary.isValidWord(mainWordStr)) return;

    const words: ScoredWord[] = [
      {
        word: mainWordStr,
        points: mainBase * mainMult,
        cells: mainCells,
        direction: dir,
      },
    ];

    // Cross words
    const cdr = dir === 'H' ? 1 : 0;
    const cdc = dir === 'V' ? 1 : 0;
    for (const p of placements) {
      let cr = p.row;
      let cc = p.col;
      while (cr - cdr >= 0 && cc - cdc >= 0 && board[cr - cdr][cc - cdc].tile) {
        cr -= cdr;
        cc -= cdc;
      }
      let cw = '';
      let cBase = 0;
      let cMult = 1;
      const cCells: Array<{ row: number; col: number }> = [];
      let tr = cr;
      let tc = cc;
      while (tr < BOARD_SIZE && tc < BOARD_SIZE) {
        const isPlaced = tr === p.row && tc === p.col;
        const t = isPlaced ? p.tile : board[tr][tc].tile;
        if (!t) break;
        const letter = getDisplayLetter(t, isPlaced ? p.assignedLetter : t.assignedLetter);
        const bonus = isPlaced ? board[tr][tc].bonus : null;
        cw += letter;
        cCells.push({ row: tr, col: tc });
        cBase += (t.isBlank ? 0 : t.value) * getLetterMult(bonus);
        cMult *= getWordMult(bonus);
        tr += cdr;
        tc += cdc;
      }
      if (cw.length >= 2) {
        if (!dictionary.isValidWord(cw)) return;
        words.push({
          word: cw,
          points: cBase * cMult,
          cells: cCells,
          direction: dir === 'H' ? 'V' : 'H',
        });
      }
    }

    const isBingo = placements.length === 7;
    const totalPoints = words.reduce((s, w) => s + w.points, 0) + (isBingo ? BINGO_BONUS : 0);

    seenKeys.add(sig);
    candidates.push({
      placements: placements.map((p) => ({ ...p })),
      words,
      totalPoints,
      isBingo,
      mainWord: mainWordStr,
      direction: dir,
    });
  };

  // Build transpose helper for vertical search using horizontal logic
  const searchDirection = (dir: 'H' | 'V') => {
    const getCell = (line: number, pos: number): BoardCell =>
      dir === 'H' ? board[line][pos] : board[pos][line];

    const toBoardRC = (line: number, pos: number): { row: number; col: number } =>
      dir === 'H' ? { row: line, col: pos } : { row: pos, col: line };

    // Precompute cross-check masks for this orientation
    const crossChecks: Uint32Array[] = Array.from({ length: BOARD_SIZE }, () =>
      new Uint32Array(BOARD_SIZE).fill(FULL_MASK)
    );

    if (!empty) {
      for (let line = 0; line < BOARD_SIZE; line++) {
        for (let pos = 0; pos < BOARD_SIZE; pos++) {
          if (getCell(line, pos).tile !== null) {
            crossChecks[line][pos] = 0;
            continue;
          }
          // Gather perpendicular prefix and suffix
          let before = '';
          let l = line - 1;
          while (l >= 0 && getCell(l, pos).tile !== null) {
            before = getDisplayLetter(getCell(l, pos).tile!) + before;
            l--;
          }
          let after = '';
          let r = line + 1;
          while (r < BOARD_SIZE && getCell(r, pos).tile !== null) {
            after += getDisplayLetter(getCell(r, pos).tile!);
            r++;
          }
          if (before.length === 0 && after.length === 0) {
            crossChecks[line][pos] = FULL_MASK;
          } else {
            let mask = 0;
            for (let code = 65; code <= 90; code++) {
              const ch = String.fromCharCode(code);
              if (dictionary.isValidWord(before + ch + after)) {
                mask |= 1 << (code - 65);
              }
            }
            crossChecks[line][pos] = mask;
          }
        }
      }
    }

    // Track lines/positions to explore
    const lines = empty ? [CENTER_POS] : Array.from({ length: BOARD_SIZE }, (_, i) => i);

    for (const line of lines) {
      if (performance.now() > deadline || candidates.length >= maxMoves) return;

      // Identify anchor squares on this line
      const anchors: number[] = [];
      if (empty) {
        anchors.push(CENTER_POS);
      } else {
        for (let pos = 0; pos < BOARD_SIZE; pos++) {
          if (getCell(line, pos).tile !== null) continue;
          const adjBefore = pos > 0 && getCell(line, pos - 1).tile !== null;
          const adjAfter = pos < BOARD_SIZE - 1 && getCell(line, pos + 1).tile !== null;
          const adjUp = line > 0 && getCell(line - 1, pos).tile !== null;
          const adjDown = line < BOARD_SIZE - 1 && getCell(line + 1, pos).tile !== null;
          if (adjBefore || adjAfter || adjUp || adjDown) {
            anchors.push(pos);
          }
        }
      }

      if (anchors.length === 0) continue;

      for (const anchorPos of anchors) {
        if (performance.now() > deadline || candidates.length >= maxMoves) return;

        // Determine max left length (must not cross previous anchor)
        const prevAnchor = anchors.filter((a) => a < anchorPos).pop() ?? -1;
        let maxLeft = 0;
        let p = anchorPos - 1;
        while (p >= 0 && p > prevAnchor && getCell(line, p).tile === null) {
          maxLeft++;
          p--;
        }

        // Case 1: there are already fixed tiles immediately left of anchor
        const hasFixedLeft = anchorPos > 0 && getCell(line, anchorPos - 1).tile !== null;
        if (hasFixedLeft) {
          let leftWord = '';
          let lp = anchorPos - 1;
          while (lp >= 0 && getCell(line, lp).tile !== null) {
            leftWord = getDisplayLetter(getCell(line, lp).tile!) + leftWord;
            lp--;
          }
          extendRight(line, anchorPos, leftWord, [], true, anchorPos, dir, getCell, toBoardRC, crossChecks);
        } else {
          // Try starting at every valid offset left of anchor (including 0)
          const leftLimit = Math.min(maxLeft, available.length - 1);
          const placed: Array<{ row: number; col: number; tile: Tile; assignedLetter?: string }> = [];

          // Build left prefix from 0..leftLimit tiles and then cross anchorPos
          const buildLeft = (startPos: number, curPos: number, prefix: string) => {
            if (performance.now() > deadline || candidates.length >= maxMoves) return;
            if (curPos === anchorPos) {
              extendRight(line, anchorPos, prefix, placed, false, anchorPos, dir, getCell, toBoardRC, crossChecks);
              return;
            }
            const mask = crossChecks[line][curPos];
            if (mask === 0) return;

            const triedLetters = new Set<string>();
            for (let i = 0; i < available.length; i++) {
              if (usedFlags[i]) continue;
              const tile = available[i];
              if (tile.isBlank) {
                if (triedLetters.has('BLANK')) continue;
                // Only use blank if prefix is already >=1 char or limit depth to keep mobile snappy
                if (leftLimit > 4 && startPos < anchorPos - 4) continue;
                triedLetters.add('BLANK');
                usedFlags[i] = 1;
                for (let code = 65; code <= 90; code++) {
                  if (!(mask & (1 << (code - 65)))) continue;
                  const ch = String.fromCharCode(code);
                  const nextPrefix = prefix + ch;
                  if ((dictionary.probePrefix(nextPrefix) & 2) === 0) continue;
                  const rc = toBoardRC(line, curPos);
                  placed.push({ row: rc.row, col: rc.col, tile, assignedLetter: ch });
                  buildLeft(startPos, curPos + 1, nextPrefix);
                  placed.pop();
                  if (performance.now() > deadline || candidates.length >= maxMoves) break;
                }
                usedFlags[i] = 0;
              } else {
                const ch = tile.letter;
                if (triedLetters.has(ch) || !(mask & letterBit(ch))) continue;
                triedLetters.add(ch);
                const nextPrefix = prefix + ch;
                if ((dictionary.probePrefix(nextPrefix) & 2) === 0) continue;
                usedFlags[i] = 1;
                const rc = toBoardRC(line, curPos);
                placed.push({ row: rc.row, col: rc.col, tile });
                buildLeft(startPos, curPos + 1, nextPrefix);
                placed.pop();
                usedFlags[i] = 0;
              }
            }
          };

          // Try starting at anchor (0 tiles left) first, then 1, 2, ...
          buildLeft(anchorPos, anchorPos, '');
          for (let len = 1; len <= leftLimit; len++) {
            if (performance.now() > deadline || candidates.length >= maxMoves) break;
            buildLeft(anchorPos - len, anchorPos - len, '');
          }
        }
      }
    }
  };

  const extendRight = (
    line: number,
    pos: number,
    partialWord: string,
    placed: Array<{ row: number; col: number; tile: Tile; assignedLetter?: string }>,
    crossedAnchor: boolean,
    anchorPos: number,
    dir: 'H' | 'V',
    getCell: (line: number, pos: number) => BoardCell,
    toBoardRC: (line: number, pos: number) => { row: number; col: number },
    crossChecks: Uint32Array[]
  ) => {
    if (performance.now() > deadline || candidates.length >= maxMoves) return;

    const probe = dictionary.probePrefix(partialWord);
    if (probe === 0) return;

    if (pos >= BOARD_SIZE) {
      if ((probe & 1) && placed.length > 0 && crossedAnchor) {
        if (!empty || placed.length >= 2) {
          recordMove(placed, dir);
        }
      }
      return;
    }

    const existing = getCell(line, pos).tile;
    if (existing !== null) {
      const ch = getDisplayLetter(existing);
      extendRight(line, pos + 1, partialWord + ch, placed, crossedAnchor || pos === anchorPos, anchorPos, dir, getCell, toBoardRC, crossChecks);
      return;
    }

    // Current cell is empty: record if partialWord is already a valid complete word
    if ((probe & 1) && placed.length > 0 && (crossedAnchor || pos > anchorPos)) {
      if (!empty || placed.length >= 2) {
        recordMove(placed, dir);
      }
    }

    // If no longer extensions exist, stop
    if ((probe & 2) === 0) return;

    const mask = crossChecks[line][pos];
    if (mask === 0) return;

    const triedLetters = new Set<string>();
    for (let i = 0; i < available.length; i++) {
      if (usedFlags[i]) continue;
      const tile = available[i];
      if (tile.isBlank) {
        if (triedLetters.has('BLANK')) continue;
        triedLetters.add('BLANK');
        usedFlags[i] = 1;
        for (let code = 65; code <= 90; code++) {
          if (!(mask & (1 << (code - 65)))) continue;
          const ch = String.fromCharCode(code);
          const nextWord = partialWord + ch;
          if (dictionary.probePrefix(nextWord) === 0) continue;
          const rc = toBoardRC(line, pos);
          placed.push({ row: rc.row, col: rc.col, tile, assignedLetter: ch });
          extendRight(
            line,
            pos + 1,
            nextWord,
            placed,
            crossedAnchor || pos === anchorPos,
            anchorPos,
            dir,
            getCell,
            toBoardRC,
            crossChecks
          );
          placed.pop();
          if (performance.now() > deadline || candidates.length >= maxMoves) break;
        }
        usedFlags[i] = 0;
      } else {
        const ch = tile.letter;
        if (triedLetters.has(ch) || !(mask & letterBit(ch))) continue;
        triedLetters.add(ch);
        const nextWord = partialWord + ch;
        if (dictionary.probePrefix(nextWord) === 0) continue;
        usedFlags[i] = 1;
        const rc = toBoardRC(line, pos);
        placed.push({ row: rc.row, col: rc.col, tile });
        extendRight(
          line,
          pos + 1,
          nextWord,
          placed,
          crossedAnchor || pos === anchorPos,
          anchorPos,
          dir,
          getCell,
          toBoardRC,
          crossChecks
        );
        placed.pop();
        usedFlags[i] = 0;
      }
    }
  };

  searchDirection('H');
  if (!empty) {
    searchDirection('V');
  }

  candidates.sort((a, b) => b.totalPoints - a.totalPoints);
  return candidates;
}

/**
 * Simple rack leave evaluation for Expert AI: rewards balanced vowels/consonants,
 * S/blank synergy, and penalizes awkward duplicates or bare Q.
 */
function evaluateRackLeave(rack: Tile[], usedIds: Set<string>, bagSize: number): number {
  if (bagSize === 0) return 0; // End game: maximize score & empty rack
  const leave = rack.filter((t) => !usedIds.has(t.id));
  if (leave.length === 0) return 0;

  let score = 0;
  let vowels = 0;
  let consonants = 0;
  let hasU = false;
  let hasQ = false;
  const freq = new Map<string, number>();

  for (const t of leave) {
    if (t.isBlank) {
      score += 18;
      continue;
    }
    const ch = t.letter;
    freq.set(ch, (freq.get(ch) || 0) + 1);
    if (VOWELS.has(ch)) {
      vowels++;
      if (ch === 'U') hasU = true;
    } else {
      consonants++;
      if (ch === 'Q') hasQ = true;
    }
    if (ch === 'S') score += 7.5;
    if (ch === 'X' || ch === 'Z') score += 2.5;
    if (ch === 'R' || ch === 'T' || ch === 'N' || ch === 'L' || ch === 'E' || ch === 'A') {
      score += 1.5;
    }
    if (ch === 'V' || ch === 'W' || ch === 'B' || ch === 'C' || ch === 'F') {
      score -= 1.2;
    }
  }

  // Penalize duplicates
  for (const count of freq.values()) {
    if (count > 1) score -= (count - 1) * 3.8;
  }

  // Penalize bare Q without U
  if (hasQ && !hasU) score -= 11;

  // Penalize extreme vowel/consonant imbalance
  const diff = Math.abs(vowels - consonants);
  if (diff >= 3) score -= diff * 2.2;
  if (vowels === 0 && consonants >= 3) score -= 6;
  if (consonants === 0 && vowels >= 3) score -= 7;

  return score;
}

/**
 * Light defensive penalty: penalizes leaving an empty TW square directly adjacent to a played vowel/tile.
 */
function evaluateBoardDefense(board: BoardCell[][], move: CandidateMove): number {
  let penalty = 0;
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (const p of move.placements) {
    for (const [dr, dc] of dirs) {
      const nr = p.row + dr;
      const nc = p.col + dc;
      if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
      if (board[nr][nc].tile === null && board[nr][nc].bonus === 'TW') {
        penalty -= 5.5;
      } else if (board[nr][nc].tile === null && board[nr][nc].bonus === 'DW') {
        penalty -= 1.5;
      }
    }
  }
  return penalty;
}

function chooseExchangeTiles(rack: Tile[]): string[] {
  const seen = new Map<string, number>();
  const scored = rack.map((t) => {
    if (t.isBlank) return { id: t.id, keepScore: 100 };
    const ch = t.letter;
    const count = (seen.get(ch) || 0) + 1;
    seen.set(ch, count);
    let keepScore = 5;
    if (ch === 'S') keepScore += 15;
    if (ch === 'E' || ch === 'R' || ch === 'A' || ch === 'T' || ch === 'N' || ch === 'I') keepScore += 4;
    if (ch === 'Q') keepScore -= 6;
    if (ch === 'V' || ch === 'W' || ch === 'F' || ch === 'Y' || ch === 'G') keepScore -= 2;
    if (count > 1) keepScore -= count * 3;
    return { id: t.id, keepScore };
  });

  scored.sort((a, b) => a.keepScore - b.keepScore);
  const num = Math.min(3, Math.max(1, scored.filter((s) => s.keepScore < 5).length));
  return scored.slice(0, num).map((s) => s.id);
}

/**
 * Selects a fair move for the AI based on difficulty level.
 * Uses only the AI's own rack, the board, and the bag size.
 */
export function chooseAIMove(
  board: BoardCell[][],
  aiRack: Tile[],
  bagSize: number,
  difficulty: Difficulty,
  dictionary: ScrabbleDictionary
): AIDecision {
  const timeBudgetMs = difficulty === 'easy' ? 80 : difficulty === 'medium' ? 130 : difficulty === 'hard' ? 190 : 260;
  const maxMoves = difficulty === 'easy' ? 220 : difficulty === 'medium' ? 400 : 750;
  const moves = generateLegalMoves(board, aiRack, dictionary, { maxMoves, timeBudgetMs });

  if (moves.length === 0) {
    if (bagSize >= 7 && aiRack.length > 0) {
      return { type: 'exchange', exchangeTileIds: chooseExchangeTiles(aiRack) };
    }
    return { type: 'pass' };
  }

  const pickRandom = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

  if (difficulty === 'easy') {
    // Easy ("Pip"): prefers shorter everyday words & lower-to-mid scores
    const shorter = moves.filter((m) => m.mainWord.length <= 5 && m.totalPoints <= 18);
    const pool = shorter.length >= 3 ? shorter : moves.slice(Math.floor(moves.length * 0.45));
    const finalPool = pool.length > 0 ? pool : moves;
    return { type: 'play', move: pickRandom(finalPool.slice(0, Math.min(18, finalPool.length))) };
  }

  if (difficulty === 'medium') {
    // Medium ("Wren"): solid club-level play, picks from mid-upper band with human variation
    const startIdx = Math.floor(moves.length * 0.15);
    const endIdx = Math.max(startIdx + 5, Math.floor(moves.length * 0.45));
    const slice = moves.slice(startIdx, Math.min(endIdx, moves.length));
    return { type: 'play', move: pickRandom(slice.length > 0 ? slice : moves.slice(0, 3)) };
  }

  if (difficulty === 'hard') {
    // Hard ("Rowan"): evaluates top ~25 moves by raw score + mild leave preference
    const top = moves.slice(0, Math.min(25, moves.length)).map((m) => {
      const used = new Set(m.placements.map((p) => p.tile.id));
      const leave = evaluateRackLeave(aiRack, used, bagSize) * 0.45;
      const noise = (Math.random() - 0.5) * 6;
      return { ...m, heuristicScore: m.totalPoints + leave + noise };
    });
    top.sort((a, b) => (b.heuristicScore ?? 0) - (a.heuristicScore ?? 0));
    const pickPool = top.slice(0, Math.min(3, top.length));
    return { type: 'play', move: pickRandom(pickPool) };
  }

  // Expert ("Alder"): full leave + defense evaluation over top candidates
  const top = moves.slice(0, Math.min(40, moves.length)).map((m) => {
    const used = new Set(m.placements.map((p) => p.tile.id));
    const leave = evaluateRackLeave(aiRack, used, bagSize);
    const defense = evaluateBoardDefense(board, m);
    const noise = (Math.random() - 0.5) * 1.8;
    return { ...m, heuristicScore: m.totalPoints + leave + defense + noise };
  });
  top.sort((a, b) => (b.heuristicScore ?? 0) - (a.heuristicScore ?? 0));

  // Occasionally exchange if best play is terrible and bag still has plenty of tiles
  if (bagSize >= 14 && (top[0].totalPoints ?? 0) <= 6) {
    return { type: 'exchange', exchangeTileIds: chooseExchangeTiles(aiRack) };
  }

  // Very slight human touch: 82% top move, 18% second best
  const choice = top.length > 1 && Math.random() < 0.18 ? top[1] : top[0];
  return { type: 'play', move: choice };
}

/**
 * Generates an optional fair hint for the player's current rack.
 */
export function generateHint(
  board: BoardCell[][],
  playerRack: Tile[],
  dictionary: ScrabbleDictionary
): CandidateMove | null {
  const moves = generateLegalMoves(board, playerRack, dictionary, { maxMoves: 500, timeBudgetMs: 200 });
  return moves.length > 0 ? moves[0] : null;
}
