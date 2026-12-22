import React, { useEffect, useRef } from 'react';
import { Maximize2, Minimize2, Star } from 'lucide-react';
import { BOARD_SIZE } from '../game/constants';
import { getDisplayLetter } from '../game/engine';
import type { BoardCell, BonusType, DraftPlacement, Tile } from '../game/types';

interface ScrabbleBoardProps {
  board: BoardCell[][];
  drafts: DraftPlacement[];
  playerRack: Tile[];
  lastMoveCells: Array<{ row: number; col: number }>;
  selectedDraftTileId: string | null;
  hasSelection: boolean;
  hoverCell: { row: number; col: number } | null;
  isZoomed: boolean;
  onToggleZoom: () => void;
  onCellClick: (row: number, col: number) => void;
  onDraftPointerDown: (e: React.PointerEvent, tile: Tile, row: number, col: number) => void;
  boardGridRef: React.RefObject<HTMLDivElement | null>;
}

function getBonusLabel(bonus: BonusType): string | null {
  if (bonus === 'TW') return '3W';
  if (bonus === 'DW') return '2W';
  if (bonus === 'TL') return '3L';
  if (bonus === 'DL') return '2L';
  return null;
}

export const ScrabbleBoard: React.FC<ScrabbleBoardProps> = ({
  board,
  drafts,
  playerRack,
  lastMoveCells,
  selectedDraftTileId,
  hasSelection,
  hoverCell,
  isZoomed,
  onToggleZoom,
  onCellClick,
  onDraftPointerDown,
  boardGridRef,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastTapRef = useRef<number>(0);
  const [fitSize, setFitSize] = React.useState(356);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const styles = window.getComputedStyle(el);
      const padX = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
      const padY = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
      const innerW = Math.max(240, rect.width - padX - 8);
      const innerH = Math.max(240, rect.height - padY - 8);
      const s = Math.min(innerW, innerH, 960);
      setFitSize(Math.floor(s));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Center board smoothly when zooming in
  useEffect(() => {
    const sc = scrollRef.current;
    if (!sc || !isZoomed) return;
    requestAnimationFrame(() => {
      const targetX = (sc.scrollWidth - sc.clientWidth) / 2;
      const targetY = (sc.scrollHeight - sc.clientHeight) / 2;
      sc.scrollTo({ left: targetX, top: targetY, behavior: 'smooth' });
    });
  }, [isZoomed]);

  const draftByCell = new Map<string, { draft: DraftPlacement; tile: Tile }>();
  const rackMap = new Map(playerRack.map((t) => [t.id, t]));
  for (const d of drafts) {
    const tile = rackMap.get(d.tileId);
    if (tile) draftByCell.set(`${d.row},${d.col}`, { draft: d, tile });
  }

  const lastAiSet = new Set(lastMoveCells.map((c) => `${c.row},${c.col}`));
  const zoomFactor = fitSize >= 600 ? 1.55 : 1.85;
  const boardPx = isZoomed ? Math.round(fitSize * zoomFactor) : fitSize;

  const handleEmptyCellTap = (row: number, col: number) => {
    if (hasSelection) {
      onCellClick(row, col);
      return;
    }
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      onToggleZoom();
      lastTapRef.current = 0;
    } else {
      lastTapRef.current = now;
      onCellClick(row, col);
    }
  };

  return (
    <div className="board-viewport" ref={viewportRef}>
      <div
        className={`board-scroll-container ${isZoomed ? 'zoomed' : ''}`}
        ref={scrollRef}
      >
        <div
          className="board-frame"
          style={{ width: `${boardPx}px`, height: `${boardPx}px` }}
        >
          <div className="board-grid" ref={boardGridRef} role="grid" aria-label="Scrabble board">
            {Array.from({ length: BOARD_SIZE }, (_, row) =>
              Array.from({ length: BOARD_SIZE }, (_, col) => {
                const cell = board[row][col];
                const key = `${row},${col}`;
                const draftInfo = draftByCell.get(key);
                const committed = cell.tile;
                const isDropTarget = hoverCell?.row === row && hoverCell?.col === col && !committed;
                const isLastAi = !draftInfo && lastAiSet.has(key);
                const bonusClass = cell.bonus ? `bonus-${cell.bonus}` : '';
                const bonusLabel = getBonusLabel(cell.bonus);

                return (
                  <div
                    key={key}
                    className={`board-cell ${bonusClass} ${isDropTarget ? 'drop-target' : ''} ${
                      hasSelection && !committed ? 'placeable' : ''
                    }`}
                    data-row={row}
                    data-col={col}
                    role="gridcell"
                    aria-label={`Row ${row + 1} Column ${col + 1}`}
                    onClick={() => handleEmptyCellTap(row, col)}
                  >
                    {!committed && !draftInfo && cell.bonus === 'CENTER' && (
                      <Star className="star-icon" size={isZoomed ? 15 : 11} fill="currentColor" strokeWidth={1.5} />
                    )}
                    {!committed && !draftInfo && bonusLabel && (
                      <span className="bonus-label">{bonusLabel}</span>
                    )}

                    {committed && (
                      <div
                        className={`board-tile ${committed.isBlank ? 'is-blank' : ''} ${
                          isLastAi ? 'last-ai' : ''
                        }`}
                      >
                        <span className="tile-letter">{getDisplayLetter(committed)}</span>
                        {!committed.isBlank && <span className="tile-val">{committed.value}</span>}
                      </div>
                    )}

                    {draftInfo && (
                      <div
                        className={`board-tile draft ${draftInfo.tile.isBlank ? 'is-blank' : ''} ${
                          selectedDraftTileId === draftInfo.tile.id ? 'selected' : ''
                        }`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onDraftPointerDown(e, draftInfo.tile, row, col);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onCellClick(row, col);
                        }}
                      >
                        <span className="tile-letter">
                          {getDisplayLetter(draftInfo.tile, draftInfo.draft.assignedLetter)}
                        </span>
                        {!draftInfo.tile.isBlank && (
                          <span className="tile-val">{draftInfo.tile.value}</span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <button
        type="button"
        className="zoom-fab"
        id="zoom-toggle-btn"
        onClick={onToggleZoom}
        aria-label={isZoomed ? 'Zoom out board' : 'Zoom in board'}
      >
        {isZoomed ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        <span>{isZoomed ? '1×' : 'Zoom'}</span>
      </button>
    </div>
  );
};
