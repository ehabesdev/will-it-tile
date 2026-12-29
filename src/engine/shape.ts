import { type Grid, type Matrix, mod, pack, unpackX, unpackY } from './grid.ts';

const asc = (a: number, b: number): number => a - b;

/** One orientation of a shape; the cells are sorted and normalised up to translation. */
export interface Orientation {
  readonly cells: readonly number[];
  /** Cells that touch the shape (sharing a point is enough) without belonging to it. */
  readonly halo: readonly number[];
  /** Can only be reached by flipping the shape over (a mirror image). */
  readonly mirrored: boolean;
  /** How many steps it is turned (90° for squares, 60° for the others). */
  readonly turn: number;
}

export interface Shape {
  readonly grid: Grid;
  readonly size: number;
  /** The distinct orientations; number 0 is the shape itself. */
  readonly orientations: readonly Orientation[];
}

export const transform = (m: Matrix, c: number): number => {
  const x = unpackX(c), y = unpackY(c);
  return pack(m[0] * x + m[1] * y, m[2] * x + m[3] * y);
};

/** Moves a shape to its standard position by an allowed translation. */
export function normalize(grid: Grid, cells: Iterable<number>): number[] {
  const s = [...cells];
  let minX = Infinity, minY = Infinity;
  for (const c of s) { minX = Math.min(minX, unpackX(c)); minY = Math.min(minY, unpackY(c)); }
  const t = pack(minX - mod(minX, grid.step), minY - mod(minY, grid.step));
  return s.map((c) => c - t).sort(asc);
}

export function haloOf(grid: Grid, cells: readonly number[]): number[] {
  const own = new Set(cells), halo = new Set<number>();
  for (const c of cells) for (const d of grid.touch(c)) if (!own.has(c + d)) halo.add(c + d);
  return [...halo].sort(asc);
}

export function isConnected(grid: Grid, cells: readonly number[]): boolean {
  const left = new Set(cells), stack = [cells[0]];
  left.delete(cells[0]);
  while (stack.length) {
    const c = stack.pop()!;
    for (const d of grid.edge(c)) if (left.delete(c + d)) stack.push(c + d);
  }
  return left.size === 0;
}

/**
 * Empty regions enclosed by filled cells. Empty cells connect only through edges: two tiles that meet
 * just at a corner still block the way between them.
 */
export function findHoles(grid: Grid, filled: ReadonlySet<number>): number[][] {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const c of filled) {
    const x = unpackX(c), y = unpackY(c);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const seen = new Set<number>(), holes: number[][] = [];
  for (const f of filled) for (const d0 of grid.edge(f)) {
    const start = f + d0;
    if (filled.has(start) || seen.has(start)) continue;
    const region = [start];
    let open = false;
    seen.add(start);
    for (let i = 0; i < region.length; i++) {
      const c = region[i];
      for (const d of grid.edge(c)) {
        const e = c + d;
        if (filled.has(e) || seen.has(e)) continue;
        const x = unpackX(e), y = unpackY(e);
        if (x < x0 || x > x1 || y < y0 || y > y1) { open = true; continue; }
        seen.add(e);
        region.push(e);
      }
    }
    if (!open) holes.push(region.sort(asc));
  }
  return holes;
}

export const hasHoles = (grid: Grid, cells: Iterable<number>): boolean => findHoles(grid, new Set(cells)).length > 0;

/** All distinct orientations of the given cells (normalised). */
export function images(grid: Grid, cells: readonly number[]): number[][] {
  const seen = new Set<string>(), out: number[][] = [];
  for (const m of grid.matrices) {
    const im = normalize(grid, cells.map((c) => transform(m, c)));
    const key = im.join();
    if (!seen.has(key)) { seen.add(key); out.push(im); }
  }
  return out;
}

const determinant = (m: Matrix): number => m[0] * m[3] - m[1] * m[2];

export function makeShape(grid: Grid, cells: Iterable<number>): Shape {
  const list = [...new Set(cells)];
  if (list.length === 0) throw new Error('The shape is empty');
  for (const c of list) if (!grid.isCell(unpackX(c), unpackY(c))) throw new Error('Not a cell of the grid');
  if (!isConnected(grid, list)) throw new Error('The shape is not in one piece');
  // The matrices come in pairs: (rotation, rotation · reflection).
  const reach = grid.matrices.map((m, i) => ({
    key: normalize(grid, list.map((c) => transform(m, c))).join(), mirrored: determinant(m) < 0, turn: i >> 1,
  }));
  return {
    grid,
    size: list.length,
    orientations: images(grid, list).map((cells) => {
      const key = cells.join(), ways = reach.filter((r) => r.key === key);
      const { mirrored, turn } = ways.find((r) => !r.mirrored) ?? ways[0];
      return { cells, halo: haloOf(grid, cells), mirrored, turn };
    }),
  };
}

/** Where the drawn shape's `cell` ends up in the given orientation. */
export function carry({ grid, orientations }: Shape, orientation: number, cell: number): number {
  const { turn, mirrored, cells } = orientations[orientation], m = grid.matrices[2 * turn + (mirrored ? 1 : 0)];
  const moved = orientations[0].cells.map((c) => transform(m, c));
  // Cell numbers are additive and sorted, so the smallest ones correspond to each other.
  return transform(m, cell) + cells[0] - Math.min(...moved);
}

/** An identity that ignores rotation, reflection and translation. */
export const canonicalKey = (grid: Grid, cells: readonly number[]): string =>
  images(grid, cells).map((c) => c.join()).sort()[0];

/** All free shapes with n cells, including those with holes. */
export function enumerateFree(grid: Grid, n: number): number[][] {
  const start = grid.name === 'iamond' ? pack(1, 1) : pack(0, 0);
  let level = new Map<string, number[]>([[canonicalKey(grid, [start]), [start]]]);
  for (let k = 1; k < n; k++) {
    const next = new Map<string, number[]>();
    for (const cells of level.values()) {
      const own = new Set(cells);
      for (const c of cells) for (const d of grid.edge(c)) {
        if (own.has(c + d)) continue;
        const grown = [...cells, c + d], key = canonicalKey(grid, grown);
        if (!next.has(key)) next.set(key, grown);
      }
    }
    level = next;
  }
  return [...level.values()];
}
