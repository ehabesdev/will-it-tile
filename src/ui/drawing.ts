/** The logic of the drawing board: visible cells, centring, rotating, flipping and random shapes. */
import { GRIDS, type GridName, mod, pack, unpackX, unpackY } from '../engine/grid.ts';
import { hasHoles, transform } from '../engine/shape.ts';
import { bounds, cellPolygon, middleOf, shiftToPage } from './geometry.ts';

export interface BoardSize { readonly columns: number; readonly rows: number }

/** The drawing on the board. The board only changes size when a shape is placed, so that it never shifts under the visitor's hand while painting. */
export interface Drawing {
  readonly grid: GridName;
  /** The painted cells, where they are on the board. */
  readonly cells: ReadonlySet<number>;
  /** The cell with the dot that shows which way a tile is turned. */
  readonly eye: number;
  readonly size: BoardSize;
  /** A board with fewer cells, for phones. */
  readonly compact: boolean;
}

const SIZES: Record<'full' | 'compact', Record<GridName, BoardSize>> = {
  full: { omino: { columns: 14, rows: 10 }, hex: { columns: 12, rows: 10 }, iamond: { columns: 18, rows: 8 } },
  compact: { omino: { columns: 10, rows: 8 }, hex: { columns: 9, rows: 8 }, iamond: { columns: 13, rows: 6 } },
};
const standard = (grid: GridName, compact: boolean): BoardSize => SIZES[compact ? 'compact' : 'full'][grid];

/** The cell at a column and row of the board. Odd rows of hexagons are half a cell further right; triangles follow one another along the row. */
export function cellAt(grid: GridName, column: number, row: number): number {
  if (grid === 'omino') return pack(column, row);
  if (grid === 'hex') return pack(column - Math.floor(row / 2), row);
  const part = 1 + mod(column - row, 2);
  return pack(3 * Math.floor((column - row) / 2) + part, 3 * row + part);
}

/** The inverse of `cellAt`. */
export function placeOf(grid: GridName, cell: number): { column: number; row: number } {
  const x = unpackX(cell), y = unpackY(cell);
  if (grid === 'omino') return { column: x, row: y };
  if (grid === 'hex') return { column: x + Math.floor(y / 2), row: y };
  const row = Math.floor(y / 3);
  return { column: 2 * Math.floor(x / 3) + mod(x, 3) - 1 + row, row };
}

/** A board size that leaves at least one empty cell around the shape. */
function sizeFor(grid: GridName, cells: Iterable<number>, compact: boolean): BoardSize {
  const { columns, rows } = standard(grid, compact);
  const at = [...cells].map((c) => placeOf(grid, c)), span = (v: number[]): number => (v.length ? Math.max(...v) - Math.min(...v) + 1 : 0);
  return {
    columns: Math.max(columns, span(at.map((p) => p.column)) + (grid === 'omino' ? 2 : 3)),
    rows: Math.max(rows, span(at.map((p) => p.row)) + 2),
  };
}

export function boardCells(grid: GridName, { columns, rows }: BoardSize): number[] {
  return Array.from({ length: columns * rows }, (_, i) => cellAt(grid, i % columns, Math.floor(i / columns)));
}

/** The leftmost cell of the top row. */
export function firstCell(grid: GridName, cells: Iterable<number>): number {
  let best = 0, x = Infinity, y = Infinity;
  for (const c of cells) {
    const [cx, cy] = middleOf(cellPolygon(grid, c));
    if (cy < y - 0.01 || (cy < y + 0.01 && cx < x)) { best = c; x = cx; y = cy; }
  }
  return best;
}

/** Puts a shape in the middle of an empty board. */
export function place(grid: GridName, cells: Iterable<number>, compact = false, eye = firstCell(grid, cells)): Drawing {
  const list = [...cells], size = sizeFor(grid, list, compact);
  if (list.length === 0) return { grid, cells: new Set(), eye: 0, size, compact };
  const middle = (some: readonly number[]): [number, number] => {
    const b = bounds(some.flatMap((c) => cellPolygon(grid, c)));
    return [b.x + b.w / 2, b.y + b.h / 2];
  };
  const [bx, by] = middle(boardCells(grid, size)), [sx, sy] = middle(list);
  const { step } = GRIDS[grid], [ux] = shiftToPage(grid, step, 0), [vx, vy] = shiftToPage(grid, 0, step);
  // If the exact middle lies between two cells, take the upper left one.
  const near = (v: number): number => Math.ceil(v - 0.5 - 1e-9);
  const j = near((by - sy) / vy), i = near((bx - sx - j * vx) / ux), shift = pack(i * step, j * step);
  return { grid, cells: new Set(list.map((c) => c + shift)), eye: eye + shift, size, compact };
}

/** The same drawing on a board of the other size. */
export const refitted = (d: Drawing, compact: boolean): Drawing => (d.compact === compact ? d : place(d.grid, d.cells, compact, d.eye));

/** Is it the same drawing in the same place? */
export const alike = (a: Drawing, b: Drawing): boolean =>
  a.grid === b.grid && a.eye === b.eye && a.cells.size === b.cells.size && [...a.cells].every((c) => b.cells.has(c));

/** Other cells painted on the same board. The eye stays where it is unless its cell is erased. */
export const repainted = (d: Drawing, cells: ReadonlySet<number>): Drawing =>
  ({ ...d, cells, eye: cells.has(d.eye) ? d.eye : firstCell(d.grid, cells) });

const moved = ({ grid, cells, eye, compact }: Drawing, move: (c: number) => number): Drawing => place(grid, [...cells].map(move), compact, move(eye));

/** Rotates one step clockwise (90° for squares, 60° for the others). */
export const rotated = (d: Drawing): Drawing => moved(d, (c) => transform(GRIDS[d.grid].matrices[2], c));

/** Swaps left and right. */
export const mirrored = (d: Drawing): Drawing => moved(d, (c) => {
  const x = unpackX(c), y = unpackY(c);
  return d.grid === 'omino' ? pack(-x, y) : pack(-x - y, y);
});

/** A random shape that fits the board, in one piece and without holes. */
export function randomDrawing(grid: GridName, compact = false, random: () => number = Math.random): Drawing {
  const range = { omino: [9, 19], hex: [7, 15], iamond: [9, 15] }[grid], size = range[0] + Math.floor(random() * (range[1] - range[0] + 1));
  const { edge } = GRIDS[grid], { columns, rows } = standard(grid, compact);
  for (;;) {
    const cells = new Set([cellAt(grid, columns >> 1, rows >> 1)]);
    while (cells.size < size) {
      // An empty cell is listed once for each painted neighbour; growing into such corners keeps the shape compact.
      const front = [...cells].flatMap((c) => edge(c).map((d) => c + d)).filter((c) => !cells.has(c));
      cells.add(front[Math.floor(random() * front.length)]);
    }
    const at = [...cells].map((c) => placeOf(grid, c));
    if (at.every((p) => p.column >= 1 && p.column < columns - 1 && p.row >= 1 && p.row < rows - 1) && !hasHoles(GRIDS[grid], cells)) return place(grid, cells, compact);
  }
}
