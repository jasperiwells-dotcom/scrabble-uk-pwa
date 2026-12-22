import React, { useState } from 'react';
import { History, RefreshCw, SkipForward, Trophy, X } from 'lucide-react';
import { ALPHABET, DIFFICULTY_META, LETTER_DISTRIBUTION } from '../game/constants';
import { canExchangeTiles, getRemainingBagCounts } from '../game/engine';
import type { BoardCell, Difficulty, EndGameSummary, HistoryEntry, Tile } from '../game/types';

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'expert'];

export const NewGameSheet: React.FC<{
  currentDifficulty: Difficulty;
  onStart: (difficulty: Difficulty, playerFirst: boolean) => void;
  onClose?: () => void;
  canClose: boolean;
}> = ({ currentDifficulty, onStart, onClose, canClose }) => {
  const [selected, setSelected] = useState<Difficulty>(currentDifficulty);
  const [playerFirst, setPlayerFirst] = useState(true);

  return (
    <div className="sheet-backdrop" onClick={canClose ? onClose : undefined}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2 className="sheet-title">{canClose ? 'New Game' : 'Play Scrabble'}</h2>
          {canClose && onClose && (
            <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          )}
        </div>
        <p className="sheet-desc">
          Standard UK rules (Collins / SOWPODS). Your opponent draws from the exact same tile bag and never peeks at your rack.
        </p>

        <div className="diff-list">
          {DIFFICULTIES.map((diff) => {
            const meta = DIFFICULTY_META[diff];
            const isSel = selected === diff;
            return (
              <button
                key={diff}
                type="button"
                id={`diff-${diff}`}
                className={`diff-card ${isSel ? 'selected' : ''}`}
                onClick={() => setSelected(diff)}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="diff-name">{meta.label}</span>
                    <span className="diff-ai">vs {meta.aiName}</span>
                  </div>
                  <div className="diff-sub">{meta.description}</div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="segmented" role="group" aria-label="Who goes first">
          <button
            type="button"
            className={`seg-btn ${playerFirst ? 'active' : ''}`}
            onClick={() => setPlayerFirst(true)}
          >
            You go first
          </button>
          <button
            type="button"
            className={`seg-btn ${!playerFirst ? 'active' : ''}`}
            onClick={() => setPlayerFirst(false)}
          >
            {DIFFICULTY_META[selected].aiName} goes first
          </button>
        </div>

        <button
          type="button"
          id="start-game-btn"
          className="primary-cta"
          onClick={() => onStart(selected, playerFirst)}
        >
          Start Match
        </button>
      </div>
    </div>
  );
};

export const BlankPickerSheet: React.FC<{
  onPick: (letter: string) => void;
  onCancel: () => void;
}> = ({ onPick, onCancel }) => (
  <div className="sheet-backdrop" onClick={onCancel}>
    <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
      <div className="sheet-header">
        <h2 className="sheet-title">Choose a blank letter</h2>
        <button type="button" className="sheet-close" onClick={onCancel} aria-label="Cancel">
          <X size={18} />
        </button>
      </div>
      <p className="sheet-desc">Blank tiles are worth 0 points, but still trigger double and triple word multipliers.</p>
      <div className="alpha-grid">
        {ALPHABET.map((letter) => (
          <button key={letter} type="button" className="alpha-btn" onClick={() => onPick(letter)}>
            {letter}
          </button>
        ))}
      </div>
    </div>
  </div>
);

export const ExchangeSheet: React.FC<{
  rack: Tile[];
  bagLength: number;
  onConfirm: (tileIds: string[]) => void;
  onClose: () => void;
}> = ({ rack, bagLength, onConfirm, onClose }) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const toggle = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2 className="sheet-title">Exchange Tiles</h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <p className="sheet-desc">
          Select 1 to {rack.length} tiles to swap with the bag ({bagLength} left). This uses your turn.
        </p>
        <div className="exchange-grid">
          {rack.map((t) => {
            const active = selectedIds.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                className={`exchange-tile ${active ? 'selected' : ''}`}
                onClick={() => toggle(t.id)}
              >
                <span>{t.isBlank ? '★' : t.letter}</span>
                {!t.isBlank && <span className="tile-val">{t.value}</span>}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="primary-cta"
          disabled={selectedIds.length === 0}
          onClick={() => onConfirm(selectedIds)}
        >
          Swap {selectedIds.length || ''} {selectedIds.length === 1 ? 'Tile' : 'Tiles'}
        </button>
        <button type="button" className="secondary-cta" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
};

export const BagSheet: React.FC<{
  board: BoardCell[][];
  playerRack: Tile[];
  bagLength: number;
  onClose: () => void;
}> = ({ board, playerRack, bagLength, onClose }) => {
  const counts = getRemainingBagCounts(board, playerRack);
  const letters = [...ALPHABET, ''];

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2 className="sheet-title">Unseen Tiles ({bagLength} in bag)</h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <p className="sheet-desc">
          Letters remaining outside the board and your rack (includes both the bag and your opponent’s rack).
        </p>
        <div className="bag-grid">
          {letters.map((letter) => {
            const c = counts[letter] ?? 0;
            const total = LETTER_DISTRIBUTION[letter].count;
            return (
              <div key={letter || 'BLANK'} className={`bag-chip ${c === 0 ? 'zero' : ''}`}>
                <span className="bag-chip-letter">{letter || '★'}</span>
                <span className="bag-chip-count">
                  {c}/{total}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const HistorySheet: React.FC<{
  history: HistoryEntry[];
  aiName: string;
  onClose: () => void;
}> = ({ history, aiName, onClose }) => (
  <div className="sheet-backdrop" onClick={onClose}>
    <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
      <div className="sheet-header">
        <h2 className="sheet-title">Move History</h2>
        <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </div>
      {history.length === 0 ? (
        <p className="sheet-desc">No moves played yet.</p>
      ) : (
        <div className="history-list">
          {history.map((entry) => (
            <div key={entry.id} className="history-row">
              <div>
                <div className="history-words">
                  {entry.action === 'play' && entry.words.join(' · ')}
                  {entry.action === 'pass' && 'Passed turn'}
                  {entry.action === 'exchange' && `Exchanged ${entry.exchangedCount} tile${entry.exchangedCount === 1 ? '' : 's'}`}
                  {entry.isBingo && <span className="bingo-pill" style={{ marginLeft: 6 }}>+50</span>}
                </div>
                <div className="history-meta">
                  Turn {entry.turnNumber} · {entry.actor === 'player' ? 'You' : aiName}
                </div>
              </div>
              <div className="history-pts">{entry.action === 'play' ? `+${entry.points}` : '—'}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  </div>
);

export const MoreSheet: React.FC<{
  bagLength: number;
  isPlayerTurn: boolean;
  onPass: () => void;
  onOpenExchange: () => void;
  onOpenHistory: () => void;
  onOpenNewGame: () => void;
  onClose: () => void;
}> = ({ bagLength, isPlayerTurn, onPass, onOpenExchange, onOpenHistory, onOpenNewGame, onClose }) => {
  const canSwap = canExchangeTiles(bagLength) && isPlayerTurn;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2 className="sheet-title">Turn Options</h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="menu-stack">
          <button
            type="button"
            className="menu-item"
            disabled={!canSwap}
            onClick={() => {
              onClose();
              onOpenExchange();
            }}
          >
            <RefreshCw size={18} />
            <div>
              <div>Exchange tiles</div>
              <div className="menu-item-sub">
                {canSwap ? `Swap 1–7 tiles (${bagLength} in bag)` : 'Requires at least 7 tiles in bag'}
              </div>
            </div>
          </button>

          <button
            type="button"
            className="menu-item"
            disabled={!isPlayerTurn}
            onClick={() => {
              onClose();
              onPass();
            }}
          >
            <SkipForward size={18} />
            <div>
              <div>Pass turn</div>
              <div className="menu-item-sub">6 consecutive scoreless turns ends the match</div>
            </div>
          </button>

          <button
            type="button"
            className="menu-item"
            onClick={() => {
              onClose();
              onOpenHistory();
            }}
          >
            <History size={18} />
            <div>
              <div>Move history</div>
              <div className="menu-item-sub">Review every word and score played</div>
            </div>
          </button>

          <button
            type="button"
            className="menu-item"
            onClick={() => {
              onClose();
              onOpenNewGame();
            }}
          >
            <Trophy size={18} />
            <div>
              <div>New match / Difficulty</div>
              <div className="menu-item-sub">Switch between Easy, Medium, Hard, and Expert</div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};

export const GameOverSheet: React.FC<{
  playerScore: number;
  aiScore: number;
  aiName: string;
  summary: EndGameSummary;
  onRematch: () => void;
  onChangeDifficulty: () => void;
}> = ({ playerScore, aiScore, aiName, summary, onRematch, onChangeDifficulty }) => {
  const title =
    summary.winner === 'player'
      ? 'You won!'
      : summary.winner === 'ai'
      ? `${aiName} wins`
      : 'It’s a draw';

  const reasonText =
    summary.reason === 'bag_empty_out'
      ? 'Game ended because a player emptied their rack with an empty bag.'
      : 'Game ended after 6 consecutive scoreless turns.';

  const fmtAdj = (v: number) => (v > 0 ? `+${v} rack adj.` : v < 0 ? `${v} rack adj.` : '0 adj.');

  return (
    <div className="sheet-backdrop">
      <div className="sheet-panel">
        <div className="sheet-header" style={{ justifyContent: 'center' }}>
          <h2 className="sheet-title">{title}</h2>
        </div>
        <p className="sheet-desc" style={{ textAlign: 'center' }}>{reasonText}</p>
        <div className="summary-scores">
          <div className={`summary-box ${summary.winner === 'player' ? 'winner' : ''}`}>
            <div className="summary-box-label">You</div>
            <div className="summary-box-score">{playerScore}</div>
            <div className="summary-box-adj">{fmtAdj(summary.playerAdjustment)}</div>
          </div>
          <div className={`summary-box ${summary.winner === 'ai' ? 'winner' : ''}`}>
            <div className="summary-box-label">{aiName}</div>
            <div className="summary-box-score">{aiScore}</div>
            <div className="summary-box-adj">{fmtAdj(summary.aiAdjustment)}</div>
          </div>
        </div>
        <button type="button" className="primary-cta" onClick={onRematch}>
          Play Again
        </button>
        <button type="button" className="secondary-cta" onClick={onChangeDifficulty}>
          Change Difficulty
        </button>
      </div>
    </div>
  );
};
