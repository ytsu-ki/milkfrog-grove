import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { countNonEmptyCells, parseCsv, parseCsvMap } from '../src/mapLoader';
import {
  BOUNDARY_TILE_ID,
  ENTITY_IDS,
  FUNCTIONAL_MAP_KEYS,
  TILESIZE,
} from '../src/settings';

const MAP_DIR = resolve(process.cwd(), 'public/assets/map');

function readMapCsv(fileName: string): string {
  return readFileSync(resolve(MAP_DIR, fileName), 'utf-8');
}

describe('mapLoader.parseCsv', () => {
  it('handles CRLF, LF, UTF-8 BOM, whitespace, and trailing blank lines', () => {
    const raw = '\uFEFF-1, 395 ,-1\r\n8,9,10\n\n  \r\n';
    expect(parseCsv(raw)).toEqual([
      ['-1', '395', '-1'],
      ['8', '9', '10'],
    ]);
  });

  it('validates real map dimensions (50 rows x 57 cols) across all 4 functional CSVs', () => {
    for (const fileName of Object.values(FUNCTIONAL_MAP_KEYS)) {
      const grid = parseCsv(readMapCsv(fileName));
      expect(grid).toHaveLength(50);
      for (const row of grid) {
        expect(row).toHaveLength(57);
      }
    }
  });

  it('parses map_FloorBlocks.csv with exactly 325 boundary cells (all "395")', () => {
    const raw = readMapCsv(FUNCTIONAL_MAP_KEYS.boundary);
    const grid = parseCsv(raw);
    const cells = parseCsvMap(raw);

    expect(countNonEmptyCells(grid)).toBe(325);
    expect(cells).toHaveLength(325);
    expect(cells.every((cell) => cell.value === BOUNDARY_TILE_ID)).toBe(true);
  });

  it('parses map_Grass.csv with exactly 137 grass cells (all in "8" | "9" | "10")', () => {
    const raw = readMapCsv(FUNCTIONAL_MAP_KEYS.grass);
    const cells = parseCsvMap(raw);
    const allowed = new Set(['8', '9', '10']);

    expect(cells).toHaveLength(137);
    expect(cells.every((cell) => allowed.has(cell.value))).toBe(true);
  });

  it('parses map_Objects.csv with exactly 91 object cells (integer IDs 1..20)', () => {
    const raw = readMapCsv(FUNCTIONAL_MAP_KEYS.object);
    const cells = parseCsvMap(raw);

    expect(cells).toHaveLength(91);
    for (const cell of cells) {
      const id = Number(cell.value);
      expect(Number.isInteger(id)).toBe(true);
      expect(id).toBeGreaterThanOrEqual(1);
      expect(id).toBeLessThanOrEqual(20);
    }
  });

  it('parses map_Entities.csv with exact counts and player spawn at (33, 21) -> (2112, 1344)', () => {
    const raw = readMapCsv(FUNCTIONAL_MAP_KEYS.entities);
    const cells = parseCsvMap(raw);

    expect(cells).toHaveLength(36);

    const players = cells.filter((c) => c.value === ENTITY_IDS.player);
    const bamboos = cells.filter((c) => c.value === ENTITY_IDS.bamboo);
    const spirits = cells.filter((c) => c.value === ENTITY_IDS.spirit);
    const raccoons = cells.filter((c) => c.value === ENTITY_IDS.raccoon);
    const squids = cells.filter((c) => c.value === ENTITY_IDS.squid);

    expect(players).toHaveLength(1);
    expect(players[0]).toMatchObject({
      col: 33,
      row: 21,
      x: 33 * TILESIZE,
      y: 21 * TILESIZE,
      value: '394',
    });
    expect(players[0].x).toBe(2112);
    expect(players[0].y).toBe(1344);

    expect(bamboos).toHaveLength(17);
    expect(spirits).toHaveLength(4);
    expect(raccoons).toHaveLength(2);
    expect(squids).toHaveLength(12);
  });
});
