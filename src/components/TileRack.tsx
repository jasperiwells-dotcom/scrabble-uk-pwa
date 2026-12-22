import React from 'react';
import { RACK_SIZE } from '../game/constants';
import type { Tile } from '../game/types';

interface TileRackProps {
  tiles: Tile[];
  draftTileIds: Set<string>;
  selectedTileId: string | null;
  draggingTileId: string | null;
  disabled: boolean;
  onTileTap: (tile: Tile) => void;
  onTilePointerDown: (e: React.PointerEvent, tile: Tile) => void;
  rackRef: React.RefObject<HTMLDivElement | null>;
}

export const TileRack: React.FC<TileRackProps> = ({
  tiles,
  draftTileIds,
  selectedTileId,
  draggingTileId,
  disabled,
  onTileTap,
  onTilePointerDown,
  rackRef,
}) => {
  const availableTiles = tiles.filter((t) => !draftTileIds.has(t.id));
  const emptyCount = Math.max(0, RACK_SIZE - availableTiles.length);

  return (
    <div className="rack-wrapper">
      <div className="rack-tray" ref={rackRef} aria-label="Your tile rack">
        {availableTiles.map((tile) => {
          const isSelected = selectedTileId === tile.id;
          const isDragging = draggingTileId === tile.id;
          return (
            <div key={tile.id} className="rack-slot" data-rack-tile-id={tile.id}>
              <div
                className={`rack-tile ${tile.isBlank ? 'is-blank' : ''} ${
                  isSelected ? 'selected' : ''
                } ${isDragging ? 'dragging' : ''}`}
                role="button"
                tabIndex={disabled ? -1 : 0}
                aria-label={tile.isBlank ? 'Blank tile' : `${tile.letter}, ${tile.value} points`}
                onPointerDown={(e) => {
                  if (disabled) return;
                  onTilePointerDown(e, tile);
                }}
                onClick={() => {
                  if (disabled) return;
                  onTileTap(tile);
                }}
              >
                {tile.isBlank ? (
                  <span className="blank-ring" aria-hidden="true" />
                ) : (
                  <>
                    <span className="tile-letter">{tile.letter}</span>
                    <span className="tile-val">{tile.value}</span>
                  </>
                )}
              </div>
            </div>
          );
        })}
        {Array.from({ length: emptyCount }, (_, idx) => (
          <div key={`empty_${idx}`} className="rack-slot empty" aria-hidden="true" />
        ))}
      </div>
    </div>
  );
};
