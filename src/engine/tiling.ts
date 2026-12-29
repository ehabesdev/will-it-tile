import { mod, pack, unpackX, unpackY } from './grid.ts';
import { Neighbourhood, placeKey, type Placement } from './neighbourhood.ts';
import type { Shape } from './shape.ts';

/** A periodic tiling: `tiles`, shifted by the `periods` vectors, cover the plane. */
export interface Tiling {
  readonly periods: readonly [readonly [number, number], readonly [number, number]];
  readonly tiles: readonly Placement[];
}

export interface TilingAnswer {
  tiling: Tiling | null;
  /** If false, one of the limits was hit, and null does not mean "impossible with this many tiles". */
  exhausted: boolean;
}

/** A cell in units of translation: (ux, uy) and its position inside the unit. */
type Local = readonly [ux: number, uy: number, part: number];

/**
 * Search for periodic tilings. It tries every lattice whose fundamental domain holds exactly `copies`
 * tiles. A lattice turns the plane into a finite torus; the search starts with tile 0 and always grows
 * by covering an open cell on the edge of the tiles already laid. If the torus fills up, the result is
 * a real tiling; if every lattice is exhausted, no tiling with this number of tiles exists.
 *
 * Pairs known to be impossible side by side (from the neighbour depths) are never tried.
 */
export class TilingSearch {
  private readonly shape: Shape;
  private readonly cells: Local[][];
  private readonly halo: Local[][];
  /** fits[o][h * orientations * size + p * size + n]: can cell n of orientation p cover halo cell h of o? */
  private readonly fits: Uint8Array[];
  /** The same as a list: the (p * size + n) values that can cover halo cell h of o. */
  private readonly options: number[][][];

  constructor(hood: Neighbourhood) {
    const { grid, size, orientations } = this.shape = hood.shape, s = grid.step, width = orientations.length * size;
    const local = (c: number): Local => {
      const x = unpackX(c), y = unpackY(c);
      return [Math.floor(x / s), Math.floor(y / s), grid.cellsPerUnit === 1 ? 0 : mod(x, 3) - 1];
    };
    this.cells = orientations.map((o) => o.cells.map(local));
    this.halo = orientations.map((o) => o.halo.map(local));
    this.fits = orientations.map((o) => new Uint8Array(o.halo.length * width));
    this.options = orientations.map((a, o) => a.halo.map((h, hi) => {
      const list: number[] = [];
      orientations.forEach((b, p) => b.cells.forEach((c, n) => {
        const i = hood.index[o].get(placeKey(p, h - c));
        if (i === undefined || !hood.possible(i)) return;
        this.fits[o][hi * width + p * size + n] = 1;
        list.push(p * size + n);
      }));
      return list;
    }));
  }

  find(copies: number, limits: { nodes?: number; deadline?: number } = {}): TilingAnswer {
    const { nodes: nodeLimit = 100_000, deadline = Infinity } = limits;
    const { grid, size, orientations } = this.shape, s = grid.step, perUnit = grid.cellsPerUnit;
    const units = (copies * size) / perUnit, width = orientations.length * size;
    if (!Number.isInteger(units) || this.options[0].some((l) => l.length === 0)) return { tiling: null, exhausted: true };
    /** The tile cell covering each torus cell, as (orientation * size + n) + 1; 0 if none. */
    const owner = new Int32Array(copies * size);
    let exhausted = true;

    for (let a = 1; a <= units; a++) {
      if (units % a) continue;
      const d = units / a;
      for (let b = 0; b < a; b++) {
        if (Date.now() > deadline) return { tiling: null, exhausted: false };
        // The lattice: (a, 0) and (b, d) in units of translation.
        const torus = (x: number, y: number, part: number): number => {
          const q = Math.floor(y / d);
          return (mod(x - q * b, a) * d + (y - q * d)) * perUnit + part;
        };
        const placed: [o: number, x: number, y: number][] = [];
        const lift = (o: number, x: number, y: number, count = size): void => {
          for (let n = 0; n < count; n++) { const [u, v, k] = this.cells[o][n]; owner[torus(u + x, v + y, k)] = 0; }
        };
        /** Lays the tile; if there is no room or it clashes with a neighbour, takes it back and returns false. */
        const put = (o: number, x: number, y: number): boolean => {
          for (let n = 0; n < size; n++) {
            const [u, v, k] = this.cells[o][n], c = torus(u + x, v + y, k);
            if (owner[c]) { lift(o, x, y, n); return false; }
            owner[c] = o * size + n + 1;
          }
          for (let h = 0; h < this.halo[o].length; h++) {
            const [u, v, k] = this.halo[o][h], w = owner[torus(u + x, v + y, k)];
            if (w && !this.fits[o][h * width + w - 1]) { lift(o, x, y); return false; }
          }
          return true;
        };

        let nodes = 0;
        const grow = (): boolean => {
          if (placed.length === copies) return true;
          if (++nodes > nodeLimit || ((nodes & 63) === 0 && Date.now() > deadline)) { nodes = nodeLimit + 1; return false; }
          let best: [number, number, number][] | null = null;
          for (const [o, x, y] of placed) for (let h = 0; h < this.halo[o].length; h++) {
            const [u, v, k] = this.halo[o][h];
            if (owner[torus(u + x, v + y, k)]) continue;
            const ways: [number, number, number][] = [];
            for (const w of this.options[o][h]) {
              const p = Math.floor(w / size), [cu, cv] = this.cells[p][w - p * size], px = u + x - cu, py = v + y - cv;
              if (!put(p, px, py)) continue;
              lift(p, px, py);
              ways.push([p, px, py]);
              if (best && ways.length >= best.length) break;
            }
            if (!best || ways.length < best.length) best = ways;
            if (best.length === 0) return false;
          }
          for (const [o, x, y] of best!) {
            put(o, x, y);
            placed.push([o, x, y]);
            if (grow()) return true;
            placed.pop();
            lift(o, x, y);
            if (nodes > nodeLimit) return false;
          }
          return false;
        };

        if (!put(0, 0, 0)) continue;
        placed.push([0, 0, 0]);
        if (grow()) {
          return {
            tiling: { periods: [[a * s, 0], [b * s, d * s]], tiles: placed.map(([orientation, x, y]) => ({ orientation, shift: pack(x * s, y * s) })) },
            exhausted,
          };
        }
        lift(0, 0, 0);
        if (nodes > nodeLimit) exhausted = false;
      }
    }
    return { tiling: null, exhausted };
  }
}

/** For one-off use. */
export const findTiling = (shape: Shape, copies: number): TilingAnswer => new TilingSearch(new Neighbourhood(shape)).find(copies);

/** Checks a tiling independently of the search: every cell in a wide window must be covered exactly once. */
export function checkTiling(shape: Shape, tiling: Tiling): string | null {
  const { grid, size, orientations } = shape;
  const [[ax, ay], [bx, by]] = tiling.periods;
  const area = (Math.abs(ax * by - ay * bx) / (grid.step * grid.step)) * grid.cellsPerUnit;
  if (area !== tiling.tiles.length * size) return 'the area of the fundamental domain does not match the number of tiles';
  const R = 2 * size * grid.step, count = new Map<number, number>();
  // As ay = 0, j scans the window's y range and i its x range.
  if (ay !== 0 || ax <= 0 || by <= 0) return 'unexpected form of lattice';
  for (const t of tiling.tiles) for (const c0 of orientations[t.orientation].cells) {
    const x0 = unpackX(c0 + t.shift), y0 = unpackY(c0 + t.shift);
    for (let j = Math.ceil((-R - y0) / by); y0 + j * by <= R; j++) {
      const xj = x0 + j * bx, y = y0 + j * by;
      for (let i = Math.ceil((-R - xj) / ax); xj + i * ax <= R; i++) {
        const key = pack(xj + i * ax, y);
        count.set(key, (count.get(key) ?? 0) + 1);
      }
    }
  }
  for (let x = -R; x <= R; x++) for (let y = -R; y <= R; y++) {
    if (grid.isCell(x, y) && count.get(pack(x, y)) !== 1) return `cell (${x}, ${y}) is covered ${count.get(pack(x, y)) ?? 0} times`;
  }
  return null;
}
