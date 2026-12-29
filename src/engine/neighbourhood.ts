import { mod, unpackX } from './grid.ts';
import { normalize, transform, type Shape } from './shape.ts';

/** Where a tile lies: which orientation, and how far it is shifted. */
export interface Placement { readonly orientation: number; readonly shift: number }

const PLACE = 16;
/** A unique key for a placement. */
export const placeKey = (o: number, shift: number): number => shift * PLACE + o;

/** The cells covered by a tile. */
export const cellsOf = (shape: Shape, t: Placement): number[] => shape.orientations[t.orientation].cells.map((c) => c + t.shift);

/** Cells that touch the patch but are covered neither by it nor by the `extra` tiles. */
export function openAround(shape: Shape, patch: readonly Placement[], extra: readonly Placement[] = []): number[] {
  const filled = new Set([...patch, ...extra].flatMap((t) => cellsOf(shape, t)));
  const open = new Set(patch.flatMap((t) => shape.orientations[t.orientation].halo.map((h) => h + t.shift)));
  return [...open].filter((h) => !filled.has(h)).sort((a, b) => a - b);
}

/**
 * All tiles that touch a tile without overlapping it. The neighbours are numbered for orientation 0;
 * `at[o][i]` is what neighbour i becomes for a tile in orientation o.
 *
 * `depth[i]`: how many times the middle tile can be surrounded at most when neighbour i is next to it
 * (a known upper bound). In a patch with n rings, a tile in ring j is surrounded n - j times, so it
 * can only have neighbours with depth >= n - j. This bound keeps the number of candidates down.
 */
export class Neighbourhood {
  readonly shape: Shape;
  readonly at: Placement[][];
  readonly index: Map<number, number>[];
  /** The number of the same pair as seen from the neighbour. */
  readonly reverse: number[];
  readonly depth: number[];

  constructor(shape: Shape) {
    const { grid, orientations } = shape;
    this.shape = shape;
    const base: Placement[] = [], seen = new Set<number>(), own = new Set(orientations[0].cells);
    for (const h of orientations[0].halo) orientations.forEach((b, orientation) => {
      for (const c of b.cells) {
        const shift = h - c, key = placeKey(orientation, shift);
        if (seen.has(key) || (grid.step !== 1 && mod(unpackX(shift), grid.step) !== 0)) continue;
        seen.add(key);
        if (!b.cells.some((e) => own.has(e + shift))) base.push({ orientation, shift });
      }
    });

    const byCells = new Map(orientations.map((o, i) => [o.cells.join(), i]));
    const locate = (cells: number[]): Placement => {
      const norm = normalize(grid, cells);
      return { orientation: byCells.get(norm.join())!, shift: Math.min(...cells) - norm[0] };
    };
    this.at = orientations.map(() => []);
    for (const m of grid.matrices) {
      const self = locate(orientations[0].cells.map((c) => transform(m, c)));
      const row = this.at[self.orientation];
      if (row.length) continue;
      for (const n of base) {
        const p = locate(orientations[n.orientation].cells.map((c) => transform(m, c + n.shift)));
        row.push({ orientation: p.orientation, shift: p.shift - self.shift });
      }
    }
    this.index = this.at.map((row) => new Map(row.map((p, i) => [placeKey(p.orientation, p.shift), i])));
    this.reverse = this.at[0].map((p) => this.index[p.orientation].get(placeKey(0, -p.shift))!);
    this.depth = this.at[0].map(() => Infinity);
  }

  /** Can this neighbour occur in a tiling, as far as is known? */
  possible(i: number): boolean { return this.depth[i] === Infinity && this.depth[this.reverse[i]] === Infinity; }
}
