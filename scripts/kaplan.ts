import { readFileSync, readdirSync } from 'node:fs';
import { GRIDS, pack, type Grid, type GridName } from '../src/engine/grid.ts';

export interface Reference { grid: Grid; file: string; cells: number[]; hc: number; hh: number }

/** Kaplan's text files: one line of coordinates, then one line "Hc = .. Hh = ..". */
export function readKaplan(path: string): Reference[] {
  const file = path.split(/[\\/]/).pop()!;
  const grid = GRIDS[file.replace(/^\d+/, '').split('_')[0] as GridName];
  const off = grid.name === 'iamond' ? 1 : 0; // his origin is the centre of a triangle, ours is a vertex
  const lines = readFileSync(path, 'utf8').split(/\r?\n/).filter((l) => l.trim());
  const out: Reference[] = [];
  for (let i = 0; i < lines.length; i += 2) {
    const v = lines[i].trim().split(/\s+/).map(Number), cells: number[] = [];
    for (let j = 0; j < v.length; j += 2) cells.push(pack(v[j] + off, v[j + 1] + off));
    const m = /Hc = (\d+)\s+Hh = (\d+)/.exec(lines[i + 1])!;
    out.push({ grid, file, cells, hc: +m[1], hh: +m[2] });
  }
  return out;
}

export const kaplanFiles = (dir: string): string[] => readdirSync(dir).filter((f) => f.endsWith('.txt')).sort();
