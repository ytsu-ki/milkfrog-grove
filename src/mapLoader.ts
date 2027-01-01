import { EMPTY_TILE_ID, TILESIZE } from './settings';

export type CsvGrid = string[][];

export interface MapCell {
  col: number;
  row: number;
  x: number;
  y: number;
  value: string;
}

/**
 * Parses a Tiled CSV map string into a 2D array of trimmed cell strings.
 * Handles UTF-8 BOM, CRLF/LF line endings, and trailing blank lines cleanly.
 */
export function parseCsv(text: string): CsvGrid {
  const normalized = text.replace(/^\uFEFF/, '');
  const lines = normalized.split(/\r?\n/);
  const rows: CsvGrid = [];

  for (const line of lines) {
    if (line.trim().length === 0) {
      continue;
    }
    rows.push(line.split(',').map((cell) => cell.trim()));
  }

  return rows;
}

/**
 * Parses a CSV map and returns all non-empty cells with their grid and world pixel coordinates.
 */
export function parseCsvMap(
  text: string,
  tileSize: number = TILESIZE,
  emptyValue: string = EMPTY_TILE_ID,
): MapCell[] {
  const grid = parseCsv(text);
  const cells: MapCell[] = [];

  for (let row = 0; row < grid.length; row++) {
    const rowCells = grid[row];
    for (let col = 0; col < rowCells.length; col++) {
      const value = rowCells[col];
      if (value !== emptyValue) {
        cells.push({
          col,
          row,
          x: col * tileSize,
          y: row * tileSize,
          value,
        });
      }
    }
  }

  return cells;
}

export function countNonEmptyCells(
  grid: CsvGrid,
  emptyValue: string = EMPTY_TILE_ID,
): number {
  let count = 0;
  for (const row of grid) {
    for (const cell of row) {
      if (cell !== emptyValue) {
        count++;
      }
    }
  }
  return count;
}
