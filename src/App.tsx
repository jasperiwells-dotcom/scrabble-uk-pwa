import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MoreHorizontal,
  Package,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  BlankPickerSheet,
  BagSheet,
  ExchangeSheet,
  GameOverSheet,
  HistorySheet,
  MoreSheet,
  NewGameSheet,
} from './components/Sheets';
import { ScrabbleBoard } from './components/ScrabbleBoard';
import { TileRack } from './components/TileRack';
import { chooseAIMove, generateHint } from './game/ai';
import { DIFFICULTY_META } from './game/constants';
import { loadDictionary, type ScrabbleDictionary } from './game/dictionary';
import {
  applyExchangeMove,
  applyPassMove,
  applyPlayMove,
  createInitialGameState,
  shuffleArray,
  validateAndScoreMove,
} from './game/engine';
import type { Difficulty, DraftPlacement, GameState, Tile } from './game/types';

const STORAGE_KEY = 'scrabble_solo_uk_state_v1';
const LARGE_TEXT_KEY = 'scrabble_large_text_v1';

interface DragState {
  tile: Tile;
  source: 'rack' | 'board';
  originRow?: number;
  originCol?: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  moved: boolean;
}

function loadSavedGame(): GameState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameState;
    if (!parsed || !Array.isArray(parsed.board) || !Array.isArray(parsed.playerRack)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function App() {
  const [dictionary, setDictionary] = useState<ScrabbleDictionary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [gameState, setGameState] = useState<GameState>(() => loadSavedGame() ?? createInitialGameState('medium', true));
  const [showInitialSetup, setShowInitialSetup] = useState<boolean>(() => !loadSavedGame());

  const [drafts, setDrafts] = useState<DraftPlacement[]>([]);
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [isZoomed, setIsZoomed] = useState(false);
  const [isAIThinking, setIsAIThinking] = useState(false);
  const [largeText, setLargeText] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LARGE_TEXT_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('large-text', largeText);
    try {
      localStorage.setItem(LARGE_TEXT_KEY, String(largeText));
    } catch {
      // Ignore storage errors
    }
  }, [largeText]);

  const [activeSheet, setActiveSheet] = useState<
    null | 'new' | 'bag' | 'history' | 'more' | 'exchange'
  >(null);
  const [pendingBlank, setPendingBlank] = useState<{
    tileId: string;
    row: number;
    col: number;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Drag & Drop state via Pointer Events
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hoverCell, setHoverCell] = useState<{ row: number; col: number } | null>(null);
  const boardGridRef = useRef<HTMLDivElement>(null);
  const rackRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, duration = 2600) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), duration);
  }, []);

  // Load UK SOWPODS dictionary once
  useEffect(() => {
    let mounted = true;
    loadDictionary()
      .then((dict) => {
        if (mounted) setDictionary(dict);
      })
      .catch((err) => {
        if (mounted) setLoadError(err instanceof Error ? err.message : 'Could not load dictionary.');
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Persist game state offline to localStorage
  useEffect(() => {
    if (showInitialSetup) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(gameState));
    } catch {
      // Ignore storage quota errors
    }
  }, [gameState, showInitialSetup]);

  const draftTileIds = useMemo(() => new Set(drafts.map((d) => d.tileId)), [drafts]);
  const aiMeta = DIFFICULTY_META[gameState.difficulty];
  const isPlayerTurn = gameState.status === 'playing' && gameState.currentTurn === 'player' && !isAIThinking;

  // Live score preview whenever drafts change
  const validation = useMemo(() => {
    if (!dictionary || drafts.length === 0) return null;
    return validateAndScoreMove(gameState.board, gameState.playerRack, drafts, dictionary);
  }, [dictionary, gameState.board, gameState.playerRack, drafts]);

  // Execute AI turn automatically when it's the AI's turn
  useEffect(() => {
    if (
      !dictionary ||
      showInitialSetup ||
      gameState.status !== 'playing' ||
      gameState.currentTurn !== 'ai'
    ) {
      return;
    }

    setIsAIThinking(true);
    const timer = window.setTimeout(() => {
      const decision = chooseAIMove(
        gameState.board,
        gameState.aiRack,
        gameState.bag.length,
        gameState.difficulty,
        dictionary
      );

      if (decision.type === 'play' && decision.move) {
        const moveDrafts: DraftPlacement[] = decision.move.placements.map((p) => ({
          row: p.row,
          col: p.col,
          tileId: p.tile.id,
          assignedLetter: p.assignedLetter,
        }));
        const aiValidation = {
          valid: true,
          words: decision.move.words,
          totalPoints: decision.move.totalPoints,
          isBingo: decision.move.isBingo,
          mainWord: decision.move.mainWord,
          direction: decision.move.direction,
        };
        setGameState((prev) => applyPlayMove(prev, moveDrafts, aiValidation));
        showToast(
          `${aiMeta.aiName} played ${decision.move.mainWord} (+${decision.move.totalPoints})${
            decision.move.isBingo ? ' · Bingo!' : ''
          }`,
          3000
        );
      } else if (decision.type === 'exchange' && decision.exchangeTileIds?.length) {
        setGameState((prev) => applyExchangeMove(prev, decision.exchangeTileIds!));
        showToast(
          `${aiMeta.aiName} exchanged ${decision.exchangeTileIds.length} tile${
            decision.exchangeTileIds.length === 1 ? '' : 's'
          }`,
          2500
        );
      } else {
        setGameState((prev) => applyPassMove(prev));
        showToast(`${aiMeta.aiName} passed`, 2200);
      }
      setIsAIThinking(false);
    }, 650);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    dictionary,
    showInitialSetup,
    gameState.status,
    gameState.currentTurn,
    gameState.turnNumber,
    gameState.board,
    gameState.aiRack,
    gameState.bag.length,
    gameState.difficulty,
    aiMeta.aiName,
    showToast,
  ]);

  const placeTileAt = useCallback(
    (tileId: string, row: number, col: number, forceBlankLetter?: string) => {
      if (gameState.board[row][col].tile !== null) return;
      const tile = gameState.playerRack.find((t) => t.id === tileId);
      if (!tile) return;

      // Remove existing draft on destination if another draft is already there
      const occupiedDraft = drafts.find((d) => d.row === row && d.col === col && d.tileId !== tileId);
      if (occupiedDraft) return;

      if (tile.isBlank && !forceBlankLetter) {
        const existingDraft = drafts.find((d) => d.tileId === tileId);
        if (existingDraft?.assignedLetter) {
          // Moving an already-assigned blank keeps its letter
          setDrafts((prev) => [
            ...prev.filter((d) => d.tileId !== tileId),
            { tileId, row, col, assignedLetter: existingDraft.assignedLetter },
          ]);
          setSelectedTileId(null);
          return;
        }
        setPendingBlank({ tileId, row, col });
        setSelectedTileId(null);
        return;
      }

      setDrafts((prev) => [
        ...prev.filter((d) => d.tileId !== tileId),
        { tileId, row, col, assignedLetter: tile.isBlank ? forceBlankLetter : undefined },
      ]);
      setSelectedTileId(null);
    },
    [gameState.board, gameState.playerRack, drafts]
  );

  const recallTileToRack = useCallback((tileId: string) => {
    setDrafts((prev) => prev.filter((d) => d.tileId !== tileId));
    setSelectedTileId((prev) => (prev === tileId ? null : prev));
  }, []);

  const handleRecallAll = useCallback(() => {
    setDrafts([]);
    setSelectedTileId(null);
  }, []);

  const handleShuffle = useCallback(() => {
    setGameState((prev) => ({
      ...prev,
      playerRack: shuffleArray(prev.playerRack),
    }));
  }, []);

  const handlePlay = useCallback(() => {
    if (!isPlayerTurn || !validation?.valid || drafts.length === 0) return;
    setGameState((prev) => applyPlayMove(prev, drafts, validation));
    setDrafts([]);
    setSelectedTileId(null);
    if (validation.isBingo) {
      showToast(`Bingo! ${validation.mainWord} (+${validation.totalPoints})`, 3200);
    }
  }, [isPlayerTurn, validation, drafts, showToast]);

  const handleHint = useCallback(() => {
    if (!dictionary || !isPlayerTurn) return;
    const hint = generateHint(gameState.board, gameState.playerRack, dictionary);
    if (!hint) {
      showToast('No legal words found — try exchanging or passing.', 2800);
      return;
    }
    const hintDrafts: DraftPlacement[] = hint.placements.map((p) => ({
      row: p.row,
      col: p.col,
      tileId: p.tile.id,
      assignedLetter: p.assignedLetter,
    }));
    setDrafts(hintDrafts);
    setSelectedTileId(null);
    showToast(`Hint: ${hint.mainWord} (+${hint.totalPoints} pts)`, 2800);
  }, [dictionary, isPlayerTurn, gameState.board, gameState.playerRack, showToast]);

  const handlePass = useCallback(() => {
    if (!isPlayerTurn) return;
    setDrafts([]);
    setSelectedTileId(null);
    setGameState((prev) => applyPassMove(prev));
    showToast('Turn passed', 1800);
  }, [isPlayerTurn, showToast]);

  const handleExchangeConfirm = useCallback(
    (tileIds: string[]) => {
      setDrafts([]);
      setSelectedTileId(null);
      setActiveSheet(null);
      setGameState((prev) => applyExchangeMove(prev, tileIds));
      showToast(`Swapped ${tileIds.length} tile${tileIds.length === 1 ? '' : 's'}`, 2200);
    },
    [showToast]
  );

  const handleStartNewGame = useCallback((difficulty: Difficulty, playerFirst: boolean) => {
    const next = createInitialGameState(difficulty, playerFirst);
    setGameState(next);
    setDrafts([]);
    setSelectedTileId(null);
    setIsZoomed(false);
    setShowInitialSetup(false);
    setActiveSheet(null);
    setIsAIThinking(false);
  }, []);

  // Tap-to-place interactions
  const handleRackTileTap = useCallback(
    (tile: Tile) => {
      if (!isPlayerTurn) return;
      setSelectedTileId((prev) => (prev === tile.id ? null : tile.id));
    },
    [isPlayerTurn]
  );

  const handleBoardCellClick = useCallback(
    (row: number, col: number) => {
      if (!isPlayerTurn) return;
      const draftHere = drafts.find((d) => d.row === row && d.col === col);
      if (draftHere) {
        if (selectedTileId === draftHere.tileId) {
          recallTileToRack(draftHere.tileId);
        } else {
          setSelectedTileId(draftHere.tileId);
        }
        return;
      }
      if (selectedTileId && gameState.board[row][col].tile === null) {
        placeTileAt(selectedTileId, row, col);
      }
    },
    [isPlayerTurn, drafts, selectedTileId, gameState.board, placeTileAt, recallTileToRack]
  );

  // Pointer drag-and-drop listeners (works seamlessly on Android touch & desktop mouse)
  const findCellAtPoint = useCallback((clientX: number, clientY: number): { row: number; col: number } | null => {
    const el = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
    const cellEl = el?.closest('[data-row][data-col]') as HTMLElement | null;
    if (!cellEl) return null;
    const row = Number(cellEl.getAttribute('data-row'));
    const col = Number(cellEl.getAttribute('data-col'));
    if (Number.isNaN(row) || Number.isNaN(col)) return null;
    return { row, col };
  }, []);

  const handleRackPointerDown = useCallback(
    (e: React.PointerEvent, tile: Tile) => {
      if (!isPlayerTurn || e.button !== 0) return;
      setDrag({
        tile,
        source: 'rack',
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        moved: false,
      });
    },
    [isPlayerTurn]
  );

  const handleDraftPointerDown = useCallback(
    (e: React.PointerEvent, tile: Tile, row: number, col: number) => {
      if (!isPlayerTurn || e.button !== 0) return;
      setDrag({
        tile,
        source: 'board',
        originRow: row,
        originCol: col,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        moved: false,
      });
    },
    [isPlayerTurn]
  );

  useEffect(() => {
    if (!drag) return;

    const onMove = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
      const moved = drag.moved || dist > 8;
      setDrag((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY, moved } : null));
      if (moved) {
        setHoverCell(findCellAtPoint(e.clientX, e.clientY));
      }
    };

    const onUp = (e: PointerEvent) => {
      setHoverCell(null);
      if (drag.moved) {
        const cell = findCellAtPoint(e.clientX, e.clientY);
        if (cell) {
          placeTileAt(drag.tile.id, cell.row, cell.col);
        } else if (drag.source === 'rack') {
          // Check if dropped on another rack tile to reorder
          const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
          const targetSlot = el?.closest('[data-rack-tile-id]') as HTMLElement | null;
          const targetId = targetSlot?.getAttribute('data-rack-tile-id');
          if (targetId && targetId !== drag.tile.id) {
            setGameState((prev) => {
              const next = [...prev.playerRack];
              const fromIdx = next.findIndex((t) => t.id === drag.tile.id);
              const toIdx = next.findIndex((t) => t.id === targetId);
              if (fromIdx === -1 || toIdx === -1) return prev;
              const [movedTile] = next.splice(fromIdx, 1);
              next.splice(toIdx, 0, movedTile);
              return { ...prev, playerRack: next };
            });
          }
        } else if (drag.source === 'board') {
          // Dragged off board -> recall to rack
          recallTileToRack(drag.tile.id);
        }
      }
      setDrag(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [drag, findCellAtPoint, placeTileAt, recallTileToRack]);

  // Loading / Error UI
  if (!dictionary) {
    return (
      <div className="loading-screen">
        <div className="loading-tile-row" aria-hidden="true">
          <div className="loading-tile">W</div>
          <div className="loading-tile">O</div>
          <div className="loading-tile">R</div>
          <div className="loading-tile">D</div>
        </div>
        <h1 className="brand-title" style={{ marginTop: 8 }}>Scrabble</h1>
        <p className="sheet-desc" style={{ margin: 0 }}>
          {loadError ? `Error: ${loadError}` : 'Loading UK English dictionary for offline play…'}
        </p>
      </div>
    );
  }

  const selectedDraftTileId = drafts.some((d) => d.tileId === selectedTileId) ? selectedTileId : null;

  // Live preview bar content
  let previewClass = 'preview-bar';
  let previewContent: React.ReactNode = isPlayerTurn
    ? 'Tap or drag a tile onto the board'
    : gameState.status === 'finished'
    ? 'Match complete'
    : `${aiMeta.aiName} is thinking…`;

  if (isAIThinking) {
    previewClass = 'preview-bar thinking';
  } else if (drafts.length > 0 && validation) {
    if (validation.valid) {
      previewClass = 'preview-bar valid';
      previewContent = (
        <>
          <span>{validation.words.map((w) => w.word).join(' · ')}</span>
          <span className="preview-score-pill">+{validation.totalPoints}</span>
          {validation.isBingo && <span className="bingo-pill">BINGO +50</span>}
        </>
      );
    } else {
      previewClass = 'preview-bar invalid';
      previewContent = <span>{validation.error}</span>;
    }
  }

  return (
    <div className="app-shell">
      <div className="board-column">
        {/* Board */}
        <ScrabbleBoard
          board={gameState.board}
          drafts={drafts}
          playerRack={gameState.playerRack}
          lastMoveCells={gameState.lastMoveCells}
          selectedDraftTileId={selectedDraftTileId}
          hasSelection={Boolean(selectedTileId)}
          hoverCell={hoverCell}
          isZoomed={isZoomed}
          onToggleZoom={() => setIsZoomed((z) => !z)}
          onCellClick={handleBoardCellClick}
          onDraftPointerDown={handleDraftPointerDown}
          boardGridRef={boardGridRef}
        />
      </div>

      <div className="side-column">
        {/* Header */}
        <header className="top-header">
          <div className="brand-group">
            <h1 className="brand-title">Scrabble</h1>
            <span className="brand-dict">UK</span>
          </div>

          <div className="header-actions">
            <button
              type="button"
              id="large-text-btn"
              className={`icon-btn text-size-btn ${largeText ? 'active' : ''}`}
              aria-pressed={largeText}
              aria-label={largeText ? 'Disable larger text mode' : 'Enable larger text mode'}
              onClick={() => {
                setLargeText((prev) => {
                  const next = !prev;
                  showToast(next ? 'Larger text on' : 'Standard text size', 1600);
                  return next;
                });
              }}
            >
              <span>A+</span>
            </button>
            <button
              type="button"
              id="bag-count-btn"
              className="icon-btn bag-pill"
              onClick={() => setActiveSheet('bag')}
              aria-label={`Tile bag: ${gameState.bag.length} tiles remaining`}
            >
              <Package size={16} />
              <span>{gameState.bag.length}</span>
            </button>
            <button
              type="button"
              id="new-game-btn"
              className="icon-btn"
              onClick={() => setActiveSheet('new')}
              aria-label="New game and difficulty settings"
            >
              <SlidersHorizontal size={17} />
            </button>
          </div>
        </header>

        {/* Score Strip */}
        <section className="score-strip" aria-label="Scoreboard">
          <div className={`score-card ${isPlayerTurn ? 'active' : ''}`}>
            <div className="score-meta">
              <span className="score-name">
                {isPlayerTurn && <span className="turn-dot" />}
                You
              </span>
              <span className="score-sub">
                {gameState.playerRack.length} tiles
              </span>
            </div>
            <span className="score-value" id="player-score">{gameState.playerScore}</span>
          </div>

          <span className="score-vs">vs</span>

          <div className={`score-card ${!isPlayerTurn && gameState.status === 'playing' ? 'active' : ''}`}>
            <div className="score-meta">
              <span className="score-name">
                {isAIThinking && <span className="turn-dot pulse" />}
                {aiMeta.aiName}
              </span>
              <span className="score-sub">{aiMeta.label}</span>
            </div>
            <span className="score-value" id="ai-score">{gameState.aiScore}</span>
          </div>
        </section>

        {/* Live Preview */}
        <div className={previewClass} role="status" aria-live="polite" id="preview-bar">
          {previewContent}
        </div>

        {/* Rack */}
        <TileRack
          tiles={gameState.playerRack}
          draftTileIds={draftTileIds}
          selectedTileId={selectedTileId}
          draggingTileId={drag?.moved ? drag.tile.id : null}
          disabled={!isPlayerTurn}
          onTileTap={handleRackTileTap}
          onTilePointerDown={handleRackPointerDown}
          rackRef={rackRef}
        />

        {/* Action Bar */}
        <footer className="action-bar">
          {drafts.length > 0 ? (
            <button
              type="button"
              id="recall-btn"
              className="action-btn"
              onClick={handleRecallAll}
              disabled={!isPlayerTurn}
              aria-label="Recall placed tiles"
            >
              <RotateCcw size={17} />
              <span>Recall</span>
            </button>
          ) : (
            <button
              type="button"
              id="shuffle-btn"
              className="action-btn"
              onClick={handleShuffle}
              disabled={gameState.playerRack.length < 2}
              aria-label="Shuffle rack"
            >
              <Shuffle size={17} />
            </button>
          )}

          <button
            type="button"
            id="hint-btn"
            className="action-btn"
            onClick={handleHint}
            disabled={!isPlayerTurn}
            aria-label="Get a word hint"
          >
            <Sparkles size={17} />
            <span>Hint</span>
          </button>

          <button
            type="button"
            id="more-btn"
            className="action-btn"
            onClick={() => setActiveSheet('more')}
            aria-label="More turn options"
          >
            <MoreHorizontal size={19} />
          </button>

          <button
            type="button"
            id="play-btn"
            className="action-btn play-primary"
            disabled={!isPlayerTurn || !validation?.valid}
            onClick={handlePlay}
          >
            {validation?.valid ? `Play +${validation.totalPoints}` : 'Play'}
          </button>
        </footer>
      </div>

      {/* Floating Drag Ghost */}
      {drag?.moved && (
        <div
          className="drag-ghost"
          style={{ left: drag.x, top: drag.y }}
          aria-hidden="true"
        >
          <span>{drag.tile.isBlank ? '★' : drag.tile.letter}</span>
          {!drag.tile.isBlank && <span className="tile-val">{drag.tile.value}</span>}
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      {/* Sheets */}
      {(showInitialSetup || activeSheet === 'new') && (
        <NewGameSheet
          currentDifficulty={gameState.difficulty}
          canClose={!showInitialSetup}
          onClose={() => setActiveSheet(null)}
          onStart={handleStartNewGame}
        />
      )}

      {pendingBlank && (
        <BlankPickerSheet
          onCancel={() => setPendingBlank(null)}
          onPick={(letter) => {
            placeTileAt(pendingBlank.tileId, pendingBlank.row, pendingBlank.col, letter);
            setPendingBlank(null);
          }}
        />
      )}

      {activeSheet === 'exchange' && (
        <ExchangeSheet
          rack={gameState.playerRack}
          bagLength={gameState.bag.length}
          onConfirm={handleExchangeConfirm}
          onClose={() => setActiveSheet(null)}
        />
      )}

      {activeSheet === 'bag' && (
        <BagSheet
          board={gameState.board}
          playerRack={gameState.playerRack}
          bagLength={gameState.bag.length}
          onClose={() => setActiveSheet(null)}
        />
      )}

      {activeSheet === 'history' && (
        <HistorySheet
          history={gameState.history}
          aiName={aiMeta.aiName}
          onClose={() => setActiveSheet(null)}
        />
      )}

      {activeSheet === 'more' && (
        <MoreSheet
          bagLength={gameState.bag.length}
          isPlayerTurn={isPlayerTurn}
          onPass={handlePass}
          onOpenExchange={() => setActiveSheet('exchange')}
          onOpenHistory={() => setActiveSheet('history')}
          onOpenNewGame={() => setActiveSheet('new')}
          onClose={() => setActiveSheet(null)}
        />
      )}

      {gameState.status === 'finished' && gameState.endSummary && !showInitialSetup && activeSheet !== 'new' && (
        <GameOverSheet
          playerScore={gameState.playerScore}
          aiScore={gameState.aiScore}
          aiName={aiMeta.aiName}
          summary={gameState.endSummary}
          onRematch={() => handleStartNewGame(gameState.difficulty, !gameState.playerGoesFirst)}
          onChangeDifficulty={() => setActiveSheet('new')}
        />
      )}
    </div>
  );
}

export default App;
